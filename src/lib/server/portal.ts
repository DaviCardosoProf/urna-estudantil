import { rules, saveDefaults } from './rules';
import type { Rules } from '../preparation';
import { error, redirect, fail, isHttpError, type RequestEvent } from '@sveltejs/kit';
import { asUser, type Query } from './db';
import type { School, Election } from '../access';
import { identifier, label } from './validation';

export function user(e: RequestEvent) {
  if (!e.locals.user) redirect(303, '/');
  return e.locals.user;
}
export function setSchool(e: RequestEvent, id: string) {
  e.cookies.set('school', id, {
    path: '/',
    sameSite: 'lax',
    httpOnly: true,
    secure: e.url.protocol === 'https:',
  });
}
export async function requireOwner(q: Query, school: string, election: string | null = null) {
  const [result] = await q<{ allowed: boolean }>(
    'select exists(select from schools s where s.id=$1 and s.owner_id=person() and ($2::uuid is null or exists(select from elections e where e.id=$2 and e.school_id=s.id))) as allowed',
    [school, election],
  );
  if (!result.allowed) error(403, 'Você não tem acesso a esta escola ou eleição.');
}
export async function view(q: Query, schoolId?: string) {
  const schools = await q<School & { defaults: Rules }>(
    'select id,name,election_defaults as defaults from schools where owner_id=person() order by name,id',
  );
  const selected = schools.find((s) => s.id === schoolId) ?? schools[0] ?? null;
  const empty = {
    schools,
    school: null,
    enrolled: 0,
    elections: [] as Election[],
  };
  if (!selected) return empty;
  const params = [selected.id];
  const elections = await q<Election>(
    'select id,title,phase,finished_at is not null as finished,archived_at::text as "archivedAt",election_year as year from elections where school_id=$1 order by (phase=\'open\') desc,election_year desc,finished_at desc nulls first,title,id',
    params,
  );
  const [{ enrolled }] = await q<{ enrolled: number }>(
    'select count(*)::integer enrolled from students where school_id=$1 and active',
    params,
  );
  return { schools, school: selected, enrolled, elections };
}
export async function change(q: Query, form: FormData) {
  const action = form.get('action');
  if (action === 'school') {
    const [s] = await q<{ id: string }>('select create_school($1) id', [label(form.get('name'))]);
    return { school: s.id, notice: 'Escola criada.' };
  }
  if (action !== 'switch' && action !== 'draft' && action !== 'rename' && action !== 'defaults')
    error(400, 'Ação indisponível.');
  const sid = identifier(form.get('school'));
  await requireOwner(q, sid);
  if (action === 'defaults') {
    const previous = rules.safeParse({
      victory: form.get('oldVictory'),
      single: form.get('oldSingle'),
      tie: form.get('oldTie'),
    });
    const next = rules.safeParse({
      victory: form.get('victory') ?? form.get('oldVictory'),
      single: form.get('single') ?? form.get('oldSingle'),
      tie: form.get('tie') ?? form.get('oldTie'),
    });
    if (!previous.success || !next.success) error(400, 'Critério inválido.');
    await saveDefaults(q, sid, next.data, previous.data);
    return { notice: 'Padrão salvo para novas eleições.' };
  }
  if (action === 'switch') {
    return { school: sid, notice: 'Escola selecionada.' };
  }
  if (action === 'draft') {
    await q('select pg_advisory_xact_lock(hashtextextended($1,1))', [sid]);
    const year = new Intl.DateTimeFormat('pt-BR', {
      year: 'numeric',
      timeZone: 'America/Sao_Paulo',
    }).format(new Date());
    const base = form.has('title') ? label(form.get('title')) : 'Grêmio Estudantil ' + year;
    const taken = new Set(
      (await q<{ title: string }>('select title from elections where school_id=$1', [sid])).map((r) =>
        r.title.toLocaleLowerCase('pt-BR'),
      ),
    );
    let title = base;
    for (let index = 2; taken.has(title.toLocaleLowerCase('pt-BR')); index++) {
      const suffix = ' · ' + index;
      title = base.slice(0, 100 - suffix.length) + suffix;
    }
    await q('insert into elections(school_id,title) values($1,$2)', [sid, title]);
    const [created] = await q<{ id: string }>(
      'select id from elections where school_id=$1 and title=$2',
      [sid, title],
    );
    return { notice: 'Rascunho criado.', draft: created.id };
  }
  await q('update schools set name=$1 where id=$2', [label(form.get('name')), sid]);
  return { notice: 'Nome atualizado.' };
}
export async function friendly<T>(fn: () => Promise<T>) {
  try {
    return await fn();
  } catch (e) {
    if (isHttpError(e)) return fail(e.status, { message: e.body.message });
    const code = (e as { code?: string })?.code;
    if (code === '23505') return fail(409, { message: 'Este registro já existe.' });
    if (code === '42501') return fail(403, { message: 'Você não tem acesso a esta ação.' });
    throw e;
  }
}
export async function applyChange(e: RequestEvent) {
  const me = user(e),
    form = await e.request.formData();
  return friendly(async () => {
    const r = await asUser(me, (q) => change(q, form));
    if (r.school) setSchool(e, r.school);
    if (r.draft && !form.has('title'))
      redirect(303, '/painel/' + identifier(form.get('school')) + '/' + r.draft);
    return { notice: r.notice, defaults: form.get('action') === 'defaults' };
  });
}
