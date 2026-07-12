# @ceoclaw/field-assistant

Прототип цепочки **«голос прораба → структурированный факт-черновик → evidence dry-run»**.

Направление №2 из решения 11.07 (полевой ассистент). **Не мобильное приложение** — доказательство пайплайна.

## Цепочка

```
аудио (m4a/wav) ──► whisper-cli (локально) ──► текст
        │                                        │
        └──────────── --text (тест без ASR) ─────┘
                              │
                              ▼
                    parseFieldReport()
              (словарь + регэкспы, без LLM)
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
     inbox markdown (--inbox)          evidence dry-run
   samemind memory_write_inbox         sourceType: field_voice
         формат                              │
                                             ▼
                                    CEOClaw evidence ledger
                                    (human-gate, не POST в MVP)
```

## Вход

| Режим | Флаг | Описание |
|-------|------|----------|
| Текст | `--text "..."` | Прямой ввод (основной путь тестов) |
| Аудио | `--audio file.m4a` | Локальный ASR через `whisper-cli` |
| Дата | `--date YYYY-MM-DD` | Fallback для «сегодня/вчера» |

## Выход

1. **FieldReport JSON** — `{когда, участок/ПК, вид работ, техника, объём?, замечания, source: field-voice, confidence}`
2. **Inbox markdown** — блок в формате `memory_write_inbox` (samemind `inbox/<agent>.md`)
3. **EvidenceUpsertInput** — контракт как у `video-evidence-adapter`, `sourceType: field_voice`

## CLI

```bash
# Текстовый dry-run (без ASR)
npx tsx packages/field-assistant/src/cli.ts \
  --text "на пикете одиннадцать плюс двадцать закончили планировку, грейдер один" \
  --json

# Запись в inbox (локальный файл, не живой MCP)
npx tsx packages/field-assistant/src/cli.ts \
  --text "..." \
  --inbox ~/gbrain/inbox/field-assistant.md \
  --write-inbox

# Аудио (если whisper-cli + модель доступны)
npx tsx packages/field-assistant/src/cli.ts --audio memo.m4a
```

## Маппинг видов работ

Справочник из `@ceoclaw/id-doc-draft` → `mapping-data.json`:

- `планировка_грунта` + `автогрейдер` → E-ZP-01, E-ZP-02
- `уплотнение_грунта` + `каток` → E-ZP-03
- `укладка_асфальта` + `асфальтоукладчик` → E-PV-01, E-PV-02
- и т.д.

Нераспознанное → `workType.status: unknown`, пустые `candidateCodes` (честный unknown).

## ASR

- Бинарь: `whisper-cli` (`/opt/homebrew/bin/whisper-cli`)
- Модель: `WHISPER_MODEL` env или autodetect (`ggml-base.bin`, tiny test model)
- Фолбэк `--text` обязателен и тестируется без ASR
- Интеграционный тест ASR — `skip` если whisper недоступен

## Границы (важно)

| ✅ Делает | ❌ Не делает |
|-----------|-------------|
| Черновик факта для inbox | Замена ОЖР / журнала |
| Кандидаты позиций сметы | Авто-объём для КС-2 |
| Evidence dry-run | Живой POST в API |
| Human-gate disclaimer | LLM-извлечение (MVP) |

**Объём из голоса** — только если прораб явно назвал число; иначе `unknown`. Никогда не уходит в оплату без human-gate.

## Тесты

```bash
cd packages/field-assistant && npm test
```

4 текстовые фикстуры прорабской речи + vocabulary + evidence contract + ASR skip.

## Связь с экосистемой

- `video-evidence-adapter` — тот же evidence-контракт, другой `sourceType`
- `id-doc-draft` — общий mapping-data.json
- samemind — inbox через `memory_write_inbox` формат
- home-ai-polygone — ASR контур (whisper → LLM → piper); здесь только ASR-часть
