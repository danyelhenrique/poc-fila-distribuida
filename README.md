# Fila distribuída para tarefas de LLM

Processa chamadas de LLM com vários workers, sem perder nem duplicar trabalho.

```mermaid
flowchart LR
  C[Cliente] --> API[API HTTP] --> Q[(PostgreSQL)]
  Q --> W1[Worker] --> M[Modelo principal]
  W1 --> F[Modelo reserva]
  API --> P[Prometheus]
```

## Funcionalidades

- Idempotência por chave e `SKIP LOCKED`
- Reserva com prazo: job de worker caído volta para a fila
- Retentativa com espera crescente, fila morta e reprocessamento
- Fallback entre modelos
- API autenticada, métricas com p95 e logs estruturados

## Como rodar

Variáveis em [.env.example](.env.example). A IA usa qualquer API compatível com OpenAI (Ollama: `LLM_BASE_URL=http://localhost:11434/v1`).

```bash
npm install
docker compose up -d db
DATABASE_URL=postgres://postgres:poc@localhost:5544/postgres npm test
# tudo junto: docker compose --profile app up --build
```

## Tela (React)

```bash
npm run worker
cd web && npm install && npm run dev   # http://localhost:5173
```

## Plataformas conectadas

- **Kafka** (ou Azure Event Hubs): o tópico `chamados` alimenta a fila; teste com `KAFKA_BROKERS=localhost:9092`
- **Azure AI Foundry ou APIM para o LLM**: basta ajustar `LLM_BASE_URL` e `APIM_SUBSCRIPTION_KEY`

Os conectores de Azure, Microsoft Graph e Databricks estão prontos para receber credenciais e **não foram testados contra os serviços reais**.

## Limites

Entrega ao menos uma vez: se o prazo vencer durante uma chamada lenta, o modelo pode ser chamado duas vezes. `/metrics` é aberto.
