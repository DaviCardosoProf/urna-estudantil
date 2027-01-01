import { createHash } from 'node:crypto';
import { error } from '@sveltejs/kit';
import { z } from 'zod';
import type { Query } from './db';
import { requireOwner } from './portal';
import {
  fields,
  preview,
  validate,
  homonymMessage,
  checkHomonyms,
  type Student,
  type Entry,
} from '../students';

import { partialOnly, mappingIssue, type Format } from '../columns';
const position = z.number().int().min(-1).max(99);
const format = z.strictObject({
  signature: z.string().regex(/^[a-f0-9]{64}$/),
  columns: z.strictObject({
    name: position,
    classroom: position,
    registration: position,
    digit: position,
    call_no: position,
    status: position,
  }),
});
const row = z.object({
  name: z.string().max(150),
  classroom: z.string().max(64),
  registration: z.string().max(64),
  call_no: z.string().max(4),
});
const action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('save'), id: z.uuid().optional(), entry: row }),
  z.object({ type: z.literal('disable'), id: z.uuid() }),
  z.object({ type: z.literal('settings'), required: z.boolean() }),
  z.object({
    type: z.literal('import'),
    format: format.optional(),
    restricted: z.boolean().optional(),
    mode: z.enum(['partial', 'complete']),
    rows: z
      .array(
        row.extend({
          line: z.number().int().positive(),
          target: z.union([z.uuid(), z.literal('new')]).optional(),
        }),
      )
      .min(1)
      .max(5000),
    deactivate: z.number().int().nonnegative(),
  }),
]);
const schema = z.object({ version: z.string().length(64), action });
export type RosterCommand = z.infer<typeof action>;
export async function roster(q: Query, school: string) {
  await requireOwner(q, school);
  const [settings] = await q<{ name: string; required: boolean }>(
    'select name,registration_required as required from schools where id=$1',
    [school],
  );
  if (!settings) error(403, 'Escola indisponível.');
  const students = await q<Student>(
    'select id,name,classroom,registration,call_no,active from students where school_id=$1 order by id',
    [school],
  );
  const formats = await q<Format>(
    'select signature,columns from import_formats where school_id=$1 order by signature',
    [school],
  );
  const version = createHash('sha256')
    .update(JSON.stringify([school, settings.required, students, formats]))
    .digest('hex');
  return { school, ...settings, students, formats, version };
}
export async function changeRoster(q: Query, school: string, body: unknown) {
  await requireOwner(q, school);
  const input = schema.safeParse(body);
  if (!input.success) error(400, 'Revise os dados enviados. Verifique o tamanho dos campos.');
  const { version, action } = input.data;
  await q('select pg_advisory_xact_lock(hashtextextended($1, 0))', [school]);
  const state = await roster(q, school);
  if (state.version !== version)
    error(409, 'O cadastro mudou em outra tela. Atualize e confira os dados novamente.');
  const { students, required } = state;
  if (action.type === 'settings') {
    await q('update schools set registration_required=$1 where id=$2', [action.required, school]);
  } else if (action.type === 'disable') {
    if (
      !(
        await q(
          'update students set active=false where school_id=$1 and id=$2 and active returning id',
          [school, action.id],
        )
      ).length
    )
      error(404, 'Estudante não encontrado.');
  } else if (action.type === 'save') {
    const entry = fields(action.entry),
      issue = validate(entry, required);
    if (issue) error(400, issue);
    if (action.id && !students.some((s) => s.id === action.id)) error(404, 'Estudante não encontrado.');
    const others = students.filter((s) => s.id !== action.id);
    if (entry.registration && others.some((s) => s.registration === entry.registration))
      error(400, 'Este RA ou matrícula já está em uso. Verifique também os inativos.');
    if (checkHomonyms([...others.filter((s) => s.active), entry]).size) error(400, homonymMessage);
    await persist(q, school, [{ ...entry, id: action.id, active: true }]);
  } else {
    if (action.format && mappingIssue(action.format.columns, required))
      error(400, 'Confira as colunas da planilha.');
    if (
      action.mode === 'complete' &&
      (action.restricted || (action.format && partialOnly(action.format.columns)))
    )
      error(400, 'Listas filtradas ou de uma turma exigem atualização parcial.');
    const result = preview(students, action.rows, action.mode, required);
    if (result.counts.review) error(400, 'Resolva todas as linhas pendentes antes de importar.');
    if (result.counts.disable !== action.deactivate)
      error(409, 'Confira as inativações antes de prosseguir.');
    await persist(
      q,
      school,
      result.changes
        .filter((c) => c.kind !== 'keep')
        .map((c) => ({ ...c.entry, id: c.before?.id, active: c.kind !== 'disable' })),
    );
    if (action.format) {
      await q(
        `insert into import_formats(school_id,signature,columns) values($1,$2,$3::text::jsonb)
        on conflict(school_id,signature) do update set columns=excluded.columns
        where import_formats.columns is distinct from excluded.columns`,
        [school, action.format.signature, JSON.stringify(action.format.columns)],
      );
    }
  }
  return roster(q, school);
}
// Apenas duas instruções em lote, independentemente da quantidade de estudantes.
// O tipo de entrada é texto para evitar que postgres.js codifique o JSON uma segunda vez.
async function persist(
  q: Query,
  school: string,
  changes: (Entry & { id?: string; active: boolean })[],
) {
  const update = changes.filter((x) => x.id),
    create = changes.filter((x) => !x.id);
  if (update.length) {
    const affected = await q(
      `update students s set name=r.name,classroom=r.classroom,registration=r.registration,call_no=r.call_no,active=r.active
   from jsonb_to_recordset($2::text::jsonb) r(id uuid,name text,classroom text,registration text,call_no text,active boolean)
   where s.school_id=$1 and s.id=r.id returning s.id`,
      [school, JSON.stringify(update)],
    );
    if (affected.length !== update.length) error(409, 'O cadastro mudou. Atualize antes de continuar.');
  }
  if (create.length)
    await q(
      `insert into students(school_id,name,classroom,registration,call_no)
   select $1,r.name,r.classroom,r.registration,r.call_no from jsonb_to_recordset($2::text::jsonb)
    r(name text,classroom text,registration text,call_no text)`,
      [school, JSON.stringify(create)],
    );
}
