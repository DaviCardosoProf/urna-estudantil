import { error } from '@sveltejs/kit';
import { randomBytes, randomInt } from 'node:crypto';
import { z } from 'zod';
import type { Database, Query } from './db';
import { requireOwner } from './portal';
import type { Station, Terminal, RollRow } from '../polling';
import { deviceHash } from './vote';

const control = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('settle'),
    operation: z.enum(['advance', 'prepare', 'launch', 'finish', 'confirm', 'archive', 'inconclusive']),
    round: z.uuid(),
    present: z.number().int().min(0).max(2147483647),
    selected: z.array(z.uuid()).max(2),
  }),
  z.strictObject({
    action: z.literal('pair'),
    code: z.string().regex(/^[A-Z2-9]{8}$/),
    label: z.string().trim().max(48),
  }),
  z.strictObject({ action: z.literal('block'), device: z.uuid() }),
  z.strictObject({
    action: z.literal('open'),
    revision: z.number().int().positive(),
    version: z.string().length(32),
  }),
  z.strictObject({
    action: z.enum(['pause', 'resume', 'close']),
    revision: z.number().int().positive(),
    round: z.uuid(),
  }),
]);
export async function station(q: Query, sid: string, eid: string) {
  try {
    const [row] = await q<{ info: Station }>(
      `
      select (s - array['run','setup','archive','count','clerk','manage']) ||
        jsonb_build_object('attendanceOpen', s->'clerk' = 'true'::jsonb and s ? 'round') as info
      from station($1,$2) as t(s)`,
      [sid, eid],
    );
    return row.info;
  } catch (ex) {
    if ((ex as { code?: string }).code === '42501') error(403, 'Você não tem acesso a esta eleição.');
    throw ex;
  }
}
// O placar ao vivo só sai do servidor quando o administrador abre as parciais.
// A consulta de chapas não inclui a contagem de cada opção.
export function stationView(info: Station, section?: string | null): Station {
  if (!info.scores || section === 'apuracao') return info;
  const { scores, ...summary } = info;
  if (section === 'chapas') {
    summary.options = scores.filter((row) => row.kind === 'slate').map((row) => row.label);
  }
  return summary;
}

const failures: Record<string, string> = {
  selection: 'Selecione somente as chapas empatadas para as vagas indicadas.',
  difference: 'Confira a diferença entre cédulas e presenças antes de continuar.',
  invalid: 'Essa ação não se aplica ao resultado atual.',
  occupied: 'Já há outra votação aberta ou pausada nesta escola.',
  changed: 'A eleição ou a lista mudou. Confira o resumo atualizado.',
  slates: 'Aprove as chapas antes de abrir a votação.',
  roster: 'Revise a lista de eleitores antes de abrir a votação.',
  devices: 'Autorize uma urna antes de abrir a votação.',
  code: 'Código inválido, vencido ou já utilizado. Confira a tela da urna.',
  name: 'Já existe uma urna com esse nome. Escolha outro.',
  unknown: 'Urna não encontrada nesta eleição.',
};
export async function operate(q: Query, sid: string, eid: string, input: unknown) {
  await requireOwner(q, sid, eid);
  const checked = control.safeParse(input);
  if (!checked.success) error(400, 'Confira os dados e tente novamente.');
  const a = checked.data;
  let result: string;
  if (a.action === 'settle') {
    result = (
      await q<{ status: string }>('select settle($1,$2,$3,$4,$5::uuid[],$6) status', [
        sid,
        eid,
        a.round,
        a.operation,
        '{' + a.selected.join(',') + '}',
        a.present,
      ])
    )[0].status;
  } else if (a.action === 'pair' || a.action === 'block') {
    let label = a.action === 'pair' ? a.label : null;
    if (a.action === 'pair') {
      // Serializa autorizações simultâneas em telas diferentes.
      await q('select pg_advisory_xact_lock(hashtextextended($1,3))', [eid]);
      if (!label) {
        const devices = (await station(q, sid, eid)).terminals ?? [];
        const names = new Set(devices.map((d) => d.label.toLowerCase()));
        let number = 1;
        while (names.has('urna ' + number)) number++;
        label = 'Urna ' + number;
      }
    }
    result = (
      await q<{ status: string }>('select manage_terminal($1,$2,$3,$4,$5) status', [
        sid,
        eid,
        a.action === 'pair' ? a.code : null,
        label,
        a.action === 'block' ? a.device : null,
      ])
    )[0].status;
  } else {
    result = (
      await q<{ status: string }>('select conduct($1,$2,$3,$4,$5,$6) status', [
        sid,
        eid,
        a.action,
        a.revision,
        a.action === 'open' ? a.version : null,
        a.action === 'open' ? null : a.round,
      ])
    )[0].status;
  }
  if (result !== 'ok') error(409, failures[result] ?? 'Não foi possível concluir a ação.');
  return station(q, sid, eid);
}
export async function attendance(q: Query, sid: string, eid: string, round: string) {
  const info = await station(q, sid, eid);
  if (!info.attendanceOpen || info.round !== round) error(403, 'A chamada não está disponível.');
  return q<RollRow>(
    'select id,name,classroom,registration,call_no,present,revision from attendance where school_id=$1 and election_id=$2 and round_id=$3 order by classroom,name,call_no,id',
    [sid, eid, round],
  );
}
export async function markAttendance(
  q: Query,
  sid: string,
  eid: string,
  id: string,
  present: boolean,
  revision: number | null,
  round: string | null,
) {
  const [row] = await q<{ id: string; present: boolean; revision: number }>(
    `update attendance set present=$1
  where id=$2 and school_id=$3 and election_id=$4 and round_id is not distinct from $5::uuid
  and (round_id is null or revision=$6 or present=$1) returning id,present,revision`,
    [present, id, sid, eid, round, revision],
  );
  if (!row) {
    if (
      round &&
      (
        await q(
          'select 1 from attendance where id=$1 and school_id=$2 and election_id=$3 and round_id=$4',
          [id, sid, eid, round],
        )
      ).length
    )
      error(409, 'A presença mudou em outra tela. Confira a lista.');
    error(403, 'Acesso à chamada indisponível.');
  }
  return row;
}

export const keyCookie = 'urna_terminal';
export const makeKey = () => randomBytes(32).toString('hex');
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export async function terminalState(db: Database, key: string): Promise<Terminal> {
  const proposed = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('');
  return db.transaction(async (q) => {
    await q('set local role urna_kiosk');
    return (
      await q<{ info: Terminal }>('select urna.terminal_state($1,$2) info', [deviceHash(key), proposed])
    )[0].info;
  });
}
