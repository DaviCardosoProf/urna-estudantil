import { it, expect, describe, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { asUser, embedded, type Database } from './db';
import { change, view } from './portal';
import { preparation, changePreparation, type Draft, type DraftCommand } from './preparation';
import { ballot, electorate, nextNumber, preparationStatus } from '../preparation';
import { roster, changeRoster, type RosterCommand } from './roster';

const person = () => ({ id: randomUUID(), email: randomUUID() + '@example.test' });
const owner = person(),
  other = person();
let db: Database;
beforeAll(async () => {
  db = process.env.URNA_TEST_PG_BIN
    ? await (await import('../../../tests/postgres')).freshPostgres(process.env.URNA_TEST_PG_BIN)
    : await embedded();
});
afterAll(async () => db?.close());
function act(fields: Record<string, string>, me = owner) {
  const form = new FormData();
  for (const [key, v] of Object.entries(fields)) form.set(key, v);
  return asUser(me, (q) => change(q, form), db);
}
async function school() {
  return (await act({ action: 'school', name: 'Aurora' })).school!;
}
async function draft(sid: string) {
  const id = (await act({ action: 'draft', school: sid })).draft!;
  return load(sid, id);
}
const load = (sid: string, eid: string, me = owner) => asUser(me, (q) => preparation(q, sid, eid), db);
const save = (d: Draft, action: DraftCommand, me = owner) =>
  asUser(me, (q) => changePreparation(q, d.school, d.id, { revision: d.revision, action }), db);
const enroll = (sid: string, action: RosterCommand) =>
  asUser(
    owner,
    async (q) => changeRoster(q, sid, { version: (await roster(q, sid)).version, action }),
    db,
  );
const rows = Array.from({ length: 803 }, (_, i) => ({
  line: i + 2,
  registration: 'A' + i,
  name: 'Aluno ' + i,
  classroom: i % 2 ? '8º A' : '8º B',
  call_no: '',
}));
const voters = (d: Draft) => electorate(d.students, d.classrooms, d.exceptions);
const status = (d: Draft) => preparationStatus(voters(d), d.slates);
const add = { type: 'slate', name: 'Horizonte', number: 1, approved: true } as const;
describe('preparação do grêmio', () => {
  it('aplica os padrões só a novas eleições da escola e rejeita mudanças inválidas ou desatualizadas', async () => {
    const sid = await school();
    const fields = {
      action: 'defaults',
      school: sid,
      oldTie: 'vote',
      oldSingle: 'direct',
      oldVictory: 'absolute',
      victory: 'simple',
    };
    await expect(act(fields, other)).rejects.toMatchObject({ status: 403 });
    await expect(act({ ...fields, victory: 'livre' })).rejects.toMatchObject({ status: 400 });
    await act(fields);
    const first = await draft(sid);
    expect(first.rules.victory).toBe('simple');
    await expect(act({ ...fields, single: 'approval' })).rejects.toMatchObject({ status: 409 });
    await act({ ...fields, oldVictory: 'simple', single: 'approval' });
    expect((await load(sid, first.id)).rules.single).toBe('direct');
    expect((await draft(sid)).rules.single).toBe('approval');
    expect((await draft(await school())).rules.victory).toBe('absolute');
  });
  it('inclui novas turmas só na seleção geral e mantém a exceção após transferência e reativação', async () => {
    const sid = await school();
    const initial = { ...rows[0], name: 'Sofia Lima' };
    await enroll(sid, { type: 'save', entry: initial });
    const all = await draft(sid);
    let selected = await save(await draft(sid), { type: 'classes', classrooms: [initial.classroom] });
    const id = selected.students[0].id;
    selected = await save(selected, { type: 'exception', student: id, included: false });
    await enroll(sid, {
      type: 'import',
      mode: 'partial',
      deactivate: 0,
      rows: [{ ...initial, classroom: '9º C' }, { ...rows[1], classroom: '9º C' }, rows[2]],
    });
    expect(status(await load(sid, all.id)).eligible).toBe(3);
    expect(status(await load(sid, selected.id)).eligible).toBe(1);
    await enroll(sid, { type: 'disable', id });
    await enroll(sid, { type: 'save', entry: initial, id });
    selected = await load(sid, selected.id);
    expect(status(selected).eligible).toBe(1);
    expect(voters(selected).find((v) => v.id === id)?.override).toBe(false);
    const restored = await save(selected, { type: 'exception', student: id, included: null });
    expect(status(restored).eligible).toBe(2);
    expect(status(await save(restored, { type: 'classes', classrooms: null })).eligible).toBe(3);
  });
  it('aceita uma única edição concorrente e gera títulos distintos para rascunhos simultâneos', async () => {
    const sid = await school();
    const [a, b] = await Promise.all([draft(sid), draft(sid)]);
    expect(a.id).not.toBe(b.id);
    expect(a.title).not.toBe(b.title);
    const edits = await Promise.allSettled([
      save(a, add),
      save(a, { ...add, name: 'Outra chapa', number: 2 }),
    ]);
    expect(edits.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(edits.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { status: 409 },
    });
    const after = await load(sid, a.id);
    expect(after.slates).toHaveLength(1);
    expect(after.revision).toBe(a.revision + 1);
  });
  it('sincroniza rascunhos criados antes e depois da importação e preserva exclusões individuais', async () => {
    const sid = await school();
    let a = await draft(sid);
    expect(status(a).eligible).toBe(0);
    expect(a.title).toBe('Grêmio Estudantil ' + a.year);
    await enroll(sid, { type: 'import', rows: rows.slice(0, 800), mode: 'partial', deactivate: 0 });
    const b = await draft(sid);
    expect(b.title).not.toBe(a.title);
    expect(status(b).eligible).toBe(800);
    expect(status(await load(sid, a.id)).eligible).toBe(800);
    const updated = rows.slice(2);
    await enroll(sid, { type: 'import', rows: updated, mode: 'complete', deactivate: 2 });
    a = await load(sid, a.id);
    for (const d of [a, await load(sid, b.id)]) expect(status(d).eligible).toBe(801);
    const student = a.students[0].id;
    a = await save(a, { type: 'exception', student, included: false });
    await enroll(sid, { type: 'import', rows: updated, mode: 'partial', deactivate: 0 });
    expect(status(await load(sid, a.id)).eligible).toBe(800);
    expect(status(await load(sid, b.id)).eligible).toBe(801);
    a = await save(a, { type: 'classes', classrooms: ['8º A'] });
    expect(
      voters(a)
        .filter((s) => s.eligible)
        .every((s) => s.classroom === '8º A'),
    ).toBe(true);
    const other = a.students.find((s) => s.classroom === '8º B' && s.id !== student)!;
    a = await save(a, { type: 'exception', student: other.id, included: true });
    expect(voters(a).find((s) => s.id === other.id)?.eligible).toBe(true);
    await enroll(sid, { type: 'disable', id: other.id });
    expect(voters(await load(sid, a.id)).some((s) => s.id === other.id)).toBe(false);
    expect((await draft(sid)).exceptions).toEqual([]);
  });
  it('aplica preferências explicitamente só em novas eleições e impede sobrescrita entre sessões', async () => {
    const sid = await school();
    let first = await draft(sid);
    const changed = { victory: 'simple', single: 'approval', tie: 'school' } as const;
    const old = first;
    first = await save(first, { type: 'rules', rules: changed });
    await expect(save(old, add)).rejects.toMatchObject({ status: 409 });
    const second = await draft(sid);
    expect(second.rules.victory).toBe('absolute');
    first = await save(first, { type: 'defaults', previous: first.defaults });
    const third = await draft(sid);
    expect(third.rules).toEqual(changed);
    expect((await load(sid, second.id)).rules).toEqual(second.rules);
    await expect(save(second, { type: 'defaults', previous: second.defaults })).rejects.toMatchObject({
      status: 409,
    });
    first = await save(first, { type: 'identity', title: 'Voz da escola', year: 2029 });
    expect(first.year).toBe(2029);
    expect((await load(sid, first.id)).title).toBe('Voz da escola');
    await expect(
      save(first, { type: 'identity', year: 2029, title: second.title }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('sugere números livres, separa chapas pendentes e monta as duas cédulas de chapa única', async () => {
    let d = await draft(await school());
    expect(status(d).next).toBe('add');
    d = await save(d, { ...add, approved: false });
    expect(status(d).next).toBe('review');
    expect(ballot(d.slates, d.rules)).toEqual([]);
    expect(nextNumber(d.slates)).toBe(2);
    await expect(save(d, { ...add, name: 'Outro nome' })).rejects.toMatchObject({ status: 400 });
    await expect(save(d, { ...add, name: 'horizonte', number: 2 })).rejects.toMatchObject({
      status: 400,
    });
    d = await save(d, { ...add, id: d.slates[0].id });
    expect(status(d).next).toBe('import');
    expect(ballot(d.slates, d.rules).map((c) => c.label)).toEqual(['01 · Horizonte', 'Branco', 'Nulo']);
    d = await save(d, { type: 'rules', rules: { ...d.rules, single: 'approval' } });
    expect(ballot(d.slates, d.rules).map((c) => c.label)).toEqual([
      'Aprovo',
      'Rejeito',
      'Branco',
      'Nulo',
    ]);
    d = await save(d, { ...add, name: 'União', number: 2 });
    expect(ballot(d.slates, d.rules).map((c) => c.label)).toEqual([
      '01 · Horizonte',
      '02 · União',
      'Branco',
      'Nulo',
    ]);
    d = await save(d, { type: 'remove', id: d.slates[0].id });
    expect(nextNumber(d.slates)).toBe(1);
    await enroll(d.school, { type: 'save', entry: { ...rows[0], registration: '' } });
    expect(status(await load(d.school, d.id)).next).toBe('ready');
    await enroll(d.school, { type: 'settings', required: true });
    expect(status(await load(d.school, d.id)).next).toBe('missing');
  });
  it('bloqueia convites e o acesso de outras contas às listas, chapas e regras', async () => {
    const sid = await school();
    const a = await draft(sid);
    const b = await draft(sid);
    await enroll(sid, { type: 'save', entry: rows[0] });
    await expect(
      asUser(
        owner,
        (q) =>
          changePreparation(q, sid, a.id, {
            revision: a.revision,
            action: { type: 'invite', email: other.email, profile: 'admin', rights: ['setup'] },
          }),
        db,
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect((await asUser(other, (q) => view(q, sid), db)).elections).toEqual([]);
    await expect(load(sid, a.id, other)).rejects.toMatchObject({ status: 403 });
    await expect(load(sid, b.id, other)).rejects.toMatchObject({ status: 403 });
    await expect(asUser(other, (q) => roster(q, sid), db)).rejects.toMatchObject({ status: 403 });
    await expect(save(a, { type: 'defaults', previous: a.defaults }, other)).rejects.toMatchObject({
      status: 403,
    });
    await expect(save(a, add, other)).rejects.toMatchObject({ status: 403 });
    await expect(
      asUser(other, (q) => q('select * from draft_students($1,$2)', [sid, a.id]), db),
    ).rejects.toMatchObject({ code: '42501' });
    const saved = await save(a, add);
    expect(saved.students).toHaveLength(1);
    expect(saved.slates).toHaveLength(1);
    await db.transaction((q) => q("update urna.elections set phase='open' where id=$1", [a.id]));
    await expect(save(saved, add)).rejects.toMatchObject({ status: 409 });
    await expect(load(sid, a.id)).rejects.toMatchObject({ status: 409 });
    await db.transaction((q) => q("update urna.elections set phase='archived' where id=$1", [a.id]));
    await expect(load(sid, a.id, other)).rejects.toMatchObject({ status: 403 });
  });
  it('recusa associações cruzadas e alterações de regras ou chapas inválidas', async () => {
    const a = await draft(await school()),
      b = await draft(await school());
    await enroll(b.school, { type: 'save', entry: rows[0] });
    const foreign = await save(b, add);
    await expect(load(a.school, b.id)).rejects.toMatchObject({ status: 403 });
    await expect(
      save(a, { type: 'exception', student: foreign.students[0].id, included: true }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(save(a, { type: 'remove', id: foreign.slates[0].id })).rejects.toMatchObject({
      status: 404,
    });
    await expect(save(a, { type: 'classes', classrooms: ['8º A'] })).rejects.toMatchObject({
      status: 400,
    });
    await expect(save(a, { ...add, number: 0 })).rejects.toMatchObject({ status: 400 });
    await expect(
      save(a, { type: 'rules', rules: { ...a.rules, tie: 'invalid' } as never }),
    ).rejects.toMatchObject({ status: 400 });
    expect((await load(a.school, a.id)).revision).toBe(a.revision);
  });
});
