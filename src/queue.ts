import pg from 'pg';

export type Model = (input: string) => Promise<string>;

export async function setup(db: pg.Pool) {
  await db.query(`create table if not exists jobs (
    key text primary key, input text not null, status text not null default 'pendente',
    attempts int not null default 0, output text, model text, ms int,
    run_at timestamptz not null default now())`);
}

// Idempotência: a mesma chave não entra duas vezes
export async function enqueue(db: pg.Pool, key: string, input: string) {
  const r = await db.query('insert into jobs (key, input) values ($1,$2) on conflict do nothing', [key, input]);
  return r.rowCount === 1;
}

// Reserva com prazo (lease): a transação fecha antes da chamada ao modelo.
// Se o worker morrer, o job volta a ficar disponível quando o prazo vence.
export async function claim(db: pg.Pool, leaseSecs = 120) {
  const { rows } = await db.query(
    `update jobs set status='processando', attempts=attempts+1, run_at=now() + make_interval(secs => $1)
     where key = (select key from jobs where status in ('pendente','processando') and run_at <= now()
                  order by run_at limit 1 for update skip locked)
     returning *`, [leaseSecs]);
  return rows[0] as { key: string; input: string; attempts: number } | undefined;
}

export async function work(db: pg.Pool, models: [string, Model][], maxAttempts = 3): Promise<boolean> {
  const job = await claim(db);
  if (!job) return false;
  const start = Date.now();
  let done: { name: string; output: string } | undefined;
  for (const [name, model] of models) {  // fallback entre modelos
    try { done = { name, output: await model(job.input) }; break; }
    catch (e) { log('modelo_falhou', { key: job.key, model: name, error: String(e) }); }
  }
  const status = done ? 'concluido' : job.attempts >= maxAttempts ? 'morto' : 'pendente';
  // attempts no where: ignora o resultado de um worker que perdeu o prazo
  await db.query(
    `update jobs set status=$2, output=$3, model=$4, ms=$5, run_at=now() + make_interval(secs => $6) where key=$1 and attempts=$7`,
    [job.key, status, done?.output, done?.name, Date.now() - start, done ? 0 : 2 ** job.attempts, job.attempts]);
  log('job', { key: job.key, status, model: done?.name, ms: Date.now() - start });
  return true;
}

export async function reprocess(db: pg.Pool) {
  return (await db.query(`update jobs set status='pendente', attempts=0, run_at=now() where status='morto'`)).rowCount ?? 0;
}

export const listJobs = async (db: pg.Pool) => (await db.query('select key, status, attempts, model, ms, output from jobs order by run_at desc limit 50')).rows;
export const getJob = async (db: pg.Pool, key: string) => (await db.query('select * from jobs where key=$1', [key])).rows[0];
export const log = (event: string, data: object) => console.log(JSON.stringify({ at: new Date().toISOString(), event, ...data }));

export async function metrics(db: pg.Pool) {
  const r = await db.query(`select status, count(*)::int as total, coalesce(avg(ms),0)::int as ms_medio,
    coalesce(percentile_cont(0.95) within group (order by ms),0)::int as ms_p95 from jobs group by status`);
  return r.rows as { status: string; total: number; ms_medio: number; ms_p95: number }[];
}
