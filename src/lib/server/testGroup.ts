import { randomInt, createHash } from 'node:crypto';
import { z } from 'zod';
import type { Database, Query } from './db';
import { groupWait, readReport, validity } from '../validationRun';

const access = { code: z.string().regex(/^\d{6}$/), key: z.uuidv4() };
export const groupRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('create'), key: access.key }),
  z.strictObject({ action: z.literal('read'), ...access }),
  z.strictObject({ action: z.literal('close'), ...access }),
  z.strictObject({ action: z.literal('join'), ...access }),
  z.strictObject({ action: z.literal('leave'), ...access }),
  z.strictObject({ action: z.literal('send'), ...access, report: z.string().max(110) }),
]);
export type GroupRequest = z.infer<typeof groupRequest>;
type Device = { digest: string; report?: string };
type Row = { organizador: string; inicio: string | number; dispositivos: Record<string, Device> };
export type GroupReply = {
  code: string;
  slot: number;
  now: number;
  id?: string;
  report?: string;
  members?: { id: string; report?: string }[];
};
type Failure = { error: 'closed' | 'full' | 'invalid' | 'stale' };
const digest = (key: string) => createHash('sha256').update(key).digest('hex');
const scope = (q: Query, code: string) => q("select set_config('ensaio.codigo',$1,true)", [code]);

// Somente a página que criou o grupo tem a chave de consulta. O código curto
// admite novos aparelhos durante a contagem e nunca libera uma leitura coletiva.
export async function testGroup(db: Database, input: GroupRequest): Promise<GroupReply | Failure> {
  return db.transaction<GroupReply | Failure>(async (q) => {
    await q('set local role urna_ensaio');
    await q('set local search_path=pg_catalog,urna_ensaio');
    if (input.action === 'create') {
      await q('delete from grupos where inicio < extract(epoch from now()) - 7200');
      for (let i = 0; i < 5; i++) {
        const code = String(randomInt(1000000)).padStart(6, '0');
        await scope(q, code);
        const now = Date.now(),
          slot = Math.ceil(now / 1000) + groupWait;
        const rows = await q(
          'insert into grupos(codigo,vaga,organizador,inicio) values($1,$2,$3,$4) on conflict do nothing returning codigo',
          [code, randomInt(2048), digest(input.key), slot],
        );
        if (rows.length) return { code, slot, now };
      }
      return { error: 'full' };
    }
    const { code, key, action } = input;
    await scope(q, code);
    const [row] = await q<Row>(
      'select organizador,inicio,dispositivos from grupos where codigo=$1' +
        (action === 'read' ? '' : ' for update'),
      [code],
    );
    const now = Date.now();
    if (!row || Number(row.inicio) + validity <= now / 1000) return { error: 'closed' };
    const slot = Number(row.inicio),
      base = { code, slot, now };
    if (action === 'read' || action === 'close') {
      if (row.organizador !== digest(key)) return { error: 'closed' };
      if (action === 'close') {
        await q('delete from grupos where codigo=$1', [code]);
        return base;
      }
      return {
        ...base,
        members: Object.entries(row.dispositivos).map(([id, d]) => ({ id, report: d.report })),
      };
    }
    const token = digest(code + ':' + key);
    const id = token.slice(0, 8).toUpperCase();
    const device = row.dispositivos[id];
    const save = async (d: Device) => {
      // Parâmetros escalares em ambos os drivers. O PostgreSQL monta o objeto uma única vez.
      await q(
        `update grupos set dispositivos=jsonb_set(dispositivos,array[$2::text],
         jsonb_strip_nulls(jsonb_build_object('digest',$3::text,'report',$4::text)))
         where codigo=$1`,
        [code, id, d.digest, d.report ?? null],
      );
    };
    if (device && device.digest !== token) return { error: 'closed' };
    if (action === 'join') {
      if (!device) {
        if (now >= slot * 1000) return { error: 'closed' };
        if (Object.keys(row.dispositivos).length >= 100) return { error: 'full' };
        await save({ digest: token });
      }
      return { ...base, id, report: device?.report };
    }
    if (!device) return { error: 'closed' };
    if (action === 'leave') {
      if (device.report || now >= slot * 1000) return { error: 'closed' };
      await q('update grupos set dispositivos=dispositivos - $2::text where codigo=$1', [code, id]);
      return { ...base, id };
    }
    const r = readReport(input.report, now);
    if (
      !r ||
      r.code !== code ||
      r.id !== id ||
      r.group !== slot ||
      now < slot * 1000 - 2000 ||
      r.at < slot - 2
    )
      return { error: 'invalid' };
    if (device.report !== input.report) {
      const previous = device.report && readReport(device.report, now);
      if (previous && (previous.revision! >= r.revision! || r.at !== previous.at))
        return { error: 'stale' };
      await save({ digest: token, report: input.report });
    }
    return { ...base, id };
  });
}
