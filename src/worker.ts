import pg from 'pg';
import { http } from './http.js';
import { consume } from './kafka.js';
import { llm, llmOn } from './llm.js';
import { setup, work, type Model } from './queue.js';

const { DATABASE_URL, API_TOKEN, PORT = '9464', HOST = '127.0.0.1', CONCURRENCY = '2' } = process.env;
if (!llmOn() || !DATABASE_URL || !API_TOKEN) throw new Error('defina LLM_BASE_URL, DATABASE_URL e API_TOKEN');

const db = new pg.Pool({ connectionString: DATABASE_URL });
await setup(db);

const models = [process.env.LLM_MODEL ?? 'llama3.1', process.env.LLM_FALLBACK_MODEL]
  .filter((m): m is string => Boolean(m))
  .map((m): [string, Model] => [m, (input) => llm('Resuma o chamado em uma frase.', input, m)]);

http(db, API_TOKEN).listen(Number(PORT), HOST);
if (process.env.KAFKA_BROKERS) await consume(db, process.env.KAFKA_BROKERS);

async function loop() {
  for (;;) if (!(await work(db, models))) await new Promise((r) => setTimeout(r, 1000));
}
await Promise.all(Array.from({ length: Number(CONCURRENCY) }, loop));
