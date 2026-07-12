// Render КС-6а rows as a real Excel (.xlsx) workbook.
//
// Uses exceljs — already a dependency of this monorepo (root package.json, packages/engine)
// and already the library used for XLSX export elsewhere (lib/export/export-service.ts,
// exportToExcel). Loaded lazily so packages that only need the markdown renderer never pay
// for it.
//
// THE LAW still applies here: this module never invents a volume or a volume_source. It
// re-asserts the R1 invariant (assertKs6aInvariants) defensively before writing a single cell —
// a caller that hand-builds Ks6aRow[] and skips buildKs6aRows() cannot sneak an 'auto' source
// past the exporter.
import type ExcelJSType from 'exceljs';
import type { Ks6aRow, ShiftDraft } from './types.js';
import { assertKs6aInvariants } from './ks6a-draft.js';

export interface Ks6aXlsxOptions {
  /** "Объект" header field. Not tracked by ShiftDraft — human/caller supplies it, else a fill-in placeholder. */
  objectName?: string;
  /** "Исполнитель" header field. Not tracked by video-fact — human/caller supplies it, else a fill-in placeholder. */
  performer?: string;
  /** Worksheet (tab) name. Defaults to 'КС-6а'. */
  sheetName?: string;
}

const HEADER_LABELS = [
  '№',
  'Код',
  'Наименование',
  'Ед.',
  'Объём',
  'Источник объёма',
  'Требует человека',
  'Evidence (клипы)'
];
const COLUMN_WIDTHS = [5, 14, 42, 10, 12, 20, 16, 32];
const DISCLAIMER_DEFAULT =
  'Черновик. Объём из видео не выводится — камера=свидетельство, не замер. Заполняется и подтверждается человеком (ПТО/геодезия).';
const PLACEHOLDER = '— заполнить —';
const EMPTY_VOLUME_NOTE = 'Объём не заполнен — требуется ввод человеком (замер/геодезия). Пустая ячейка — не ноль.';
const HEADER_FILL = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFE8E8E8' } };
const EMPTY_VOLUME_FILL = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFF3CD' } };

/**
 * Render КС-6а rows as an .xlsx workbook buffer.
 *
 * `draft` is optional and only feeds the sheet header (объект/период/смена) — the row data
 * comes exclusively from `rows`. Header fields the model doesn't know (объект, исполнитель)
 * render as an explicit "— заполнить —" placeholder rather than being silently left blank,
 * so ПТО notices they still need to type something in.
 */
export async function renderKs6aXlsx(
  rows: Ks6aRow[],
  draft?: ShiftDraft,
  opts?: Ks6aXlsxOptions
): Promise<Buffer> {
  assertKs6aInvariants(rows);

  // exceljs is CJS; under plain Node ESM `import()` yields only a `.default` (no named-export
  // synthesis), while bundlers/vitest also merge named props onto the namespace object itself.
  // Unwrap defensively so this works identically from a built dist/ (plain `node`) and from
  // vitest/webpack/turbopack.
  const exceljsModule = (await import('exceljs')) as unknown as { default?: typeof ExcelJSType } & typeof ExcelJSType;
  const ExcelJS: typeof ExcelJSType = exceljsModule.default ?? exceljsModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '@ceoclaw/id-doc-draft';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(opts?.sheetName ?? 'КС-6а');
  sheet.columns = COLUMN_WIDTHS.map(width => ({ width }));

  let r = 1;

  // Title
  sheet.mergeCells(r, 1, r, HEADER_LABELS.length);
  const titleCell = sheet.getCell(r, 1);
  titleCell.value = 'КС-6а — журнал учёта выполненных работ (ЧЕРНОВИК)';
  titleCell.font = { bold: true, size: 14 };
  r += 2;

  const objectValue = opts?.objectName?.trim() || draft?.plan_task?.projectId || PLACEHOLDER;
  const performerValue = opts?.performer?.trim() || PLACEHOLDER;
  const periodValue = draft ? `${draft.period.date}  (${draft.period.start} – ${draft.period.end})` : PLACEHOLDER;
  const shiftValue = draft?.shift_id ?? PLACEHOLDER;

  const headerFields: Array<[string, string]> = [
    ['Объект', objectValue],
    ['Период', periodValue],
    ['Смена', shiftValue],
    ['Исполнитель', performerValue]
  ];

  for (const [label, value] of headerFields) {
    const labelCell = sheet.getCell(r, 1);
    labelCell.value = `${label}:`;
    labelCell.font = { bold: true };

    sheet.mergeCells(r, 2, r, HEADER_LABELS.length);
    const valueCell = sheet.getCell(r, 2);
    valueCell.value = value;
    if (value === PLACEHOLDER) {
      valueCell.font = { italic: true, color: { argb: 'FF999999' } };
    }
    r += 1;
  }

  r += 1; // spacer row

  const headerRowIndex = r;
  const headerRow = sheet.getRow(headerRowIndex);
  headerRow.values = HEADER_LABELS;
  headerRow.font = { bold: true };
  headerRow.eachCell(cell => {
    cell.fill = HEADER_FILL;
    cell.border = { bottom: { style: 'thin' } };
  });
  r += 1;

  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const excelRow = sheet.getRow(r);

    excelRow.getCell(1).value = idx + 1;
    excelRow.getCell(2).value = row.position.code;
    excelRow.getCell(3).value = row.position.name;
    excelRow.getCell(4).value = row.position.unit;

    const volumeCell = excelRow.getCell(5);
    if (row.volume === null || row.volume === undefined) {
      // Never write 0 or '—' for an unfilled volume: an empty cell is the honest state.
      // Flagged visually (fill) and with a real Excel comment so it isn't missed in a
      // printed/flattened view.
      volumeCell.value = null;
      volumeCell.fill = EMPTY_VOLUME_FILL;
      volumeCell.note = row.note ?? EMPTY_VOLUME_NOTE;
    } else {
      volumeCell.value = row.volume;
      volumeCell.numFmt = '0.###';
      if (row.note) {
        volumeCell.note = row.note;
      }
    }

    excelRow.getCell(6).value = row.volume_source;
    excelRow.getCell(7).value = row.requires_human ? 'да' : 'нет';
    excelRow.getCell(8).value = row.evidence.length > 0 ? row.evidence.join(', ') : '—';
    r += 1;
  }

  r += 1; // spacer row
  sheet.mergeCells(r, 1, r, HEADER_LABELS.length);
  const disclaimerCell = sheet.getCell(r, 1);
  disclaimerCell.value = draft?.disclaimer ?? DISCLAIMER_DEFAULT;
  disclaimerCell.font = { italic: true };
  disclaimerCell.alignment = { wrapText: true };

  // Freeze panes below the header row so ПТО can scroll a long shift without losing columns.
  sheet.views = [{ state: 'frozen', ySplit: headerRowIndex }];

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
