import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import pg from 'pg';
import { http } from '../src/http.js';
import { claim, enqueue, getJob, reprocess, setup, work, type Model } from '../src/queue.js';

const falha: Model = async () => { throw new Error('fora do ar'); };

test('idempotência, fallback, lease, fila morta e API', { skip: !process.env.DATABASE_URL }, async () => {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  await db.query('drop table if exists jobs');
  await setup(db);

  assert.equal(await enqueue(db, 'a', 'oi'), true);
  assert.equal(await enqueue(db, 'a', 'oi'), false);
  await work(db, [['principal', falha], ['reserva', async (s) => s.toUpperCase()]]);
  assert.equal((await getJob(db, 'a')).model, 'reserva');

  await enqueue(db, 'b', 'x');
  assert.equal((await claim(db, 0))!.key, 'b'); // worker "morre" sem concluir
  assert.equal((await claim(db, 60))!.key, 'b'); // prazo vencido: outro assume
  await db.query("update jobs set run_at=now() where key='b'");
  await work(db, [['m', falha]]);
  assert.equal((await getJob(db, 'b')).status, 'morto');
  assert.equal(await reprocess(db), 1);

  const server = http(db, 't');
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  assert.equal((await fetch(`${base}/jobs/a`)).status, 401);
  const res = await fetch(`${base}/jobs`, { method: 'POST', headers: { authorization: 'Bearer t' }, body: '{"key":"c","input":"y"}' });
  assert.equal(res.status, 202);
  assert.match(await (await fetch(`${base}/metrics`)).text(), /jobs_ms_p95/);
  server.close();
  await db.end();
});
