import { error } from '@sveltejs/kit';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { requireOwner } from './portal';
import { station } from './polling';
import type { Query } from './db';
import { clean, fold } from '../students';
import type { CandidateVoter, Exception, Rules, Slate } from '../preparation';
import { rules, saveDefaults } from './rules';

const action = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('identity'),
    title: z.string().transform(clean).pipe(z.string().min(2).max(100)),
    year: z.number().int().min(1900).max(9999),
  }),
  z.strictObject({ type: z.literal('rules'), rules }),
  z.strictObject({ type: z.literal('defaults'), previous: rules }),
  z.strictObject({
    type: z.literal('slate'),
    avatar: z
      .string()
      .max(90000)
      .regex(/^(?:icon:[0-9]|data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+=*)$/)
      .nullish(),
    id: z.uuid().optional(),
    number: z.number().int().min(1).max(9999),
    name: z.string().transform(clean).pipe(z.string().min(1).max(80)),
    approved: z.boolean(),
  }),
  z.strictObject({ type: z.literal('remove'), id: z.uuid() }),
  z.strictObject({
    type: z.literal('classes'),
    classrooms: z.array(z.string().min(1).max(64)).max(5000).nullable(),
  }),
  z.strictObject({ type: z.literal('exception'), student: z.uuid(), included: z.boolean().nullable() }),
]);
const save = z.strictObject({ revision: z.number().int().positive(), action });
export type DraftCommand = z.input<typeof action>;
type Header = {
  id: string;
  school: string;
  schoolName: string;
  title: string;
  year: number;
  revision: number;
  rules: Rules;
  defaults: Rules;
  classrooms: string[] | null;
};
export async function preparation(q: Query, sid: string, eid: string) {
  await requireOwner(q, sid, eid);
  const ids = [sid, eid];
  const [draft] = await q<Header>(
    `
   select e.id,e.school_id as school,s.name as "schoolName",e.title,e.election_year as year,
     e.revision,e.rules,e.classrooms,s.election_defaults as defaults
   from elections e join schools s on s.id=e.school_id
   where e.school_id=$1 and e.id=$2 and e.phase='draft' for share of e`,
    ids,
  );
  if (!draft) error(409, 'A eleição não está mais em preparação.');
  const slates = await q<Slate>(
    'select id,number,name,approved,avatar from slates where school_id=$1 and election_id=$2 order by number',
    ids,
  );
  const students = await q<CandidateVoter>('select * from draft_students($1,$2)', ids);
  const exceptions = await q<Exception>(
    'select student_id,included from voter_exceptions where school_id=$1 and election_id=$2',
    ids,
  );
  const rosterVersion = createHash('sha256')
    .update(JSON.stringify([sid, eid, students]))
    .digest('hex');
  return {
    ...draft,
    station: await station(q, sid, eid),
    slates,
    students,
    rosterVersion,
    exceptions,
  };
}
export type Draft = Awaited<ReturnType<typeof preparation>>;

export async function changePreparation(q: Query, sid: string, eid: string, body: unknown) {
  await requireOwner(q, sid, eid);
  const input = save.safeParse(body);
  if (!input.success) error(400, 'Revise os campos da eleição.');
  const { revision, action: a } = input.data;
  const ids = [sid, eid];
  // A mesma linha serializa os ajustes e impede alterações em uma eleição que já abriu.
  const [current] = await q<{ rules: Rules; classrooms: string[] | null }>(
    `
   update elections set revision=revision+1
    where school_id=$1 and id=$2 and phase='draft' and revision=$3
    returning rules,classrooms`,
    [...ids, revision],
  );
  if (!current)
    error(409, 'A eleição mudou em outra tela ou saiu da preparação. Atualize antes de continuar.');
  switch (a.type) {
    case 'identity': {
      await q('select pg_advisory_xact_lock(hashtextextended($1,1))', [sid]);
      if (
        (
          await q('select 1 from elections where school_id=$1 and id<>$2 and lower(title)=lower($3)', [
            ...ids,
            a.title,
          ])
        ).length
      )
        error(400, 'Já existe uma eleição com esse nome.');
      await q('update elections set title=$3,election_year=$4 where school_id=$1 and id=$2', [
        ...ids,
        a.title,
        a.year,
      ]);
      break;
    }
    case 'rules':
      await q('update elections set rules=$3::text::jsonb where school_id=$1 and id=$2', [
        ...ids,
        JSON.stringify(a.rules),
      ]);
      break;
    case 'defaults': {
      await saveDefaults(q, sid, current.rules, a.previous);
      break;
    }
    case 'slate': {
      const others = await q<Slate>(
        'select id,name,number,approved from slates where school_id=$1 and election_id=$2',
        ids,
      );
      if (others.some((s) => s.id !== a.id && s.number === a.number))
        error(400, 'Esse número já está em uso.');
      if (others.some((s) => s.id !== a.id && fold(s.name) === fold(a.name)))
        error(400, 'Já existe uma chapa com esse nome.');
      const fields = [...ids, a.number, a.name, a.approved, a.avatar ?? null];
      if (a.id) {
        const updated = await q(
          'update slates set number=$3,name=$4,approved=$5,avatar=case when $8 then $6 else avatar end where school_id=$1 and election_id=$2 and id=$7 returning id',
          [...fields, a.id, a.avatar !== undefined],
        );
        if (!updated.length) error(404, 'Chapa indisponível.');
      } else
        await q(
          'insert into slates(school_id,election_id,number,name,approved,avatar) values($1,$2,$3,$4,$5,$6)',
          fields,
        );
      break;
    }
    case 'remove':
      if (
        !(
          await q('delete from slates where school_id=$1 and election_id=$2 and id=$3 returning id', [
            ...ids,
            a.id,
          ])
        ).length
      )
        error(404, 'Chapa indisponível.');
      break;
    case 'classes': {
      const list = a.classrooms && [...new Set(a.classrooms)];
      if (list) {
        const available = await q<{ classroom: string }>(
          'select distinct classroom from draft_students($1,$2)',
          ids,
        );
        const known = new Set([...available.map((r) => r.classroom), ...(current.classrooms ?? [])]);
        if (list.some((c) => !known.has(c))) error(400, 'Turma indisponível. Confira a lista atual.');
      }
      await q('update elections set classrooms=$3::text::jsonb where school_id=$1 and id=$2', [
        ...ids,
        list ? JSON.stringify(list) : null,
      ]);
      break;
    }
    case 'exception': {
      if (a.included === null) {
        await q(
          'delete from voter_exceptions where school_id=$1 and election_id=$2 and student_id=$3',
          [...ids, a.student],
        );
      } else {
        if (!(await q('select 1 from draft_students($1,$2) where id=$3', [...ids, a.student])).length)
          error(400, 'Estudante indisponível nesta escola.');
        await q(
          `insert into voter_exceptions(school_id,election_id,student_id,included) values($1,$2,$3,$4)
        on conflict(school_id,election_id,student_id) do update set included=excluded.included`,
          [...ids, a.student, a.included],
        );
      }
      break;
    }
  }
  return preparation(q, sid, eid);
}
