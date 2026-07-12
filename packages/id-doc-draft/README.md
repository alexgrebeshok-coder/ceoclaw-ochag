# @ceoclaw/id-doc-draft

CEOClaw ID Doc Draft — видео-факт события смены → черновик строк КС-6а (human-gated, никогда auto-volume).

## Границы

- **Это черновик, НЕ документ** — только предзаполнение и свидетельство, не юридическая запись.
- **Human-gate обязательный** — любая строка требует заполнения/подтверждения человеком (ПТО/геодезия).
- **Объём из видео НИКОГДА не выводится** — камера = свидетельство, а не замер; `volume_source='auto'` невозможен.
- **Только контур КС-6а/КС-2** — без mixing с тех. ИД по приказу 344/пр (Минстрой XML).

## Поток

```typescript
// 1. plan tasks + video-fact events → shift draft
import { buildShiftDraft, shiftEvents, planTasks } from '@ceoclaw/id-doc-draft';
const draft = buildShiftDraft(shiftEvents, planTasks);

// 2. shift draft → КС-6а rows
import { buildKs6aRows } from '@ceoclaw/id-doc-draft';
const rows = buildKs6aRows(draft);

// 3. render as markdown
import { renderKs6aMarkdown, renderShiftDraftMarkdown } from '@ceoclaw/id-doc-draft';
console.log(renderShiftDraftMarkdown(draft));
console.log(renderKs6aMarkdown(rows));
```

## Export (.xlsx / .md)

Черновик КС-6а можно выгрузить как настоящий Excel-файл или как markdown — либо из кода, либо
через CLI.

### Из кода

```typescript
import { renderKs6aXlsx } from '@ceoclaw/id-doc-draft';

const buffer = await renderKs6aXlsx(rows, draft, {
  objectName: 'Обход Лабытнанги, ПК10–ПК20', // "Объект" — ShiftDraft этого не знает
  performer: 'Иванов И.И.'                    // "Исполнитель" — ShiftDraft этого не знает
});
// buffer — Buffer с содержимым .xlsx, пишите куда нужно (fs.writeFile и т.п.)
```

`draft` и `opts` необязательны — без них шапка листа заполняется плейсхолдером
`— заполнить —` вместо того, чтобы молча оставить поле пустым.

Реализовано через **exceljs** (не новая зависимость — уже стоит в корне монорепо и уже
используется для xlsx-экспорта в `lib/export/export-service.ts`; здесь просто заведена как
явная зависимость самого пакета). Собственный ZIP/SpreadsheetML-writer или CSV-фолбэк не
понадобились.

### Из CLI

```bash
cd packages/id-doc-draft
node bin/export.mjs <events.json> <tasks.json> --xlsx out.xlsx [--md out.md]

# без файлов, на встроенных фикстурах:
node bin/export.mjs --fixtures --xlsx out.xlsx --md out.md
```

Опции: `--xlsx <path>`, `--md <path>`, `--estimates <path>` (EstimateMap JSON),
`--object <name>`, `--performer <name>`, `--shift-id <id>`, `--fixtures`, `--help`.
Без `--xlsx`/`--md` CLI делает dry-run — печатает сводку (`shift=… events=… rows=…
human_gated=…`) и ничего не пишет на диск.

CLI сам компилирует пакет (`tsc --build`) при первом запуске, если нет `dist/` — потому что
`node` не умеет импортировать `.ts` напрямую. Если `dist/` уже собран (`npm run build`),
пересборки не будет.

### Форма листа

Шапка: **Объект** / **Период** / **Смена** / **Исполнитель** (значения из `ShiftDraft`, где
есть; иначе плейсхолдер `— заполнить —`, чтобы поле не терялось молча).

Таблица: № · Код · Наименование · Ед. · Объём · Источник объёма · Требует человека ·
Evidence (клипы) — те же 8 колонок, что и в markdown-рендере.

`volume === null` рендерится как **пустая** ячейка (не 0, не текст) — с жёлтой заливкой и
Excel-комментарием («Объём не заполнен — требуется ввод человеком»), чтобы ПТО не пропустил,
что клетку нужно заполнить. Внизу листа — тот же дисклеймер, что и в markdown
(«Черновик. Объём из видео не выводится… заполняется человеком»).

`renderKs6aXlsx` заново проверяет R1-инвариант (`assertKs6aInvariants`) перед записью — экспорт
не может обойти THE LAW, даже если вызывающий код собрал `Ks6aRow[]` вручную, минуя
`buildKs6aRows`.

## Тесты

```bash
cd packages/id-doc-draft
npx vitest run
```

48 тестов: 28 на модель/mapping/markdown-рендер + 13 на xlsx-рендер (round-trip через exceljs,
пустые/заполненные объёмы, R1-инвариант, плейсхолдеры шапки) + 7 на сам CLI (spawn
`bin/export.mjs` как отдельный процесс — файл создаётся на диске, exit-коды, ошибки JSON).

## Типы

`PlanTask` структурно совместим с `@ceoclaw/pm-mcp-core` Task — монорепо связывает через алиасы.
