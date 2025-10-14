import { Kafka, logLevel } from 'kafkajs';
import type pg from 'pg';
import { enqueue, log } from './queue.js';

export const kafka = (brokers: string) => new Kafka({
  clientId: 'fila', brokers: brokers.split(','), logLevel: logLevel.NOTHING,
  // Azure Event Hubs: KAFKA_PASSWORD = connection string
  ...(process.env.KAFKA_PASSWORD && { ssl: true, sasl: { mechanism: 'plain', username: process.env.KAFKA_USERNAME ?? '$ConnectionString', password: process.env.KAFKA_PASSWORD } }),
});

// Consome o tópico e enfileira; a chave do job torna a reentrega inofensiva
export async function consume(db: pg.Pool, brokers: string, topic = 'chamados') {
  const k = kafka(brokers);
  const admin = k.admin();
  await admin.connect();
  await admin.createTopics({ topics: [{ topic }] });
  await admin.disconnect();
  const consumer = k.consumer({ groupId: 'fila-workers' });
  await consumer.connect();
  await consumer.subscribe({ topic, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => {
      try {
        const { key, input } = JSON.parse(String(message.value));
        if (typeof key === 'string' && typeof input === 'string') await enqueue(db, key, input);
        else log('mensagem_invalida', { offset: message.offset });
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;  // erro de banco: o Kafka reentrega
        log('mensagem_invalida', { offset: message.offset });
      }
    },
  });
  return consumer;
}
