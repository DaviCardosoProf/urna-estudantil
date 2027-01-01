export type Entry = { name: string; classroom: string; registration: string; call_no: string };
export type Student = Entry & { id: string; active: boolean };
export type SheetRow = Entry & { line: number; target?: string };
export type Mode = 'partial' | 'complete';
export type Kind = 'add' | 'change' | 'keep' | 'restore' | 'disable' | 'review';
export type Change = {
  kind: Kind;
  entry: Entry;
  line: number;
  before?: Student;
  issue?: string;
  candidates?: Student[];
};
export type Preview = { changes: Change[]; counts: Record<Kind, number> };
export const labels: Record<Kind, string> = {
  add: 'Novos',
  change: 'Alterações',
  restore: 'Reativações',
  keep: 'Sem mudanças',
  disable: 'Inativações',
  review: 'Pendências',
};
export const blank = (): Entry => ({ name: '', classroom: '', registration: '', call_no: '' });
export function clean(text: string) {
  return text.normalize('NFC').trim().replace(/\s+/g, ' ');
}
export function fold(text: string) {
  return clean(text).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}
export function fields(r: Entry): Entry {
  return {
    name: clean(r.name),
    classroom: clean(r.classroom),
    registration: clean(r.registration).toUpperCase(),
    call_no: clean(r.call_no),
  };
}
export function validate(r: Entry, required: boolean) {
  if (r.name.length < 2 || r.name.length > 150) return 'Informe um nome com 2 a 150 caracteres.';
  if (!r.classroom || r.classroom.length > 64) return 'Informe uma turma com até 64 caracteres.';
  if (required && !r.registration) return 'A escola exige RA ou matrícula.';
  if (r.registration.length > 64) return 'O RA ou matrícula deve ter até 64 caracteres.';
  if (r.call_no && (!/^\d{1,4}$/.test(r.call_no) || Number(r.call_no) < 1))
    return 'Use de 1 a 4 algarismos na chamada, a partir de 1.';
}
// Permite quebrar a linha entre os campos, mantendo cada rótulo com seu número.
export function studentDetails({ classroom, call_no, registration }: Entry) {
  return [classroom, call_no && 'Nº\u00a0' + call_no, registration && 'RA\u00a0' + registration]
    .filter(Boolean)
    .join(' ·\u00a0');
}
export function searchText(s: Entry) {
  return fold([s.name, s.classroom, s.registration, s.call_no].join(' '));
}
export function matches(s: Entry, query: string) {
  const haystack = searchText(s);
  return fold(query)
    .split(' ')
    .every((part) => haystack.includes(part));
}
// Indexar uma vez por atualização da chamada evita normalizar 800 nomes a cada tecla.
export function indexRoll<T extends Entry & { present: boolean }>(rows: T[]) {
  const texts = rows.map(searchText);
  return (query: string, room = '', filter = 'all') => {
    const parts = fold(query).split(' ').filter(Boolean);
    return rows.filter(
      (row, i) =>
        (!room || row.classroom === room) &&
        (filter === 'all' || row.present === (filter === 'yes')) &&
        parts.every((word) => texts[i].includes(word)),
    );
  };
}
function append<T>(index: Map<string, T[]>, key: string, value: T) {
  const group = index.get(key);
  if (group) group.push(value);
  else index.set(key, [value]);
}
function same(a: Entry, b: Entry) {
  return (
    a.name === b.name &&
    a.classroom === b.classroom &&
    a.registration === b.registration &&
    a.call_no === b.call_no
  );
}
export function checkHomonyms(students: Entry[]) {
  const groups = new Map<string, Entry[]>(),
    conflicts = new Set<Entry>();
  for (const item of students)
    append(groups, JSON.stringify([fold(item.name), fold(item.classroom)]), item);
  for (const group of groups.values()) {
    const unidentified = group.filter((x) => !x.registration);
    if (unidentified.length < 2) continue;
    const calls = new Set(unidentified.map((x) => Number(x.call_no)));
    if (calls.has(0) || calls.size !== unidentified.length)
      for (const x of unidentified) conflicts.add(x);
  }
  return conflicts;
}
export const homonymMessage =
  'Há homônimos na mesma turma. Informe chamadas diferentes ou identifique por matrícula.';
export function preview(students: Student[], rows: SheetRow[], mode: Mode, required: boolean): Preview {
  const byName = new Map<string, Student[]>(),
    byId = new Map<string, Student>(),
    byReg = new Map<string, Student>();
  for (const s of students) {
    append(byName, fold(s.name), s);
    byId.set(s.id, s);
    if (s.registration) byReg.set(s.registration, s);
  }
  const changes: Change[] = [],
    seen = new Map<string, Change>(),
    linked = new Set<string>();
  function flag(change: Change, issue: string) {
    change.kind = 'review';
    change.issue ??= issue;
  }
  for (const row of rows) {
    const r = fields(row);
    const change: Change = { kind: 'add', entry: r, line: row.line };
    changes.push(change);
    const issue = validate(r, required);
    if (issue) {
      flag(change, issue);
      continue;
    }
    const candidates = byName.get(fold(r.name)) ?? [];
    const ra = byReg.get(r.registration);
    let previous: Student | undefined;
    if (row.target) {
      if (row.target !== 'new') previous = byId.get(row.target);
      if (row.target !== 'new' && !previous) {
        flag(change, 'O cadastro selecionado não está mais disponível.');
        continue;
      }
      if (ra && previous?.id !== ra.id) {
        flag(change, 'Esta matrícula pertence a outro cadastro.');
        continue;
      }
    } else if (ra && fold(ra.name) === fold(r.name)) previous = ra;
    else if (ra || candidates.length) {
      // Uma correspondência literal sem matrícula pode ser repetida, mas nunca
      // altera outro cadastro automaticamente apenas por nome e turma.
      const identical = candidates.filter((s) => s.active && same(s, r));
      if (!ra && identical.length === 1) previous = identical[0];
      else {
        flag(change, 'É a mesma pessoa ou um novo cadastro?');
        change.candidates = ra ? [ra] : candidates;
        continue;
      }
    }
    if (previous) {
      change.before = previous;
      linked.add(previous.id);
      if (!r.registration) r.registration = previous.registration;
      if (!r.call_no && fold(r.classroom) === fold(previous.classroom)) r.call_no = previous.call_no;
      change.kind = !previous.active ? 'restore' : same(r, previous) ? 'keep' : 'change';
    }
    for (const key of [
      previous ? 'id:' + previous.id : '',
      r.registration ? 'ra:' + r.registration : '',
    ]) {
      if (!key) continue;
      const other = seen.get(key);
      if (other && other !== change) {
        flag(change, 'Cadastro ou matrícula repetido na linha ' + other.line + '.');
        flag(other, 'Cadastro ou matrícula repetido na linha ' + row.line + '.');
      } else seen.set(key, change);
    }
  }
  const remaining = students.filter((s) => s.active && !linked.has(s.id));
  const possible = changes.filter((c) => c.kind !== 'review');
  const conflicts = checkHomonyms([
    ...possible.map((c) => c.entry),
    ...(mode === 'partial' ? remaining : []),
  ]);
  for (const item of possible) if (conflicts.has(item.entry)) flag(item, homonymMessage);
  // Nunca propor que associações ainda em análise sejam inativadas.
  if (mode === 'complete' && rows.length && !changes.some((c) => c.kind === 'review')) {
    for (const s of remaining) changes.push({ kind: 'disable', entry: fields(s), before: s, line: 0 });
  }
  const counts: Record<Kind, number> = {
    add: 0,
    change: 0,
    restore: 0,
    keep: 0,
    disable: 0,
    review: 0,
  };
  for (const c of changes) counts[c.kind]++;
  return { changes, counts };
}
