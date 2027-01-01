import { it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { embedded } from './db';
import { testGroup, groupRequest, type GroupReply, type GroupRequest } from './testGroup';
import { encodeReport, validity } from '../validationRun';

it('isola organizadores e aparelhos, aceita seis envios e impede que uma repetição desfaça a atualização', async () => {
  const db = await embedded();
  const call = (input: GroupRequest) => testGroup(db, groupRequest.parse(input));
  const key = randomUUID();
  try {
    const group = (await call({ action: 'create', key })) as GroupReply;
    const { code, slot } = group;
    expect(code).toMatch(/^\d{6}$/);
    const keys = Array.from({ length: 6 }, () => randomUUID());
    const members = (await Promise.all(
      keys.map((key) => call({ action: 'join', code, key })),
    )) as GroupReply[];
    const read = () => call({ action: 'read', code, key }) as Promise<GroupReply>;
    expect((await read()).members).toHaveLength(6);
    const [storage] = await db.transaction((q) =>
      q(
        `select count(*)::int as devices,
      bool_and(jsonb_typeof(value)='object' and value ? 'digest') as structured
      from urna_ensaio.grupos, lateral jsonb_each(dispositivos) where codigo=$1`,
        [code],
      ),
    );
    expect(storage).toEqual({ devices: 6, structured: true });
    const extra = randomUUID();
    await call({ action: 'join', code, key: extra });
    expect((await read()).members).toHaveLength(7);
    await call({ action: 'leave', code, key: extra });
    expect((await read()).members).toHaveLength(6);
    expect(await call({ action: 'join', code, key: keys[0] })).toMatchObject({ id: members[0].id });
    expect(await call({ action: 'read', code, key: keys[0] })).toEqual({ error: 'closed' });
    expect(await call({ action: 'close', code, key: keys[1] })).toEqual({ error: 'closed' });
    const data = (i: number, revision = 1) => ({
      action: 'send' as const,
      key: keys[i],
      code,
      report: encodeReport({
        id: members[i].id!,
        at: slot,
        group: slot,
        code,
        revision,
        sound: 1,
        passed: 3,
        slowest: 50,
        recovery: revision === 1 ? 1 : 2,
      }),
    });
    expect(await call(data(0))).toEqual({ error: 'invalid' });
    const clock = vi.spyOn(Date, 'now').mockReturnValue((slot + 1) * 1000);
    expect(await call({ action: 'join', code, key: randomUUID() })).toEqual({ error: 'closed' });
    expect(await call({ ...data(0), key: keys[1] })).toEqual({ error: 'invalid' });
    expect(await call({ ...data(0), report: 'URNA1:ABCDEFGH' })).toEqual({ error: 'invalid' });
    await Promise.all(keys.map((_, i) => call(data(i))));
    await call(data(0, 2));
    expect(await call(data(0, 2))).toMatchObject({ id: members[0].id });
    expect(await call(data(0))).toEqual({ error: 'stale' });
    const lines = (await read()).members!;
    expect(lines.filter((d) => d.report)).toHaveLength(6);
    expect(lines.find((d) => d.id === members[0].id)?.report).toBe(data(0, 2).report);
    expect(JSON.stringify(lines)).not.toContain('digest');
    expect(await call({ action: 'join', code, key: keys[1] })).toMatchObject({
      report: data(1).report,
    });
    clock.mockReturnValue((slot + validity) * 1000);
    expect(await call({ action: 'read', code, key })).toEqual({ error: 'closed' });
    clock.mockRestore();
    expect(await call({ action: 'close', code, key })).toMatchObject({ code });
    expect(await call({ action: 'read', code, key })).toEqual({ error: 'closed' });
  } finally {
    vi.restoreAllMocks();
    await db.close();
  }
}, 45000);
