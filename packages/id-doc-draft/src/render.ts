// Render drafts and КС-6а rows as human-readable markdown.
import type { ShiftDraft, Ks6aRow } from './types.js';

/**
 * Render КС-6а rows as a GitHub-flavored markdown table.
 */
export function renderKs6aMarkdown(rows: Ks6aRow[]): string {
  const lines: string[] = [];

  lines.push('| № | Код | Наименование | Ед. | Объём | Источник объёма | Требует человека | Evidence |');
  lines.push('|---|-----|-------------|-----|-------|-----------------|------------------|----------|');

  rows.forEach((row, idx) => {
    const num = idx + 1;
    const vol = row.volume === null ? '—' : String(row.volume);
    const source = row.volume_source;
    const req = row.requires_human ? 'да' : 'нет';
    const evidence = row.evidence.length > 0 ? row.evidence.join(', ') : '—';
    lines.push(`| ${num} | ${row.position.code} | ${row.position.name} | ${row.position.unit} | ${vol} | ${source} | ${req} | ${evidence} |`);
  });

  lines.push('');
  lines.push('_Черновик. Объёмы из видео не выводятся — заполняются человеком._');

  return lines.join('\n');
}

/**
 * Render a shift draft as a short human-readable summary.
 */
export function renderShiftDraftMarkdown(draft: ShiftDraft): string {
  const lines: string[] = [];

  lines.push(`# Смена ${draft.shift_id}`);
  lines.push('');
  lines.push(`**Период:** ${draft.period.date} (${draft.period.start} – ${draft.period.end})`);
  lines.push('');

  if (draft.plan_task) {
    lines.push(`**Задача:** ${draft.plan_task.title} (${draft.plan_task.id})`);
    lines.push('');
  }

  lines.push('## Оборудование');
  for (const eq of draft.equipment) {
    lines.push(`- **${eq.machine_type}**: ${eq.total_duration_h}ч, работы: ${eq.activities.join(', ')}, клипы: ${eq.clip_ids.join(', ')}`);
  }
  lines.push('');

  lines.push('## Работы');
  for (const act of draft.activities) {
    const candCodes = act.candidates.map(c => c.code).join(', ') || 'нет';
    lines.push(`- **${act.activity}** (${act.machine_type}): ${act.duration_h}ч, кандидаты: ${candCodes}, клипы: ${act.clip_ids.join(', ')}`);
  }
  lines.push('');

  lines.push('**Отказ от ответственности:** ' + draft.disclaimer);

  return lines.join('\n');
}
