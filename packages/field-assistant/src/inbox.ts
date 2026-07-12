import type { FieldReport } from './types.js';

export interface InboxBlockOptions {
  title?: string;
  timestamp?: string;
}

/** Markdown block compatible with samemind memory_write_inbox format. */
export function formatInboxBlock(report: FieldReport, options: InboxBlockOptions = {}): string {
  const timestamp = options.timestamp ?? new Date().toISOString();
  const heading =
    options.title ??
    `полевой факт: ${report.workType.activityLabel ?? report.workType.activity ?? 'черновик'}`;

  // ponytail: samemind memory_write_inbox envelope (~/gbrain/inbox/index.md):
  // '## <ISO> · <agent>' + target: + visibility:, затем тело. Было неконформно.
  const lines = [
    `## ${timestamp} · field-assistant`,
    `target: new`,
    `visibility: internal`,
    '',
    `**${heading}** — черновик field-voice, human-gate обязателен, не замена ОЖР/журнала.`,
    '',
    formatReportBody(report),
    '',
  ];
  return lines.join('\n');
}

export function formatReportBody(report: FieldReport): string {
  const equipment =
    report.equipment.length > 0
      ? report.equipment
          .map((e) => {
            const count = e.count !== null ? ` ×${e.count}` : '';
            const detail = e.detail ? ` (${e.detail})` : '';
            return `- ${e.machineType}${count}${detail}`;
          })
          .join('\n')
      : '- _не распознано_';

  const candidates =
    report.workType.candidateCodes.length > 0
      ? report.workType.candidateCodes.join(', ')
      : '_нет маппинга — требуется ПТО_';

  const volume =
    report.volume.status === 'parsed'
      ? `${report.volume.value} ${report.volume.unit} (черновик, не для оплаты)`
      : '_не указан_';

  return [
    `**Когда:** ${report.when ?? '_не указано_'}`,
    `**Участок:** ${report.station ?? '_не распознан_'}`,
    `**Вид работ:** ${report.workType.activityLabel ?? report.workType.activity ?? '_unknown_'}`,
    `**Статус маппинга:** ${report.workType.status}`,
    `**Кандидаты сметы:** ${candidates}`,
    `**Техника:**`,
    equipment,
    `**Объём:** ${volume}`,
    `**Замечания:** ${report.remarks.length > 0 ? report.remarks.join('; ') : '_нет_'}`,
    `**Уверенность:** ${report.confidence}`,
    '',
    '<details><summary>Исходный текст</summary>',
    '',
    report.rawText,
    '',
    '</details>',
  ].join('\n');
}

/** Append inbox block to a samemind inbox file (memory_write_inbox-compatible envelope). */
export function appendInboxFile(existingContent: string | null, block: string, agent = 'field-assistant'): string {
  const header =
    existingContent ??
    `---\nokf_version: "0.1"\n---\n\n# Inbox — ${agent}\n\nAppend-only notes written via field-assistant (--inbox).\n\n`;
  return `${header.replace(/\n*$/, '\n\n')}${block}\n`;
}
