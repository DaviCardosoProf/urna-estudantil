import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync,
  realpathSync,
  existsSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import postgres from 'postgres';
import type { Database, Query } from '../src/lib/server/db';

// Inicia um cluster descartável, sem aceitar uma URL de banco existente.
export async function freshPostgres(bin: string): Promise<Database> {
  const temp = realpathSync(tmpdir());
  const root = mkdtempSync(join(temp, 'urna-test-'));
  const data = join(root, 'data'),
    pw = join(root, 'pw');
  const password = randomBytes(24).toString('hex');
  const server = createServer();
  await new Promise<void>((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Porta indisponível');
  const port = address.port;
  await new Promise<void>((ok) => server.close(() => ok()));
  // O processo do Postgres não pode herdar os pipes do pg_ctl no Windows.
  const run = (name: string, ...args: string[]) =>
    execFileSync(join(bin, name + (process.platform === 'win32' ? '.exe' : '')), args, {
      windowsHide: true,
      timeout: 20000,
      stdio: 'ignore',
    });
  let started = false;
  const client = postgres({
    host: '127.0.0.1',
    port,
    user: 'postgres',
    password,
    database: 'postgres',
    ssl: false,
    prepare: false,
    max: 10,
  });
  async function close() {
    await client.end({ timeout: 3 });
    const pid = join(data, 'postmaster.pid');
    if (started || existsSync(pid)) run('pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop');
    if (
      !existsSync(pid) &&
      realpathSync(root) === root &&
      dirname(root) === temp &&
      basename(root).startsWith('urna-test-')
    )
      rmSync(root, { recursive: true, maxRetries: 5, retryDelay: 250 });
  }
  try {
    writeFileSync(pw, password + '\n', { mode: 0o600 });
    run(
      'initdb',
      '-D',
      data,
      '-U',
      'postgres',
      '--pwfile=' + pw,
      '--auth=scram-sha-256',
      '--encoding=UTF8',
      '--locale=C',
      '--no-sync',
    );
    run(
      'pg_ctl',
      '-D',
      data,
      '-l',
      join(root, 'postgres.log'),
      '-o',
      '-h 127.0.0.1 -p ' + port,
      '-w',
      'start',
    );
    started = true;
    for (const file of readdirSync('supabase/migrations')
      .filter((f) => f.endsWith('.sql'))
      .sort()) {
      await client.unsafe(readFileSync(join('supabase/migrations', file), 'utf8')).simple();
    }
    const reserved = await client.reserve();
    try {
      const pids = await Promise.all([
        reserved`select pg_backend_pid() pid`,
        client`select pg_backend_pid() pid`,
      ]);
      if (pids[0][0].pid === pids[1][0].pid) throw Error('O teste exige duas conexões');
    } finally {
      reserved.release();
    }
    return {
      async transaction<T>(fn: (q: Query) => Promise<T>) {
        return (await client.begin((tx) =>
          fn(
            async <R>(sql: string, args: unknown[] = []) =>
              Array.from(await tx.unsafe(sql, args as never[])) as R[],
          ),
        )) as T;
      },
      close,
    };
  } catch (e) {
    await close();
    throw e;
  }
}
