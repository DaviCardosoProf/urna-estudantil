export type Choice = {
  avatar?: string;
  number?: number;
  id: string;
  kind: 'slate' | 'blank' | 'null' | 'approve' | 'reject';
  label: string;
};
// O turno fornece as opções. A grade só organiza a apresentação, sem criar ou reordenar chapas.
export function ballotGroups(choices: Choice[]) {
  const entries = choices.filter((c) => c.kind !== 'blank' && c.kind !== 'null');
  const extras = choices.filter((c) => c.kind === 'blank' || c.kind === 'null');
  const columns = entries.length === 1 ? 1 : entries.length === 2 || entries.length === 4 ? 2 : 3;
  return { entries, extras, columns, approval: entries.find((c) => c.kind === 'approve') };
}
// No simulador pode haver chapas sem número. A escolha e a revisão usam a mesma lista.
export function numberSlates(choices: Choice[]): Choice[] {
  const taken = new Set(choices.filter((c) => c.kind === 'slate').map((c) => c.number));
  let next = 1;
  return choices.map((c) => {
    if (c.kind !== 'slate' || c.number != null) return c;
    while (taken.has(next)) next++;
    return { ...c, number: next++ };
  });
}
// O nome cadastrado pode conter o mesmo separador usado pelo servidor.
export function choiceLabel(option: Choice) {
  if (option.kind === 'blank') return 'Em branco';
  if (option.kind !== 'slate' || option.number == null) return option.label;
  const prefix = String(option.number).padStart(2, '0') + ' · ';
  return option.label.startsWith(prefix) ? option.label.slice(prefix.length) : option.label;
}
export type VoteCommand =
  | { action: 'start' }
  | { action: 'cast'; session: string; choice: string }
  | { action: 'cancel' | 'status'; session: string };
export const voteErrors = {
  denied: 'Urna sem autorização. Peça ao administrador que autorize o aparelho.',
  invalid: 'Solicitação inválida. Inicie outra sessão.',
  expired: 'Esta sessão expirou ou foi interrompida. Inicie outra sessão.',
  choice: 'Esta opção não pertence ao turno. Inicie outra sessão.',
  paused: 'A votação está pausada. Aguarde a retomada antes de iniciar outra sessão.',
  closed: 'Este turno foi encerrado.',
  full: 'O limite de cédulas deste turno foi atingido.',
  interval: 'Aguarde o intervalo entre eleitores.',
} as const;
export type VoteReply =
  { session: string; choices: Choice[] } | { recorded: boolean } | { error: keyof typeof voteErrors };
