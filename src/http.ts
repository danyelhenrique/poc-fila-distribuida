import { createServer } from 'node:http';
import type pg from 'pg';
import { enqueue, getJob, listJobs, metrics, reprocess } from './queue.js';

export function http(db: pg.Pool, token: string) {
  return createServer(async (req, res) => {
    const send = (code: number, data: unknown, type = 'application/json') =>
      res.writeHead(code, { 'content-type': type }).end(typeof data === 'string' ? data : JSON.stringify(data));
    try {
      if (req.url === '/metrics') {
        const rows = await metrics(db);
        const lines = rows.flatMap((r) => [`jobs_total{status="${r.status}"} ${r.total}`, `jobs_ms_p95{status="${r.status}"} ${r.ms_p95}`]);
        return void send(200, lines.join('\n') + '\n', 'text/plain');
      }
      if (req.headers.authorization !== `Bearer ${token}`) return void send(401, { error: 'não autorizado' });
      if (req.method === 'GET' && req.url === '/jobs') return void send(200, await listJobs(db));
      if (req.method === 'POST' && req.url === '/jobs') {
        let s = '';
        for await (const d of req) { s += d; if (s.length > 20_000) return void send(413, { error: 'corpo grande demais' }); }
        const { key, input } = JSON.parse(s);
        if (typeof key !== 'string' || typeof input !== 'string') return void send(422, { error: 'key e input obrigatórios' });
        const created = await enqueue(db, key, input);
        return void send(created ? 202 : 200, { created });
      }
      if (req.method === 'POST' && req.url === '/jobs/reprocess') return void send(200, { total: await reprocess(db) });
      const job = req.url?.startsWith('/jobs/') ? await getJob(db, decodeURIComponent(req.url.slice(6))) : undefined;
      return void (job ? send(200, job) : send(404, { error: 'não encontrado' }));
    } catch {
      send(400, { error: 'requisição inválida' });
    }
  });
}
