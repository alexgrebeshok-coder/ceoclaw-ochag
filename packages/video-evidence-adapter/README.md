# @ceoclaw/video-evidence-adapter

Адаптер **видео-факт → evidence ledger CEOClaw**: читает JSON-массив событий смены (work type, техника, период, confidence, `clip_id`) и преобразует в контракт `EvidenceUpsertInput` для `POST /api/evidence`.

## Поток

```mermaid
flowchart LR
  VF[video_fact_offline.py\n+ activity_summary] --> JSON[events.json]
  JSON --> ADP[video-evidence-adapter]
  ADP -->|dry-run| REP[отчёт JSON]
  ADP -->|post localhost/staging| API["CEOClaw POST /api/evidence"]
  API --> LEDGER[(EvidenceRecord Prisma)]
  ADP --> STATE[.video-evidence-adapter-state.json]
```

## Маппинг (кратко)

| Video-fact поле | Evidence поле |
|-----------------|---------------|
| `activity` | `title` (человекочитаемо), `metadata.activity` |
| `machine_type` | `title`, `metadata.machineType` |
| `start` / `end` | `observedAt` / `reportedAt` |
| `confidence` | `confidence` |
| `clip_id` | `sourceRef`, `metadata.clipRef` / `attachmentRef` |
| `clip_id\|start\|activity` | `metadata.idempotencyKey`, `entityRef` (дедуп) |
| `task_id`, `station`, `camera` | `metadata.*` |
| — | `sourceType=video_fact:mlx_pipeline`, `entityType=video_fact_event`, `verificationStatus=observed` |

Серверный upsert по `@@unique([sourceType, entityType, entityRef])` — повтор той же тройки обновляет запись, не плодит дубль.

## CLI

```bash
# dry-run (по умолчанию) — только отчёт
npx tsx packages/video-evidence-adapter/src/cli.ts ./events.json

# реальный ingest (только localhost / staging)
export CEOCLAW_API_TOKEN="$DASHBOARD_API_KEY"
npx tsx packages/video-evidence-adapter/src/cli.ts ./events.json \
  --post http://localhost:3000 \
  --project-id p-road-1
```

Флаги:

- `--dry-run` — ничего не POSTит (дефолт)
- `--post <base-url>` — Bearer `CEOCLAW_API_TOKEN` (fallback: `CEOCLAW_API_KEY`, `DASHBOARD_API_KEY`)
- `--state-file <path>` — локальный журнал обработанных idempotency keys
- `--project-id <id>` — проставить `projectId` во все записи

## Границы

- **Прод / Neon / Vercel production не дёргать** — `assertSafePostTarget` блокирует известные prod-хосты; до решения владельца только `localhost` и staging/preview.
- Адаптер **не выводит объёмы** — только evidence о времени/активности (как id-doc-draft).
- Живые API в тестах — **моки**; CI гоняет только unit-тесты пакета.

## Тесты

```bash
cd packages/video-evidence-adapter && npm test
```

## Зависимости входного JSON

Массив объектов `VideoFactEvent` — тот же контракт, что `@ceoclaw/id-doc-draft` (`shiftEvents` в fixtures). Источник: `openclaw-workspace/tools/video_fact_offline.py` + агрегация смены.
