import type { Choice } from './voting';
import type { Entry } from './students';
export type Rules = {
  victory: 'absolute' | 'simple';
  tie: 'vote' | 'school';
  single: 'direct' | 'approval';
};
export const ruleNames = {
  absolute: 'Maioria absoluta',
  simple: 'Maioria simples',
  vote: 'Nova votação',
  school: 'Critério da escola',
  direct: 'Voto direto',
  approval: 'Aprovação ou rejeição',
};
export type Slate = {
  id: string;
  number: number;
  name: string;
  approved: boolean;
  avatar?: string | null;
};
export type CandidateVoter = Entry & { id: string; missing: boolean };
export type Exception = { student_id: string; included: boolean };
export function electorate(
  students: CandidateVoter[],
  classrooms: string[] | null,
  exceptions: Exception[],
) {
  const overrides = new Map(exceptions.map((e) => [e.student_id, e.included]));
  const selected = classrooms && new Set(classrooms);
  return students.map((s) => {
    const inClass = !selected || selected.has(s.classroom);
    const override = overrides.get(s.id);
    const included = override ?? inClass;
    return { ...s, inClass, override, included, eligible: included && !s.missing };
  });
}
export function nextNumber(slates: Slate[]) {
  const taken = new Set(slates.map((s) => s.number));
  let n = 1;
  while (taken.has(n)) n++;
  return n;
}
// A prévia usa chaves locais, sem sessão ou identificadores de voto do servidor.
export function ballot(slates: Slate[], rules: Rules): Choice[] {
  const approved = slates.filter((s) => s.approved).sort((a, b) => a.number - b.number);
  if (!approved.length) return [];
  const options: Choice[] = [];
  for (const s of approved) {
    const identity = { number: s.number, avatar: s.avatar ?? undefined };
    if (approved.length === 1 && rules.single === 'approval') {
      options.push(
        { ...identity, id: 'approve', kind: 'approve', label: 'Aprovo' },
        { ...identity, id: 'reject', kind: 'reject', label: 'Rejeito' },
      );
    } else {
      options.push({
        ...identity,
        id: 'slate-' + s.number,
        kind: 'slate',
        label: String(s.number).padStart(2, '0') + ' · ' + s.name,
      });
    }
  }
  return [
    ...options,
    { id: 'blank', kind: 'blank', label: 'Branco' },
    { id: 'null', kind: 'null', label: 'Nulo' },
  ];
}
export function sameRules(a: Rules, b: Rules) {
  return a.victory === b.victory && a.single === b.single && a.tie === b.tie;
}
export function nextPreparationStep(state: {
  pending: number;
  approved: number;
  eligible: number;
  missing: number;
  enrolled: number;
}) {
  if (state.pending) return 'review';
  if (!state.approved) return 'add';
  if (!state.enrolled) return 'import';
  if (state.missing) return 'missing';
  if (!state.eligible) return 'filter';
  return 'ready';
}
export function preparationStatus(voters: ReturnType<typeof electorate>, slates: Slate[]) {
  const eligible = voters.filter((v) => v.eligible).length;
  const missing = voters.filter((v) => v.included && v.missing).length;
  const approved = slates.filter((s) => s.approved);
  const pending = slates.length - approved.length;
  const next = nextPreparationStep({
    approved: approved.length,
    pending,
    eligible,
    missing,
    enrolled: voters.length,
  });
  return { eligible, missing, approved, pending, next } as const;
}
