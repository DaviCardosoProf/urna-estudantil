import type { Rules, Slate } from './preparation';
export type RoundMode = 'first' | 'decider' | 'qualifier' | 'runoff';
export type Resolution =
  'advance' | 'prepare' | 'launch' | 'confirm' | 'finish' | 'archive' | 'inconclusive';
export type Decision = {
  action: 'settle';
  operation: Resolution;
  round: string;
  present: number;
  selected: string[];
};
export type Score = { label: string; votes: number; kind: string; slate?: string };
export type CountPlan = {
  kind: 'winner' | 'empty' | 'equal' | 'rejected' | 'mismatch' | 'runoff' | 'tie' | 'choose';
  winner?: string;
  slots?: number;
  qualify?: boolean;
  reserved?: string[];
  candidates?: string[];
};
export type Tally = {
  id: string;
  number: number;
  mode: RoundMode;
  eligible: number;
  received: number;
  present: number;
  valid?: number;
  scores?: Score[];
  plan: CountPlan;
};
export type Report = Tally & {
  winner?: string;
  selected: string[];
  at: string;
  outcome:
    | 'winner'
    | 'external'
    | 'mismatch'
    | 'runoff'
    | 'qualifier'
    | 'decider'
    | 'repeat'
    | 'empty'
    | 'equal'
    | 'rejected';
  next?: { mode: RoundMode; ids: string[] };
};
export type Results = {
  mode?: RoundMode;
  finished?: boolean;
  waiting?: boolean;
  canLaunch?: boolean;
  occupied?: boolean;
  nextMode?: RoundMode;
  rules?: Rules;
  slates?: Omit<Slate, 'approved'>[];
  tally?: Tally;
  reports?: Report[];
  archivedAt?: string;
  year?: number;
};
export const roundName = (mode?: RoundMode, n = 1) =>
  mode === 'qualifier'
    ? 'Desempate de classificação'
    : mode === 'decider'
      ? 'Desempate final'
      : mode === 'runoff'
        ? '2º turno'
        : n === 1
          ? '1º turno'
          : 'Repetição do 1º turno';
export const outcomes: Record<Report['outcome'], string> = {
  winner: 'Chapa eleita',
  external: 'Eleita por desempate da escola',
  mismatch: 'Eleição inconclusiva',
  equal: 'Empate na aprovação',
  rejected: 'Chapa única rejeitada',
  empty: 'Nenhum voto válido',
  runoff: 'Classificação para o 2º turno',
  qualifier: 'Desempate pela classificação',
  decider: 'Desempate pela vitória',
  repeat: 'Nova votação',
};
