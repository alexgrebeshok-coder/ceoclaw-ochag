import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { buildShiftDraft } from '../shift-draft.js';
import { buildKs6aRows } from '../ks6a-draft.js';
import { renderKs6aXlsx } from '../render-xlsx.js';
import { shiftEvents, planTasks, sampleEstimates } from '../fixtures.js';

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}

/** Flatten every cell value in a worksheet into a single searchable string. */
function sheetText(sheet: ExcelJS.Worksheet): string {
  const parts: string[] = [];
  sheet.eachRow(row => {
    row.eachCell({ includeEmpty: false }, cell => {
      if (cell.value !== null && cell.value !== undefined) parts.push(String(cell.value));
    });
  });
  return parts.join(' | ');
}

describe('renderKs6aXlsx', () => {
  it('produces a real .xlsx (zip/PK) buffer, not a stub', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const buffer = await renderKs6aXlsx(rows, draft);

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(0);
    // XLSX is a zip container — magic bytes 'PK'
    expect(buffer.subarray(0, 2).toString('ascii')).toBe('PK');
  });

  it('round-trips through exceljs: opens without throwing and has one worksheet', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const buffer = await renderKs6aXlsx(rows, draft);

    const wb = await loadWorkbook(buffer);
    expect(wb.worksheets.length).toBe(1);
    expect(wb.worksheets[0].name).toBe('КС-6а');
  });

  it('header row contains all 8 required columns', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const buffer = await renderKs6aXlsx(rows, draft);
    const wb = await loadWorkbook(buffer);
    const text = sheetText(wb.worksheets[0]);

    for (const label of ['№', 'Код', 'Наименование', 'Ед.', 'Объём', 'Источник объёма', 'Требует человека', 'Evidence']) {
      expect(text).toContain(label);
    }
  });

  it('data row count matches rows.length', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const buffer = await renderKs6aXlsx(rows, draft);
    const wb = await loadWorkbook(buffer);
    const sheet = wb.worksheets[0];

    // Data rows are identified by an integer in column 1 (the № column) that isn't the title/header text.
    let dataRowCount = 0;
    sheet.eachRow(row => {
      const v = row.getCell(1).value;
      if (typeof v === 'number') dataRowCount++;
    });
    expect(dataRowCount).toBe(rows.length);
    expect(rows.length).toBeGreaterThan(0);
  });

  it('null volume renders as an empty cell (not 0, not a string placeholder), flagged with fill + note', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft); // no estimates supplied -> every volume is null
    const buffer = await renderKs6aXlsx(rows, draft);
    const wb = await loadWorkbook(buffer);
    const sheet = wb.worksheets[0];

    let checked = 0;
    sheet.eachRow(row => {
      const numCell = row.getCell(1).value;
      if (typeof numCell === 'number') {
        const volumeCell = row.getCell(5);
        expect(volumeCell.value === null || volumeCell.value === undefined).toBe(true);
        expect(volumeCell.fill).toBeDefined();
        expect(volumeCell.note).toBeTruthy();
        checked++;
      }
    });
    expect(checked).toBe(rows.length);
  });

  it('numeric volume (from estimate) renders as a real number, not text', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft, { estimates: sampleEstimates });
    const buffer = await renderKs6aXlsx(rows, draft);
    const wb = await loadWorkbook(buffer);
    const sheet = wb.worksheets[0];

    const pv03 = rows.find(r => r.position.code === 'E-PV-03');
    expect(pv03).toBeDefined();

    let found = false;
    sheet.eachRow(row => {
      if (row.getCell(2).value === 'E-PV-03') {
        expect(row.getCell(5).value).toBe(24.0);
        expect(typeof row.getCell(5).value).toBe('number');
        found = true;
      }
    });
    expect(found).toBe(true);
  });

  it('R1 invariant is not bypassed: a rigged volume_source=auto row throws instead of being written', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const badRows = [{ ...rows[0], volume_source: 'auto' as any }];

    await expect(renderKs6aXlsx(badRows, draft)).rejects.toThrow();
  });

  it('R1 invariant is not bypassed: numeric volume without volume_source throws', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const badRows = [{ ...rows[0], volume: 10, volume_source: undefined as any }];

    await expect(renderKs6aXlsx(badRows, draft)).rejects.toThrow();
  });

  it('header block carries период from ShiftDraft and placeholders for untracked fields (объект/исполнитель)', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const buffer = await renderKs6aXlsx(rows, draft);
    const wb = await loadWorkbook(buffer);
    const text = sheetText(wb.worksheets[0]);

    expect(text).toContain('2026-07-09'); // period date, real data
    expect(text).toContain('Исполнитель');
    expect(text).toContain('— заполнить —'); // placeholder for fields the model can't know
  });

  it('caller-supplied объект/исполнитель override the placeholder', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const buffer = await renderKs6aXlsx(rows, draft, { objectName: 'Обход Лабытнанги, ПК10-ПК20', performer: 'Иванов И.И.' });
    const wb = await loadWorkbook(buffer);
    const text = sheetText(wb.worksheets[0]);

    expect(text).toContain('Обход Лабытнанги, ПК10-ПК20');
    expect(text).toContain('Иванов И.И.');
    expect(text).not.toContain('— заполнить —');
  });

  it('contains the human-gate disclaimer', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const buffer = await renderKs6aXlsx(rows, draft);
    const wb = await loadWorkbook(buffer);
    const text = sheetText(wb.worksheets[0]);

    expect(text.toLowerCase()).toContain('человек');
  });

  it('works without a ShiftDraft (rows-only call) — falls back to placeholders throughout', async () => {
    const draft = buildShiftDraft(shiftEvents, planTasks);
    const rows = buildKs6aRows(draft);
    const buffer = await renderKs6aXlsx(rows); // no draft passed
    const wb = await loadWorkbook(buffer);
    const text = sheetText(wb.worksheets[0]);

    expect(text).toContain('— заполнить —');
    expect(buffer.subarray(0, 2).toString('ascii')).toBe('PK');
  });

  it('handles an empty rows array without throwing (still a valid workbook)', async () => {
    const buffer = await renderKs6aXlsx([]);
    const wb = await loadWorkbook(buffer);
    expect(wb.worksheets.length).toBe(1);
  });
});
