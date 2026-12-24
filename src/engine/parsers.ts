import * as XLSX from 'xlsx';
import type {
  AutoMappingResult,
  ColumnMapping,
  CvDataset,
  CvSeries,
  CyclingDataset,
  EisDataset,
  ElectrodeMode,
  GcdCycleData,
  GcdDataset,
  ImportUnitConfig,
  InstrumentGuess,
  PlotType,
  Point2D,
  RateDataset,
  RateStage,
  RawTableData,
  SymmetricDataset,
} from '../types/electrochem';
import {
  DEFAULT_IMPORT_UNITS,
  detectCapacityUnit,
  detectCurrentUnit,
  detectImpedanceUnit,
  detectMassMgFromPreamble,
  detectScanRateMvSFromPreamble,
  detectTimeUnit,
  detectVoltageUnit,
  isAbsoluteCapacityUnit,
  parseTimeToHours,
  toStandardCapacityMahG,
  toStandardCurrent,
  toStandardImpedanceOhm,
  toStandardVoltageV,
} from './units';

/** 解码文本字节流：优先检测 UTF-16LE/BE BOM，其次严格尝试 UTF-8，失败则自动回退 GB18030 */
export function decodeFileBuffer(buffer: ArrayBuffer): { text: string; encoding: string } {
  const bytes = new Uint8Array(buffer);
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return { text: new TextDecoder('utf-16le').decode(buffer), encoding: 'UTF-16LE' };
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return { text: new TextDecoder('utf-16be').decode(buffer), encoding: 'UTF-16BE' };
    }
  }
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    return { text: decoder.decode(buffer), encoding: 'UTF-8' };
  } catch {
    const decoder = new TextDecoder('gb18030');
    return { text: decoder.decode(buffer), encoding: 'GB18030/GBK' };
  }
}

/** 轻量 CSV/TSV 单行解析（支持双引号转义） */
function splitDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter === ' ') {
    return line.trim().split(/\s+/).filter(Boolean);
  }
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && (inQuotes || cur.length === 0)) {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 40).filter((l) => l.trim().length > 0);
  const candidates = ['\t', ',', ';'];
  let bestDelim = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sample.map((l) => splitDelimitedLine(l, delim).length);
    const maxCols = Math.max(0, ...counts);
    if (maxCols < 2) continue;
    const freq = counts.filter((c) => c === maxCols).length;
    const score = freq * maxCols;
    if (score > bestScore) {
      bestScore = score;
      bestDelim = delim;
    }
  }

  if (bestScore <= 0) return ' ';
  return bestDelim;
}

function parseCellValue(raw: string): string | number {
  const cleaned = raw.replace(/^"|"$/g, '').trim();
  if (cleaned === '') return '';
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : cleaned;
}

function detectInstrument(rawText: string, headers: string[]): InstrumentGuess {
  const joined = `${rawText.slice(0, 800)} ${headers.join(' ')}`.toLowerCase();
  if (joined.includes('neware') || joined.includes('新威') || joined.includes('工步号')) {
    return 'neware';
  }
  if (joined.includes('land') || joined.includes('蓝电') || joined.includes('ct2001')) {
    return 'land';
  }
  if (
    joined.includes('chi') ||
    joined.includes('freq/hz') ||
    joined.includes("z'/ohm") ||
    joined.includes('辰华')
  ) {
    return 'chi';
  }
  if (joined.includes('biologic') || joined.includes('ewe/v') || joined.includes('re(z)')) {
    return 'biologic';
  }
  return 'generic';
}

const HEADER_KEYWORDS = [
  'cycle',
  '循环',
  '圈',
  'voltage',
  '电压',
  'potential',
  'ewe',
  'capacity',
  '容量',
  'cap',
  'ce',
  'efficiency',
  '效率',
  'current',
  '电流',
  'step',
  '工步',
  'freq',
  "z'",
  'z"',
  're(z)',
  'im(z)',
  'impedance',
  '阻抗',
  'rate',
  '倍率',
];

function scoreHeaderRow(cells: string[]): number {
  if (cells.length < 2) return -1;
  let numericCount = 0;
  let keywordHits = 0;
  for (const c of cells) {
    const low = c.toLowerCase();
    if (!c) continue;
    if (Number.isFinite(Number(c))) numericCount++;
    if (HEADER_KEYWORDS.some((kw) => low.includes(kw))) keywordHits++;
  }
  // 真实表头行通常包含多个关键词且纯数字单元格较少
  if (numericCount >= cells.length - 1 && keywordHits === 0) return -1;
  return keywordHits * 4 + (cells.length - numericCount);
}

function isLikelyUnitSubRow(cells: string[]): boolean {
  const nonEmpty = cells.map((c) => c.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return false;
  const hasNumber = nonEmpty.some((c) => Number.isFinite(Number(c)));
  if (hasNumber) return false;
  return nonEmpty.some((c) =>
    /^(?:\(|\[)?(?:v|mv|a|ma|ua|μa|mah|ah|uah|mah\/g|ah\/g|a\/g|ma\/g|ma\/cm2|hz|khz|ohm|kohm|mohm|Ω|ω|%|s|min|h)(?:\)|\])?$/i.test(
      c.replace(/\s+/g, '')
    ) || /[()[\]Ωω%]|mah|mv|ma|ohm|hz/i.test(c)
  );
}

/**
 * 解析纯文本 CSV/TSV/TXT：
 * 自动探测分隔符 + 自动跳过仪器前导元信息行 + 保留独立单位子行与前导文本
 */
export function parseCsvText(
  text: string,
  fileName = 'data.csv',
  encoding = 'UTF-8',
  forcedHeaderPos?: number
): RawTableData {
  // 剥离 UTF-8 / UTF-16 BOM
  const cleanedText = text.replace(/^\uFEFF/, '');
  const lines = cleanedText.split(/\r?\n/);
  const nonEmptyEntries = lines
    .map((line, index) => ({ line, index }))
    .filter((e) => e.line.trim().length > 0);

  if (nonEmptyEntries.length === 0) {
    return {
      fileName,
      headers: [],
      rows: [],
      detectedEncoding: encoding,
      skippedHeaderLines: 0,
      instrumentGuess: 'generic',
    };
  }

  const delimiter = detectDelimiter(nonEmptyEntries.map((e) => e.line));

  let bestEntryPos = 0;
  if (
    typeof forcedHeaderPos === 'number' &&
    forcedHeaderPos >= 0 &&
    forcedHeaderPos < nonEmptyEntries.length
  ) {
    bestEntryPos = forcedHeaderPos;
  } else {
    // 在前 60 行内寻找得分最高的真正表头行
    const scanLimit = Math.min(60, nonEmptyEntries.length);
    let bestScore = -999;
    for (let i = 0; i < scanLimit; i++) {
      const cells = splitDelimitedLine(nonEmptyEntries[i].line, delimiter);
      const sc = scoreHeaderRow(cells);
      if (sc > bestScore) {
        bestScore = sc;
        bestEntryPos = i;
      }
    }
  }

  const headerEntry = nonEmptyEntries[bestEntryPos];
  const headers = splitDelimitedLine(headerEntry.line, delimiter).map(
    (h, idx) => h || `Col_${idx + 1}`
  );
  const rows: (string | number)[][] = [];
  let columnUnits: string[] | undefined;

  let dataStart = bestEntryPos + 1;
  if (dataStart < nonEmptyEntries.length) {
    const nextCells = splitDelimitedLine(nonEmptyEntries[dataStart].line, delimiter);
    if (isLikelyUnitSubRow(nextCells)) {
      columnUnits = nextCells;
      dataStart += 1;
    }
  }

  for (let i = dataStart; i < nonEmptyEntries.length; i++) {
    const rawCells = splitDelimitedLine(nonEmptyEntries[i].line, delimiter);
    if (rawCells.length < Math.min(2, headers.length)) continue;
    rows.push(rawCells.map(parseCellValue));
  }

  const preambleText = nonEmptyEntries
    .slice(0, bestEntryPos)
    .map((e) => e.line)
    .join('\n');

  const allRawLines = nonEmptyEntries
    .slice(0, 30)
    .map((e) => splitDelimitedLine(e.line, delimiter));

  const instrumentGuess = detectInstrument(`${preambleText}\n${headers.join(' ')}`, headers);

  return {
    fileName,
    headers,
    rows,
    detectedEncoding: encoding,
    skippedHeaderLines: headerEntry.index,
    instrumentGuess,
    columnUnits,
    preambleText,
    headerRowIndex: bestEntryPos,
    allRawLines,
  };
}

/** 从 XLSX/XLS 工作簿读取指定或最像主数据表的 Sheet */
function parseWorkbookSheet(
  workbook: XLSX.WorkBook,
  fileName: string,
  targetSheet?: string,
  forcedHeaderPos?: number
): RawTableData {
  const sheetNames = workbook.SheetNames;
  let chosen = targetSheet && sheetNames.includes(targetSheet) ? targetSheet : sheetNames[0];

  if (!targetSheet && sheetNames.length > 1) {
    // 优先选择行数最多的工作表（通常是循环或详细数据表）
    let maxRows = -1;
    for (const name of sheetNames) {
      const ws = workbook.Sheets[name];
      const ref = ws['!ref'];
      if (!ref) continue;
      const range = XLSX.utils.decode_range(ref);
      const rowCount = range.e.r - range.s.r + 1;
      if (rowCount > maxRows) {
        maxRows = rowCount;
        chosen = name;
      }
    }
  }

  const ws = workbook.Sheets[chosen];
  const aoa = XLSX.utils.sheet_to_json<(string | number | null)[]>(ws, {
    header: 1,
    defval: '',
  });

  if (aoa.length === 0) {
    return {
      fileName,
      headers: [],
      rows: [],
      detectedEncoding: 'XLSX',
      skippedHeaderLines: 0,
      instrumentGuess: 'generic',
      sheetNames,
      activeSheet: chosen,
    };
  }

  let bestRowIdx = 0;
  if (
    typeof forcedHeaderPos === 'number' &&
    forcedHeaderPos >= 0 &&
    forcedHeaderPos < aoa.length
  ) {
    bestRowIdx = forcedHeaderPos;
  } else {
    let bestScore = -999;
    for (let i = 0; i < Math.min(30, aoa.length); i++) {
      const cells = aoa[i].map((c) => String(c ?? '').trim());
      const sc = scoreHeaderRow(cells);
      if (sc > bestScore) {
        bestScore = sc;
        bestRowIdx = i;
      }
    }
  }

  const headers = aoa[bestRowIdx].map((h, idx) => String(h ?? '').trim() || `Col_${idx + 1}`);
  let columnUnits: string[] | undefined;
  let dataStart = bestRowIdx + 1;
  if (dataStart < aoa.length) {
    const nextCells = aoa[dataStart].map((c) => String(c ?? '').trim());
    if (isLikelyUnitSubRow(nextCells)) {
      columnUnits = nextCells;
      dataStart += 1;
    }
  }

  const rows: (string | number)[][] = [];
  for (let i = dataStart; i < aoa.length; i++) {
    const r = aoa[i];
    if (!r || r.every((c) => c === '' || c === null || c === undefined)) continue;
    rows.push(
      r.map((c) => {
        if (typeof c === 'number') return c;
        return parseCellValue(String(c ?? ''));
      })
    );
  }

  const preambleText = aoa
    .slice(0, bestRowIdx)
    .map((r) => r.join(' '))
    .join('\n');

  const allRawLines = aoa.slice(0, 30).map((r) => r.map((c) => String(c ?? '').trim()));

  return {
    fileName,
    headers,
    rows,
    detectedEncoding: 'XLSX Binary',
    skippedHeaderLines: bestRowIdx,
    instrumentGuess: detectInstrument(`${preambleText}\n${headers.join(' ')}`, headers),
    sheetNames,
    activeSheet: chosen,
    columnUnits,
    preambleText,
    headerRowIndex: bestRowIdx,
    allRawLines,
  };
}

/** 供 Web Worker 与主线程复用的纯 ArrayBuffer 解析函数 */
export function parseBufferToTable(
  buffer: ArrayBuffer,
  fileName: string,
  targetSheet?: string,
  forcedHeaderPos?: number
): RawTableData {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const workbook = XLSX.read(buffer, { type: 'array' });
    return parseWorkbookSheet(workbook, fileName, targetSheet, forcedHeaderPos);
  }
  const { text, encoding } = decodeFileBuffer(buffer);
  return parseCsvText(text, fileName, encoding, forcedHeaderPos);
}

/** 统一文件上传解析入口：支持 .csv / .tsv / .txt / .xlsx / .xls */
export async function parseUploadedFile(
  file: File,
  targetSheet?: string,
  forcedHeaderPos?: number
): Promise<RawTableData> {
  const buffer = await file.arrayBuffer();
  const parsed = parseBufferToTable(buffer, file.name, targetSheet, forcedHeaderPos);
  parsed.rawFile = file;
  return parsed;
}

let importSeq = 0;
function nextImportId(): string {
  return `imp-${Date.now()}-${++importSeq}`;
}

function findColumnIndex(
  headers: string[],
  patterns: RegExp[],
  options?: { excludeIndices?: Set<number>; excludePattern?: RegExp }
): number | null {
  for (const pat of patterns) {
    const idx = headers.findIndex((h, i) => {
      if (options?.excludeIndices?.has(i)) return false;
      const trimmed = h.trim();
      if (options?.excludePattern && options.excludePattern.test(trimmed)) return false;
      return pat.test(trimmed);
    });
    if (idx !== -1) return idx;
  }
  return null;
}

/** 中英文正则词典自动识别列映射（防同列撞车与 Discharge 误匹配 Charge，并同步嗅探物理单位） */
export function autoDetectMapping(
  headers: string[],
  sampleRows: (string | number)[][],
  plotType: PlotType,
  meta?: { columnUnits?: string[]; preambleText?: string }
): AutoMappingResult {
  const dischargeCap = findColumnIndex(headers, [
    /(?:dis|dchg|discharge).*spec|放电比容量/i,
    /\b(?:dis|dchg|discharge)\s*(?:cap|capacity)|放电容量/i,
    /dis.*cap|dchg.*cap/i,
  ]);
  const disExclude = dischargeCap !== null ? new Set([dischargeCap]) : undefined;
  const chargeCap = findColumnIndex(
    headers,
    [
      /(?:^|[\s_-])(?:chg|charge).*spec|充电比容量/i,
      /(?:^|[\s_-])(?:chg|charge)\s*(?:cap|capacity)|充电容量/i,
    ],
    { excludeIndices: disExclude, excludePattern: /dis|dchg|discharge|放/i }
  );

  const zIm = findColumnIndex(headers, [
    /^z''|^-z''|^z"|^-z"|^im\(z\)|-im\(z\)|z_?im|虚部/i,
    /z"|z''|im\(z\)|zimag/i,
  ]);
  const zImExclude = zIm !== null ? new Set([zIm]) : undefined;
  const zRe = findColumnIndex(
    headers,
    [/^z'(?!')|^re\(z\)|z_?re|实部/i, /z'(?!')|re\(z\)|zreal/i],
    { excludeIndices: zImExclude, excludePattern: /z''|z"|im\(z\)|zimag|虚部/i }
  );

  const capExclude = new Set<number>();
  if (dischargeCap !== null) capExclude.add(dischargeCap);
  if (chargeCap !== null) capExclude.add(chargeCap);

  const mapping: ColumnMapping = {
    cycle: findColumnIndex(headers, [/^(cycle|cyc|循环|圈号?|cycle\s*index|cycle\s*no)/i, /循环|圈/i]),
    voltage: findColumnIndex(headers, [/^(voltage|volt|ewe|potential|电压)/i, /voltage|电压|potential|\bV\b/i]),
    current: findColumnIndex(headers, [/^(current|curr|电流|\bi\/)/i, /current|电流/i]),
    time: findColumnIndex(headers, [/^(time|test\s*time|elapsed|总时间|时间|时长)/i, /time|时间|时长|\bt\s*\(/i]),
    chargeCap,
    dischargeCap,
    capacity: findColumnIndex(
      headers,
      [/specific\s*cap|spec.*cap|比容量/i, /^(capacity|cap|容量)/i],
      { excludeIndices: capExclude }
    ),
    ce: findColumnIndex(headers, [/coulombic|库伦|库仑|\bce\b/i, /\beff/i], {
      excludePattern: /energy|能量/i,
    }),
    step: findColumnIndex(headers, [/step\s*type|branch|工步类型|状态|mode|step\s*name/i, /step|工步/i]),
    zRe,
    zIm,
    rateLabel: findColumnIndex(headers, [/^(rate|c-?rate|倍率)/i, /\brate\b|倍率|c-?rate/i], {
      excludePattern: /scan|sweep|扫速/i,
    }),
    scanRate: findColumnIndex(headers, [/scan\s*rate|扫速|sweep/i]),
    freq: findColumnIndex(headers, [/^freq|频率|\bhz\b/i, /freq/i]),
  };

  // 检测 EIS 虚部是否为负数（若是，提示一键取反为 -Z''）
  let invertZimSuggested = false;
  if (mapping.zIm !== null && sampleRows.length > 0) {
    const header = headers[mapping.zIm] ?? '';
    const vals = sampleRows
      .slice(0, 30)
      .map((r) => toNum(r[mapping.zIm!]))
      .filter((v) => Number.isFinite(v));
    if (vals.length > 0) {
      const negCount = vals.filter((v) => v < 0).length;
      if (!header.includes('-') && negCount > vals.length * 0.6) {
        invertZimSuggested = true;
      }
    }
  }

  const missingRequired: string[] = [];
  let hasCollision = false;
  if (plotType === 'cycling') {
    if (mapping.cycle === null) missingRequired.push('圈号 (Cycle)');
    if (mapping.dischargeCap === null && mapping.chargeCap === null && mapping.capacity === null) {
      missingRequired.push('比容量 (Capacity)');
    }
    if (mapping.chargeCap !== null && mapping.dischargeCap !== null && mapping.chargeCap === mapping.dischargeCap) {
      hasCollision = true;
    }
  } else if (plotType === 'gcd' || plotType === 'dqdv') {
    if (mapping.voltage === null) missingRequired.push('电压 (Voltage)');
    if (mapping.capacity === null && mapping.dischargeCap === null && mapping.chargeCap === null) {
      missingRequired.push('容量 (Capacity)');
    }
  } else if (plotType === 'rate') {
    if (mapping.cycle === null) missingRequired.push('圈号 (Cycle)');
    if (mapping.dischargeCap === null && mapping.capacity === null) {
      missingRequired.push('放电比容量 (Discharge Capacity)');
    }
  } else if (plotType === 'cv') {
    if (mapping.voltage === null) missingRequired.push('电压 (Voltage)');
    if (mapping.current === null) missingRequired.push('电流/电流密度 (Current)');
  } else if (plotType === 'eis') {
    if (mapping.zRe === null) missingRequired.push("实部 Z'");
    if (mapping.zIm === null) missingRequired.push("虚部 Z'' / -Z''");
    if (mapping.zRe !== null && mapping.zIm !== null && mapping.zRe === mapping.zIm) {
      hasCollision = true;
    }
  } else if (plotType === 'symmetric') {
    if (mapping.time === null) missingRequired.push('时间 (Time)');
    if (mapping.voltage === null) missingRequired.push('电压 (Voltage)');
    if (mapping.time !== null && mapping.voltage !== null && mapping.time === mapping.voltage) {
      hasCollision = true;
    }
  }

  const getUnit = (idx: number | null) =>
    idx !== null && meta?.columnUnits ? meta.columnUnits[idx] : undefined;

  const capColIdx = mapping.dischargeCap ?? mapping.capacity ?? mapping.chargeCap;
  const detectedUnits: ImportUnitConfig = {
    voltage: mapping.voltage !== null ? detectVoltageUnit(headers[mapping.voltage] ?? '', getUnit(mapping.voltage)) : 'V',
    capacity: capColIdx !== null ? detectCapacityUnit(headers[capColIdx] ?? '', getUnit(capColIdx)) : 'mAh/g',
    current: mapping.current !== null ? detectCurrentUnit(headers[mapping.current] ?? '', getUnit(mapping.current)) : 'A/g',
    impedance: mapping.zRe !== null ? detectImpedanceUnit(headers[mapping.zRe] ?? '', getUnit(mapping.zRe)) : 'ohm',
    time: mapping.time !== null ? detectTimeUnit(headers[mapping.time] ?? '', getUnit(mapping.time)) : 'h',
    massMg: detectMassMgFromPreamble(meta?.preambleText),
  };

  const usesCapacity = plotType === 'cycling' || plotType === 'gcd' || plotType === 'dqdv' || plotType === 'rate';
  const needsMassForCapacity =
    usesCapacity && isAbsoluteCapacityUnit(detectedUnits.capacity) && detectedUnits.massMg === null;

  const confidence =
    missingRequired.length === 0 && !hasCollision
      ? needsMassForCapacity
        ? 'medium'
        : headers.length >= 2
          ? 'high'
          : 'medium'
      : 'low';

  return {
    mapping,
    instrumentGuess: detectInstrument(`${meta?.preambleText ?? ''} ${headers.join(' ')}`, headers),
    confidence,
    missingRequired,
    invertZimSuggested,
    detectedUnits,
    needsMassForCapacity,
  };
}

/**
 * 安全数值解析：空串/空白返回 NaN（严防 Number('') === 0 污染数据链），
 * 兼容 Unicode 负号（−）与尾部百分号（%）。
 */
function toNum(v: string | number | undefined): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (v === undefined || v === null) return NaN;
  const cleaned = v.trim().replace(/−/g, '-').replace(/%$/, '').trim();
  if (cleaned === '') return NaN;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function normalizeRateLabel(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  return s.replace(/^(\d+(?:\.\d+)?)\s*c$/i, '$1 C');
}

/** 根据用户确认的列映射与单位，把原始表安全转化为 Cycling 数据集（自动支持汇总表、逐点表与 CC+CV 容量重置累加） */
export function buildCyclingFromTable(
  table: RawTableData,
  mapping: ColumnMapping,
  electrodeMode: ElectrodeMode = 'cathode',
  units: ImportUnitConfig = DEFAULT_IMPORT_UNITS
): CyclingDataset {
  const name = table.fileName.replace(/\.[^.]+$/, '');
  const normCap = (v: number) => toStandardCapacityMahG(v, units.capacity, units.massMg);
  const calcCe = (cCap: number, dCap: number): number => {
    if (!Number.isFinite(cCap) || !Number.isFinite(dCap)) return NaN;
    if (electrodeMode === 'cathode') {
      return cCap > 1e-6 ? (dCap / cCap) * 100 : NaN;
    }
    return dCap > 1e-6 ? (cCap / dCap) * 100 : NaN;
  };

  // 检测相同 cycle 重复行（占比 >= 50% 或平均每圈超过 2 行）→ 视为逐点记录表
  const cycleCounts = new Map<number, number>();
  let validCycleRows = 0;
  if (mapping.cycle !== null) {
    for (const row of table.rows) {
      const cyc = Math.round(toNum(row[mapping.cycle]));
      if (!Number.isFinite(cyc)) continue;
      validCycleRows++;
      cycleCounts.set(cyc, (cycleCounts.get(cyc) ?? 0) + 1);
    }
  }
  const repeatedCycles = [...cycleCounts.values()].filter((c) => c > 1).length;
  const avgRowsPerCycle = cycleCounts.size > 0 ? validCycleRows / cycleCounts.size : 0;
  const isPointLevel =
    validCycleRows > 0 &&
    cycleCounts.size > 0 &&
    (repeatedCycles / cycleCounts.size >= 0.5 || avgRowsPerCycle > 2);

  if (isPointLevel && mapping.cycle !== null) {
    interface BranchAgg {
      accTotal: number;
      segPeak: number;
      lastStep: string;
      hasData: boolean;
    }
    const pushBranchCap = (b: BranchAgg, cap: number, stepLabel: string) => {
      if (!Number.isFinite(cap) || cap < 0) return;
      // 若工步名变化（如 CC_Chg -> CV_Chg）且容量显著归零重启，把前段峰值累加进去
      if (
        b.hasData &&
        stepLabel &&
        b.lastStep &&
        stepLabel !== b.lastStep &&
        b.segPeak > 0.5 &&
        cap < b.segPeak * 0.35
      ) {
        b.accTotal += b.segPeak;
        b.segPeak = cap;
      } else {
        b.segPeak = Math.max(b.segPeak, cap);
      }
      if (stepLabel) b.lastStep = stepLabel;
      b.hasData = true;
    };

    const agg = new Map<number, { chg: BranchAgg; dis: BranchAgg }>();

    for (const row of table.rows) {
      const cyc = Math.round(toNum(row[mapping.cycle]));
      if (!Number.isFinite(cyc)) continue;

      const stepStr = mapping.step !== null ? String(row[mapping.step] ?? '').toLowerCase().trim() : '';
      const currVal = mapping.current !== null ? toNum(row[mapping.current]) : NaN;
      if (/rest|静置|ocv|搁置|pause|idle|休眠/.test(stepStr)) continue;
      if (Number.isFinite(currVal) && Math.abs(currVal) < 1e-9 && !stepStr) continue;

      if (!agg.has(cyc)) {
        agg.set(cyc, {
          chg: { accTotal: 0, segPeak: 0, lastStep: '', hasData: false },
          dis: { accTotal: 0, segPeak: 0, lastStep: '', hasData: false },
        });
      }
      const entry = agg.get(cyc)!;

      const cCol = mapping.chargeCap !== null ? normCap(toNum(row[mapping.chargeCap])) : NaN;
      const dCol = mapping.dischargeCap !== null ? normCap(toNum(row[mapping.dischargeCap])) : NaN;
      const capCol = mapping.capacity !== null ? normCap(toNum(row[mapping.capacity])) : NaN;

      if (Number.isFinite(cCol) || Number.isFinite(dCol)) {
        if (Number.isFinite(cCol) && cCol >= 0) pushBranchCap(entry.chg, cCol, stepStr);
        if (Number.isFinite(dCol) && dCol >= 0) pushBranchCap(entry.dis, dCol, stepStr);
        continue;
      }

      if (!Number.isFinite(capCol) || capCol < 0) continue;
      const isCharge =
        /dis|dchg|discharge|放/.test(stepStr)
          ? false
          : /chg|charge|充/.test(stepStr)
            ? true
            : Number.isFinite(currVal)
              ? currVal > 0
              : electrodeMode === 'cathode';

      if (isCharge) pushBranchCap(entry.chg, capCol, stepStr);
      else pushBranchCap(entry.dis, capCol, stepStr);
    }

    const points = [...agg.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([cycle, e]) => {
        if (!e.chg.hasData && !e.dis.hasData) return null;
        const chargeCap = e.chg.hasData ? e.chg.accTotal + e.chg.segPeak : NaN;
        const dischargeCap = e.dis.hasData ? e.dis.accTotal + e.dis.segPeak : NaN;
        const hasSeparateCaps = e.chg.hasData && e.dis.hasData;
        const ce = hasSeparateCaps ? calcCe(chargeCap, dischargeCap) : NaN;
        return { cycle, chargeCap, dischargeCap, ce, hasSeparateCaps };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    return {
      sourceName: table.fileName,
      isDemo: false,
      series: [{ id: nextImportId(), name, points }],
    };
  }

  // 每圈一行汇总表解析（不伪造缺失支路容量与 100% CE，按圈号升序排列）
  const points = table.rows
    .map((row, idx) => {
      const cycle = mapping.cycle !== null ? toNum(row[mapping.cycle]) : idx + 1;
      const dCol = mapping.dischargeCap !== null ? normCap(toNum(row[mapping.dischargeCap])) : NaN;
      const cCol = mapping.chargeCap !== null ? normCap(toNum(row[mapping.chargeCap])) : NaN;
      const genCol = mapping.capacity !== null ? normCap(toNum(row[mapping.capacity])) : NaN;

      const hasSeparateCaps = Number.isFinite(dCol) && Number.isFinite(cCol);
      const dischargeCap = Number.isFinite(dCol)
        ? dCol
        : Number.isFinite(genCol) && !Number.isFinite(cCol)
          ? genCol
          : NaN;
      const chargeCap = Number.isFinite(cCol) ? cCol : NaN;

      if (!Number.isFinite(cycle) || (!Number.isFinite(dischargeCap) && !Number.isFinite(chargeCap))) {
        return null;
      }

      const ceRaw = mapping.ce !== null ? toNum(row[mapping.ce]) : NaN;
      const ce = Number.isFinite(ceRaw)
        ? ceRaw <= 1.2 && ceRaw > 0
          ? ceRaw * 100
          : ceRaw
        : hasSeparateCaps
          ? calcCe(chargeCap, dischargeCap)
          : NaN;

      return {
        cycle,
        dischargeCap: Number.isFinite(dischargeCap) ? dischargeCap : chargeCap,
        chargeCap: Number.isFinite(chargeCap) ? chargeCap : dischargeCap,
        ce,
        hasSeparateCaps,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .sort((a, b) => a.cycle - b.cycle);

  return {
    sourceName: table.fileName,
    isDemo: false,
    series: [{ id: nextImportId(), name, points }],
  };
}

export function buildGcdFromTable(
  table: RawTableData,
  mapping: ColumnMapping,
  units: ImportUnitConfig = DEFAULT_IMPORT_UNITS
): GcdDataset {
  const sampleName = table.fileName.replace(/\.[^.]+$/, '');
  const normV = (v: number) => toStandardVoltageV(v, units.voltage);
  const normCap = (v: number) => toStandardCapacityMahG(v, units.capacity, units.massMg);
  const byCycle = new Map<number, GcdCycleData>();
  const branchTrack = new Map<
    string,
    { lastStep: string; segPeak: number; offset: number }
  >();

  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    const cycle = mapping.cycle !== null ? Math.round(toNum(row[mapping.cycle])) : 1;
    const voltage = mapping.voltage !== null ? normV(toNum(row[mapping.voltage])) : NaN;
    if (!Number.isFinite(cycle) || !Number.isFinite(voltage)) continue;

    const stepStr = mapping.step !== null ? String(row[mapping.step] ?? '').toLowerCase().trim() : '';
    const currVal = mapping.current !== null ? toNum(row[mapping.current]) : NaN;

    if (/rest|静置|ocv|搁置|pause|idle|休眠/.test(stepStr)) continue;
    if (Number.isFinite(currVal) && Math.abs(currVal) < 1e-9 && !stepStr) continue;

    if (!byCycle.has(cycle)) {
      byCycle.set(cycle, { cycle, charge: [], discharge: [] });
    }
    const entry = byCycle.get(cycle)!;

    const isCharge =
      /dis|dchg|discharge|放/.test(stepStr)
        ? false
        : /chg|charge|充/.test(stepStr)
          ? true
          : Number.isFinite(currVal)
            ? currVal > 0
            : entry.charge.length === 0 ||
              voltage >= (entry.charge[entry.charge.length - 1]?.y ?? -Infinity);

    // 先定方向，再取对应支路容量列并标准化单位
    const rawCap =
      mapping.capacity !== null
        ? toNum(row[mapping.capacity])
        : isCharge
          ? mapping.chargeCap !== null
            ? toNum(row[mapping.chargeCap])
            : NaN
          : mapping.dischargeCap !== null
            ? toNum(row[mapping.dischargeCap])
            : NaN;
    const cap = normCap(rawCap);
    if (!Number.isFinite(cap)) continue;

    // 检测同圈同方向 CC -> CV 容量归零重置并平滑叠加偏移
    const trackKey = `${cycle}-${isCharge ? 'c' : 'd'}`;
    const tr = branchTrack.get(trackKey) ?? { lastStep: '', segPeak: 0, offset: 0 };
    if (
      stepStr &&
      tr.lastStep &&
      stepStr !== tr.lastStep &&
      tr.segPeak > 0.5 &&
      cap < tr.segPeak * 0.35
    ) {
      tr.offset += tr.segPeak;
      tr.segPeak = cap;
    } else {
      tr.segPeak = Math.max(tr.segPeak, cap);
    }
    if (stepStr) tr.lastStep = stepStr;
    branchTrack.set(trackKey, tr);

    const adjustedCap = cap + tr.offset;
    if (isCharge) {
      entry.charge.push({ x: adjustedCap, y: voltage });
    } else {
      entry.discharge.push({ x: adjustedCap, y: voltage });
    }
  }

  const cycles = [...byCycle.values()]
    .sort((a, b) => a.cycle - b.cycle)
    .filter((c) => c.charge.length > 2 || c.discharge.length > 2);

  return {
    sourceName: table.fileName,
    isDemo: false,
    sampleName,
    cycles,
  };
}

export function buildRateFromTable(
  table: RawTableData,
  mapping: ColumnMapping,
  units: ImportUnitConfig = DEFAULT_IMPORT_UNITS
): RateDataset {
  const name = table.fileName.replace(/\.[^.]+$/, '');
  const normCap = (v: number) => toStandardCapacityMahG(v, units.capacity, units.massMg);
  const points = table.rows
    .map((row, idx) => {
      const cycle = mapping.cycle !== null ? toNum(row[mapping.cycle]) : idx + 1;
      const dCap =
        mapping.dischargeCap !== null
          ? normCap(toNum(row[mapping.dischargeCap]))
          : mapping.capacity !== null
            ? normCap(toNum(row[mapping.capacity]))
            : NaN;
      const cCap = mapping.chargeCap !== null ? normCap(toNum(row[mapping.chargeCap])) : NaN;
      const stageLabel =
        mapping.rateLabel !== null ? normalizeRateLabel(String(row[mapping.rateLabel] ?? '')) : '';
      const ceRaw = mapping.ce !== null ? toNum(row[mapping.ce]) : NaN;
      if (!Number.isFinite(cycle) || !Number.isFinite(dCap)) return null;
      return {
        cycle,
        dischargeCap: dCap,
        chargeCap: Number.isFinite(cCap) ? cCap : NaN,
        ce: Number.isFinite(ceRaw)
          ? ceRaw <= 1.2 && ceRaw > 0
            ? ceRaw * 100
            : ceRaw
          : NaN,
        stageLabel,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .sort((a, b) => a.cycle - b.cycle);

  // 自动聚合连续相同的 stageLabel 形成倍率阶梯
  const stages: RateStage[] = [];
  for (const p of points) {
    if (!p.stageLabel) continue;
    const last = stages[stages.length - 1];
    if (last && last.label === p.stageLabel) {
      last.endCycle = p.cycle;
    } else {
      stages.push({ label: p.stageLabel, startCycle: p.cycle, endCycle: p.cycle });
    }
  }

  return {
    sourceName: table.fileName,
    isDemo: false,
    stages,
    series: [{ id: nextImportId(), name, points }],
  };
}

/** 根据电压扫描方向显著反转，自动把无圈号的多圈连续 CV 数据拆分为独立圈 */
function splitCvByDirectionReversals(points: Point2D[]): Point2D[][] {
  if (points.length < 30) return [points];
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const p of points) {
    if (p.x < vMin) vMin = p.x;
    if (p.x > vMax) vMax = p.x;
  }
  const span = vMax - vMin;
  if (span < 1e-4) return [points];
  const minDelta = span * 0.015;

  const reversalIndices: number[] = [];
  let dir: 0 | 1 | -1 = 0;
  let extremeVal = points[0].x;
  let extremeIdx = 0;

  for (let i = 1; i < points.length; i++) {
    const v = points[i].x;
    if (dir === 0) {
      if (v - extremeVal >= minDelta) {
        dir = 1;
        extremeVal = v;
        extremeIdx = i;
      } else if (extremeVal - v >= minDelta) {
        dir = -1;
        extremeVal = v;
        extremeIdx = i;
      }
    } else if (dir === 1) {
      if (v > extremeVal) {
        extremeVal = v;
        extremeIdx = i;
      } else if (extremeVal - v >= minDelta) {
        reversalIndices.push(extremeIdx);
        dir = -1;
        extremeVal = v;
        extremeIdx = i;
      }
    } else {
      if (v < extremeVal) {
        extremeVal = v;
        extremeIdx = i;
      } else if (v - extremeVal >= minDelta) {
        reversalIndices.push(extremeIdx);
        dir = 1;
        extremeVal = v;
        extremeIdx = i;
      }
    }
  }

  // 每 2 次反转构成 1 个完整闭合 CV 圈（至少 2 圈才切分）
  if (reversalIndices.length < 3) return [points];

  const cycles: Point2D[][] = [];
  let start = 0;
  for (let r = 1; r < reversalIndices.length; r += 2) {
    const cut = reversalIndices[r];
    if (cut - start >= 10) {
      cycles.push(points.slice(start, cut + 1));
      start = cut;
    }
  }
  if (points.length - start >= 10) {
    cycles.push(points.slice(start));
  }
  return cycles.length > 0 ? cycles : [points];
}

export function buildCvFromTable(
  table: RawTableData,
  mapping: ColumnMapping,
  units: ImportUnitConfig = DEFAULT_IMPORT_UNITS
): CvDataset {
  const baseName = table.fileName.replace(/\.[^.]+$/, '');
  const normV = (v: number) => toStandardVoltageV(v, units.voltage);
  let yUnitLabel = 'Current Density (A g^-1)';

  let detectedScanRate = detectScanRateMvSFromPreamble(table.preambleText) ?? 0;
  if (detectedScanRate === 0 && mapping.scanRate !== null && table.rows.length > 0) {
    const sr = toNum(table.rows[0][mapping.scanRate]);
    if (Number.isFinite(sr) && sr > 0) detectedScanRate = sr;
  }

  // 优先按 cycle 列拆分多圈 CV
  if (mapping.cycle !== null) {
    const byCycle = new Map<number, Point2D[]>();
    for (const row of table.rows) {
      const cyc = Math.round(toNum(row[mapping.cycle]));
      const v = mapping.voltage !== null ? normV(toNum(row[mapping.voltage])) : NaN;
      const rawI = mapping.current !== null ? toNum(row[mapping.current]) : NaN;
      if (!Number.isFinite(cyc) || !Number.isFinite(v) || !Number.isFinite(rawI)) continue;
      const conv = toStandardCurrent(rawI, units.current, units.massMg);
      yUnitLabel = conv.yAxisLabel;
      if (!byCycle.has(cyc)) byCycle.set(cyc, []);
      byCycle.get(cyc)!.push({ x: v, y: conv.value });
    }
    if (byCycle.size > 0) {
      const series: CvSeries[] = [...byCycle.entries()]
        .sort((a, b) => a[0] - b[0])
        .filter(([, pts]) => pts.length >= 4)
        .map(([cyc, pts]) => ({
          id: nextImportId(),
          name: byCycle.size > 1 ? `${baseName} (C${cyc})` : baseName,
          scanRateMvS: detectedScanRate,
          points: pts,
        }));
      if (series.length > 0) {
        return { sourceName: table.fileName, isDemo: false, yUnitLabel, series };
      }
    }
  }

  const allPoints: Point2D[] = [];
  for (const row of table.rows) {
    const v = mapping.voltage !== null ? normV(toNum(row[mapping.voltage])) : NaN;
    const rawI = mapping.current !== null ? toNum(row[mapping.current]) : NaN;
    if (!Number.isFinite(v) || !Number.isFinite(rawI)) continue;
    const conv = toStandardCurrent(rawI, units.current, units.massMg);
    yUnitLabel = conv.yAxisLabel;
    allPoints.push({ x: v, y: conv.value });
  }

  const splitCycles = splitCvByDirectionReversals(allPoints);
  const series: CvSeries[] = splitCycles.map((pts, idx) => ({
    id: nextImportId(),
    name:
      splitCycles.length > 1
        ? `${baseName} (C${idx + 1})`
        : detectedScanRate > 0
          ? `${baseName} (${detectedScanRate} mV s⁻¹)`
          : baseName,
    scanRateMvS: detectedScanRate,
    points: pts,
  }));

  return {
    sourceName: table.fileName,
    isDemo: false,
    yUnitLabel,
    series,
  };
}

export function buildEisFromTable(
  table: RawTableData,
  mapping: ColumnMapping,
  invertZim: boolean,
  units: ImportUnitConfig = DEFAULT_IMPORT_UNITS
): EisDataset {
  const name = table.fileName.replace(/\.[^.]+$/, '');
  const normZ = (v: number) => toStandardImpedanceOhm(v, units.impedance);
  const points = table.rows
    .map((row) => {
      const zRe = mapping.zRe !== null ? normZ(toNum(row[mapping.zRe])) : NaN;
      const zImRaw = mapping.zIm !== null ? normZ(toNum(row[mapping.zIm])) : NaN;
      const freqRaw = mapping.freq !== null ? toNum(row[mapping.freq]) : NaN;
      if (!Number.isFinite(zRe) || !Number.isFinite(zImRaw)) return null;
      const zImNeg = invertZim ? -zImRaw : zImRaw;
      return Number.isFinite(freqRaw) && freqRaw > 0
        ? { zRe, zImNeg, freqHz: freqRaw }
        : { zRe, zImNeg };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  // 若含有效频率则按高频 → 低频排列，否则保留原始采集顺序
  const allHaveFreq = points.length > 0 && points.every((p) => typeof p.freqHz === 'number');
  if (allHaveFreq) {
    points.sort((a, b) => (b.freqHz ?? 0) - (a.freqHz ?? 0));
  }

  return {
    sourceName: table.fileName,
    isDemo: false,
    series: [{ id: nextImportId(), name, points }],
  };
}

/** 解析对称电池时间-电压 (V-t) 表格，支持 h / min / s 以及 HH:MM:SS 时长格式 */
export function buildSymmetricFromTable(
  table: RawTableData,
  mapping: ColumnMapping,
  units: ImportUnitConfig = DEFAULT_IMPORT_UNITS
): SymmetricDataset {
  const name = table.fileName.replace(/\.[^.]+$/, '');
  const points = table.rows
    .map((row) => {
      const timeH = mapping.time !== null ? parseTimeToHours(row[mapping.time], units.time) : NaN;
      const voltageV = mapping.voltage !== null ? toStandardVoltageV(toNum(row[mapping.voltage]), units.voltage) : NaN;
      if (!Number.isFinite(timeH) || !Number.isFinite(voltageV)) return null;
      return { timeH, voltageV };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  points.sort((a, b) => a.timeH - b.timeH);

  return {
    sourceName: table.fileName,
    isDemo: false,
    series: [{ id: nextImportId(), name, points }],
  };
}
