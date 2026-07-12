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

## Тесты

```bash
cd packages/id-doc-draft
npx vitest run
```

## Типы

`PlanTask` структурно совместим с `@ceoclaw/pm-mcp-core` Task — монорепо связывает через алиасы.
