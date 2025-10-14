import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { consume, kafka } from '../src/kafka.js';
import { getJob, setup } from '../src/queue.js';

test('mensagem do Kafka vira job', { skip: !process.env.KAFKA_BROKERS, timeout: 60_000 }, async () => {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  await setup(db);
  const topic = `t${Date.now()}`;
  const consumer = await consume(db, process.env.KAFKA_BROKERS!, topic);
  const producer = kafka(process.env.KAFKA_BROKERS!).producer();
  await producer.connect();
  await producer.send({ topic, messages: [{ value: 'lixo' }, { value: JSON.stringify({ key: topic, input: 'oi' }) }] });
  while (!(await getJob(db, topic))) await new Promise((r) => setTimeout(r, 500));
  assert.equal((await getJob(db, topic)).input, 'oi');
  await producer.disconnect();
  await consumer.disconnect();
  await db.end();
});
