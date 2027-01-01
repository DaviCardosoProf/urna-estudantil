import { error, type RequestEvent } from '@sveltejs/kit';
import { randomBytes, randomUUID } from 'node:crypto';
import { asUser, embedded, type Database } from './db';
import { deviceHash, type Scope } from './vote';

// Só o ensaio no computador local cria estes exemplos. O banco da escola nunca é usado aqui.
const fixtures = [
  { slug: 'sol', name: 'Escola Horizonte', slates: ['Voz Ativa', 'Nova Geração'] },
  {
    slug: 'mar',
    name: 'Escola Mar Azul',
    slates: ['Onda Jovem', 'Ponto de Encontro', 'Raízes', 'Novo Dia', 'Inspira'],
  },
] as const;
type Example = (typeof fixtures)[number] & Scope & { owner: { id: string; email: string } };
export async function prepareExamples(db: Database) {
  const examples: Example[] = [];
  for (const fixture of fixtures) {
    const school = randomUUID(),
      election = randomUUID(),
      round = randomUUID();
    const owner = { id: randomUUID(), email: fixture.slug + '@example.test' };
    await db.transaction(async (q) => {
      await q('insert into urna.schools(id,name,owner_id) values($1,$2,$3)', [
        school,
        fixture.name,
        owner.id,
      ]);
      await q(
        "insert into urna.elections(id,school_id,title,phase) values($1,$2,'Grêmio Estudantil','open')",
        [election, school],
      );
      await q(
        "insert into urna.voting_rounds(id,school_id,election_id,eligible,phase) values($1,$2,$3,800,'open')",
        [round, school, election],
      );
      const options = [
        ...fixture.slates.map((label) => ({ kind: 'slate', label })),
        { kind: 'blank', label: 'Em branco' },
        { kind: 'null', label: 'Nulo' },
      ];
      for (const [position, option] of options.entries()) {
        await q('insert into urna.round_choices(round_id,position,kind,label) values ($1,$2,$3,$4)', [
          round,
          position + 1,
          option.kind,
          option.label,
        ]);
      }
      await q(
        `insert into urna.attendance(school_id,election_id,name)
    select $1,$2,'Estudante '||lpad(n::text,3,'0') from generate_series(1,800) as n`,
        [school, election],
      );
    });
    examples.push({ ...fixture, school, election, round, owner });
  }
  return { db, examples };
}
type Rehearsal = Awaited<ReturnType<typeof prepareExamples>>;
const local = globalThis as typeof globalThis & { urnaDemo?: Promise<Rehearsal> };
export function demoAllowed(url: URL) {
  return (
    (import.meta.env.DEV || process.env.URNA_LOCAL === '1') &&
    !process.env.URNA_DATABASE_URL &&
    !process.env.URNA_SUPABASE_URL &&
    !process.env.URNA_SUPABASE_PUBLISHABLE_KEY &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  );
}
export function rehearsal(url: URL) {
  if (!demoAllowed(url)) error(404);
  return (local.urnaDemo ??= embedded().then(prepareExamples));
}
export async function example(url: URL, slug: unknown) {
  const { db, examples } = await rehearsal(url);
  const item = examples.find((e) => e.slug === slug);
  if (!item) error(404);
  return { db, item };
}
export async function panelDemo(url: URL) {
  const { db, examples } = await rehearsal(url);
  return Promise.all(
    examples.map(async (item) => {
      const { slug, name, slates, school, election, round } = item;
      const [stats] = await db.transaction((q) =>
        q<{ eligible: number; received: number; phase: string }>(
          'select eligible,received,phase from urna.voting_rounds where id=$1',
          [round],
        ),
      );
      const attendance = await asUser(
        item.owner,
        (q) =>
          q<{ name: string }>(
            'select name from attendance where school_id=$1 and election_id=$2 and present',
            [school, election],
          ),
        db,
      );
      return { slug, name, slates, ...stats, attendance: attendance.map((a) => a.name) };
    }),
  );
}
export async function markDemo(db: Database, item: Example, id: unknown, present: unknown) {
  if (present !== 'true' && present !== 'false') error(400);
  if (typeof id !== 'string' || !/^Estudante [0-9]{3}$/.test(id)) error(400);
  const [ok] = await asUser(
    item.owner,
    (q) =>
      q(
        'update attendance set present=$1 where name=$2 and school_id=$3 and election_id=$4 returning id',
        [present === 'true', id, item.school, item.election],
      ),
    db,
  );
  if (!ok) error(403);
}
export async function device(db: Database, item: Scope, previous?: string) {
  return db.transaction(async (q) => {
    if (
      previous &&
      (
        await q(
          'select 1 from urna.voting_devices where token_hash=$1 and school_id=$2 and election_id=$3 and enabled',
          [deviceHash(previous), item.school, item.election],
        )
      ).length
    )
      return previous;
    const key = randomBytes(32).toString('hex');
    await q('insert into urna.voting_devices(school_id,election_id,token_hash) values($1,$2,$3)', [
      item.school,
      item.election,
      deviceHash(key),
    ]);
    return key;
  });
}
export const deviceName = (slug: string) => 'demo_device_' + slug;
export function deviceKey(e: RequestEvent, slug: string) {
  return e.cookies.get(deviceName(slug));
}
