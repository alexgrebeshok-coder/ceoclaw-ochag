/** Speech/heuristic vocabulary: spoken Russian → canonical activity + machine tokens. */

export interface VocabMatch {
  activity: string;
  machineType: string;
  label: string;
}

/** Ordered patterns: first match wins for primary work type. */
const WORK_PATTERNS: Array<{ pattern: RegExp; match: VocabMatch }> = [
  {
    pattern: /планировк[а-яё]*/i,
    match: { activity: 'планировка_грунта', machineType: 'автогрейдер', label: 'планировка грунта' },
  },
  {
    pattern: /срезк[а-яё]*\s+неровност/i,
    match: { activity: 'планировка_грунта', machineType: 'автогрейдер', label: 'срезка неровностей' },
  },
  {
    pattern: /разравниван[а-яё]*\s+щебн/i,
    match: { activity: 'разравнивание_щебня', machineType: 'автогрейдер', label: 'разравнивание щебня' },
  },
  {
    pattern: /щебн[а-яё]*(?:\s|$)/i,
    match: { activity: 'разравнивание_щебня', machineType: 'автогрейдер', label: 'работы со щебнем' },
  },
  {
    pattern: /уплотнен[а-яё]*\s+(?:грунт|земл)/i,
    match: { activity: 'уплотнение_грунта', machineType: 'каток', label: 'уплотнение грунта' },
  },
  {
    pattern: /уплотнен[а-яё]*\s+(?:покрыт|асфальт)/i,
    match: { activity: 'уплотнение_покрытия', machineType: 'каток', label: 'уплотнение покрытия' },
  },
  {
    pattern: /уплотнял[а-яё]*/i,
    match: { activity: 'уплотнение_грунта', machineType: 'каток', label: 'уплотнение' },
  },
  {
    pattern: /укладк[а-яё]*\s+асфальт/i,
    match: { activity: 'укладка_асфальта', machineType: 'асфальтоукладчик', label: 'укладка асфальта' },
  },
  {
    pattern: /асфальт/i,
    match: { activity: 'укладка_асфальта', machineType: 'асфальтоукладчик', label: 'асфальтные работы' },
  },
  {
    pattern: /разгрузк[а-яё]*|подвоз[а-яё]*|достав[а-яё]*/i,
    match: { activity: 'разгрузка_материала', machineType: 'самосвал', label: 'доставка/разгрузка материала' },
  },
];

const MACHINE_PATTERNS: Array<{ pattern: RegExp; machineType: string }> = [
  { pattern: /грейдер[а-яё]*/i, machineType: 'автогрейдер' },
  { pattern: /катк[а-яё]*/i, machineType: 'каток' },
  { pattern: /самосвал[а-яё]*/i, machineType: 'самосвал' },
  { pattern: /асфальтоукладчик[а-яё]*|укладчик[а-яё]*/i, machineType: 'асфальтоукладчик' },
];

const REMARK_PATTERNS: RegExp[] = [
  /не\s+подвез[а-яё]*/i,
  /не\s+достав[а-яё]*/i,
  /задерж[а-яё]*/i,
  /простой/i,
  /замечан[а-яё]*/i,
  /брак/i,
  /не\s+готов[а-яё]*/i,
];

const NUMBER_WORDS: Record<string, number> = {
  ноль: 0,
  один: 1,
  одна: 1,
  одно: 1,
  два: 2,
  две: 2,
  три: 3,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  десять: 10,
  одиннадцать: 11,
  двенадцать: 12,
  тринадцать: 13,
  четырнадцать: 14,
  пятнадцать: 15,
  шестнадцать: 16,
  семнадцать: 17,
  восемнадцать: 18,
  девятнадцать: 19,
  двадцать: 20,
  тридцать: 30,
  сорок: 40,
  пятьдесят: 50,
  шестьдесят: 60,
  семьдесят: 70,
  восемьдесят: 80,
  девяносто: 90,
  сто: 100,
};

export function normalizeText(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function matchWorkType(text: string): VocabMatch | null {
  for (const { pattern, match } of WORK_PATTERNS) {
    if (pattern.test(text)) return match;
  }
  return null;
}

export function extractMachines(text: string): Array<{ machineType: string; count: number | null; detail: string | null }> {
  const found: Array<{ machineType: string; count: number | null; detail: string | null }> = [];
  const numberPattern = `(?:${Object.keys(NUMBER_WORDS).join('|')}|\\d+)`;

  for (const { pattern, machineType } of MACHINE_PATTERNS) {
    if (!pattern.test(text)) continue;

    const beforeMatch = text.match(
      new RegExp(`${numberPattern}\\s*(?:шт\\.?\\s*)?${pattern.source}`, 'i')
    );
    const afterMatch = text.match(
      new RegExp(`${pattern.source}\\s*(${numberPattern})`, 'i')
    );
    const genitiveMatch = text.match(
      new RegExp(`${pattern.source}\\s+(${numberPattern})`, 'i')
    );
    const passesMatch =
      machineType === 'каток'
        ? text.match(new RegExp(`катк[а-яё]*\\s+(${numberPattern})\\s+проход`, 'i'))
        : null;

    let count: number | null = null;
    let detail: string | null = null;

    if (beforeMatch?.[1]) {
      count = parseNumberToken(beforeMatch[1]);
    } else if (afterMatch?.[1]) {
      count = parseNumberToken(afterMatch[1]);
    } else if (genitiveMatch?.[1]) {
      count = parseNumberToken(genitiveMatch[1]);
    }

    if (passesMatch?.[1]) {
      count = parseNumberToken(passesMatch[1]);
      detail = `${count ?? '?'} прохода`;
    }

    if (!found.some((f) => f.machineType === machineType)) {
      found.push({ machineType, count, detail });
    }
  }

  return found;
}

export function extractStation(text: string): string | null {
  const digitPk = text.match(/(?:пикет[а-яё]*|пк|участок[а-яё]*)\s*(\d+)\s*(?:\+|плюс)\s*(\d+)/i);
  if (digitPk) {
    return `ПК ${digitPk[1]}+${digitPk[2]}`;
  }

  const wordPk = text.match(
    /(?:пикет[а-яё]*|пк|участок[а-яё]*)\s+((?:[а-яё]+|\d+)(?:\s+плюс\s+(?:[а-яё]+|\d+))+)/i
  );
  if (wordPk) {
    const parts = wordPk[1]!
      .toLowerCase()
      .split(/\s+плюс\s+/)
      .map((p) => parseNumberToken(p.trim()))
      .filter((n): n is number => n !== null);
    if (parts.length >= 2) {
      return `ПК ${parts[0]}+${parts[1]}`;
    }
  }

  const simplePk = text.match(/пк\s*(\d+\+\d+)/i);
  if (simplePk) return `ПК ${simplePk[1]}`;

  return null;
}

export function extractVolume(text: string): { value: number | null; unit: string | null; raw: string | null } {
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*(м[²2³3]|куб\.?|тонн?|т\b|тыс\.?\s*м[²2])/i);
  if (!match) return { value: null, unit: null, raw: null };

  const value = Number.parseFloat(match[1]!.replace(',', '.'));
  const unit = normalizeUnit(match[2]!);
  return { value: Number.isFinite(value) ? value : null, unit, raw: match[0]! };
}

export function extractRemarks(text: string): string[] {
  const remarks: string[] = [];
  for (const pattern of REMARK_PATTERNS) {
    const m = text.match(pattern);
    if (m) remarks.push(m[0]!.trim());
  }
  if (/щебень\s+не\s+подвез/i.test(text)) {
    remarks.push('щебень не подвезли');
  }
  return [...new Set(remarks)];
}

export function extractWhen(text: string, fallbackDate?: string): string | null {
  if (/\bсегодня\b/i.test(text)) return fallbackDate ?? new Date().toISOString().slice(0, 10);
  if (/\bвчера\b/i.test(text)) {
    const d = fallbackDate ? new Date(fallbackDate) : new Date();
    d.setDate(d.getDate() - 1);
    return d.toISOString().slice(0, 10);
  }
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1]!;
  return fallbackDate ?? null;
}

function parseNumberToken(token: string): number | null {
  const t = token.trim().toLowerCase();
  if (/^\d+$/.test(t)) return Number.parseInt(t, 10);
  if (NUMBER_WORDS[t] !== undefined) return NUMBER_WORDS[t]!;
  return null;
}

function normalizeUnit(raw: string): string {
  const u = raw.toLowerCase().replace(/\s+/g, '');
  if (u.includes('м2') || u.includes('м²')) return 'м²';
  if (u.includes('м3') || u.includes('м³') || u.includes('куб')) return 'м³';
  if (u.startsWith('т')) return 'т';
  return raw;
}
