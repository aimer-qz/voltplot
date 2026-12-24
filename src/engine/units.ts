import type {
  CapacityUnit,
  CurrentUnit,
  ImpedanceUnit,
  ImportUnitConfig,
  TimeUnit,
  VoltageUnit,
} from '../types/electrochem';

export const DEFAULT_IMPORT_UNITS: ImportUnitConfig = {
  voltage: 'V',
  capacity: 'mAh/g',
  current: 'A/g',
  impedance: 'ohm',
  time: 'h',
  massMg: null,
};

function combineHeaderAndUnit(header: string, unitCell?: string): string {
  return `${header ?? ''} ${unitCell ?? ''}`.trim();
}

/** 识别电压单位：mV 或 V */
export function detectVoltageUnit(header: string, unitCell?: string): VoltageUnit {
  const s = combineHeaderAndUnit(header, unitCell);
  if (/(?:^|[\s([,/])mV(?:$|[\s)\],/])/i.test(s) || /\bmv\b/i.test(s)) {
    return 'mV';
  }
  return 'V';
}

/**
 * 识别容量单位：
 * 优先匹配比容量（mAh/g, Ah/g），再匹配绝对容量（uAh, mAh, Ah）；
 * 表头包含“比容量/spec”且无明确单位时默认 mAh/g。
 */
export function detectCapacityUnit(header: string, unitCell?: string): CapacityUnit {
  const s = combineHeaderAndUnit(header, unitCell).replace(/·/g, ' ').replace(/⁻/g, '-');
  if (/mah\s*(?:\/\s*g|g\s*-?\s*1)/i.test(s)) return 'mAh/g';
  if (/ah\s*(?:\/\s*g|g\s*-?\s*1)/i.test(s) && !/mah/i.test(s)) return 'Ah/g';
  if (/(?:u|μ|µ)ah/i.test(s)) return 'uAh';
  if (/mah/i.test(s)) return 'mAh';
  if (/(?:^|[\s([,/])ah(?:$|[\s)\],/])/i.test(s)) return 'Ah';
  if (/spec|比容量/i.test(s)) return 'mAh/g';
  return 'mAh/g';
}

/** 识别电流/电流密度单位 */
export function detectCurrentUnit(header: string, unitCell?: string): CurrentUnit {
  const s = combineHeaderAndUnit(header, unitCell).replace(/·/g, ' ').replace(/⁻/g, '-');
  if (/ma\s*(?:\/\s*cm|cm\s*-?\s*2)/i.test(s)) return 'mA/cm2';
  if (/ma\s*(?:\/\s*g|g\s*-?\s*1)/i.test(s)) return 'mA/g';
  if (/(?:^|[\s([,/])a\s*(?:\/\s*g|g\s*-?\s*1)/i.test(s)) return 'A/g';
  if (/(?:u|μ|µ)a(?:$|[\s)\],/])/i.test(s)) return 'uA';
  if (/(?:^|[\s([,/])ma(?:$|[\s)\],/])/i.test(s) || /\bma\b/i.test(s)) return 'mA';
  if (/(?:^|[\s([,/])a(?:$|[\s)\],/])/i.test(s)) return 'A';
  return 'A/g';
}

/** 识别阻抗单位：kOhm / mOhm / Ohm */
export function detectImpedanceUnit(header: string, unitCell?: string): ImpedanceUnit {
  const s = combineHeaderAndUnit(header, unitCell);
  if (/k(?:ohm|Ω|ω)/i.test(s)) return 'kohm';
  if (/(?:^|[\s([,/])m(?:ohm|Ω|ω)/i.test(s)) return 'mohm';
  return 'ohm';
}

/** 判断是否为绝对容量单位（需要结合活性物质质量 mg 换算为 mAh/g） */
export function isAbsoluteCapacityUnit(unit: CapacityUnit): boolean {
  return unit === 'mAh' || unit === 'Ah' || unit === 'uAh';
}

/** 从前导元信息文本提取活性物质质量 (mg) */
export function detectMassMgFromPreamble(preamble?: string): number | null {
  if (!preamble) return null;
  const patterns = [
    /(?:active\s*mass|loading\s*mass|electrode\s*mass|mass)\s*(?:\(\s*mg\s*\))?\s*[:=：]\s*([0-9]+(?:\.[0-9]+)?)/i,
    /(?:活性物质质量|质量)\s*(?:\(\s*mg\s*\))?\s*[:=：]\s*([0-9]+(?:\.[0-9]+)?)\s*(?:mg)?/i,
    /([0-9]+(?:\.[0-9]+)?)\s*mg\b/i,
  ];
  for (const pat of patterns) {
    const m = pat.exec(preamble);
    if (m) {
      const val = Number(m[1]);
      if (Number.isFinite(val) && val > 0 && val < 10000) return val;
    }
  }
  return null;
}

/** 从前导元信息文本（如辰华 CHI 抬头）提取扫速并统一为 mV/s */
export function detectScanRateMvSFromPreamble(preamble?: string): number | null {
  if (!preamble) return null;
  const vPerS = /scan\s*rate\s*\(\s*v\s*\/\s*s\s*\)\s*[:=：]\s*([0-9]+(?:\.[0-9]+)?(?:e[-+]?\d+)?)/i.exec(preamble);
  if (vPerS) {
    const val = Number(vPerS[1]);
    if (Number.isFinite(val) && val > 0) return Number((val * 1000).toPrecision(6));
  }
  const mvPerS = /(?:scan\s*rate|扫速)\s*(?:\(\s*mv\s*\/\s*s\s*\))?\s*[:=：]\s*([0-9]+(?:\.[0-9]+)?(?:e[-+]?\d+)?)\s*(?:mv\s*\/\s*s)?/i.exec(preamble);
  if (mvPerS) {
    const val = Number(mvPerS[1]);
    if (Number.isFinite(val) && val > 0) {
      return val <= 0.02 && /v\/s/i.test(mvPerS[0]) && !/mv\/s/i.test(mvPerS[0])
        ? Number((val * 1000).toPrecision(6))
        : val;
    }
  }
  return null;
}

/** 标准化电压到 V */
export function toStandardVoltageV(val: number, unit: VoltageUnit): number {
  if (!Number.isFinite(val)) return NaN;
  return unit === 'mV' ? val / 1000 : val;
}

/** 标准化容量到 mAh g⁻¹ */
export function toStandardCapacityMahG(
  val: number,
  unit: CapacityUnit,
  massMg: number | null
): number {
  if (!Number.isFinite(val)) return NaN;
  if (unit === 'mAh/g') return val;
  if (unit === 'Ah/g') return val * 1000;

  let mAh = val;
  if (unit === 'Ah') mAh = val * 1000;
  else if (unit === 'uAh') mAh = val * 0.001;

  if (massMg !== null && Number.isFinite(massMg) && massMg > 0) {
    return mAh / (massMg / 1000);
  }
  return mAh;
}

/** 标准化电流（若为绝对电流且提供质量，自动归一化为 A g⁻¹） */
export function toStandardCurrent(
  val: number,
  unit: CurrentUnit,
  massMg: number | null
): { value: number; yAxisLabel: string } {
  if (!Number.isFinite(val)) return { value: NaN, yAxisLabel: 'Current Density (A g^-1)' };
  if (unit === 'A/g') return { value: val, yAxisLabel: 'Current Density (A g^-1)' };
  if (unit === 'mA/g') return { value: val / 1000, yAxisLabel: 'Current Density (A g^-1)' };
  if (unit === 'mA/cm2') return { value: val, yAxisLabel: 'Current Density (mA cm^-2)' };

  const hasMass = massMg !== null && Number.isFinite(massMg) && massMg > 0;
  if (unit === 'A') {
    return hasMass
      ? { value: val / (massMg! / 1000), yAxisLabel: 'Current Density (A g^-1)' }
      : { value: val, yAxisLabel: 'Current (A)' };
  }
  if (unit === 'mA') {
    return hasMass
      ? { value: (val / 1000) / (massMg! / 1000), yAxisLabel: 'Current Density (A g^-1)' }
      : { value: val, yAxisLabel: 'Current (mA)' };
  }
  // uA
  return hasMass
    ? { value: (val * 1e-6) / (massMg! / 1000), yAxisLabel: 'Current Density (A g^-1)' }
    : { value: val, yAxisLabel: 'Current (μA)' };
}

/** 标准化阻抗到 Ω */
export function toStandardImpedanceOhm(val: number, unit: ImpedanceUnit): number {
  if (!Number.isFinite(val)) return NaN;
  if (unit === 'kohm') return val * 1000;
  if (unit === 'mohm') return val * 0.001;
  return val;
}

/** 识别时间单位：h / min / s */
export function detectTimeUnit(header: string, unitCell?: string): TimeUnit {
  const s = combineHeaderAndUnit(header, unitCell);
  if (/(?:^|[\s([,/])(?:min|minute|分钟?)(?:$|[\s)\],/])/i.test(s)) return 'min';
  if (/(?:^|[\s([,/])(?:s|sec|second|秒)(?:$|[\s)\],/])/i.test(s)) return 's';
  return 'h';
}

/**
 * 解析时间为小时（h）：
 * 1) 支持纯数字按 h / min / s 换算；
 * 2) 支持新威/蓝电常见时长字符串 HH:MM:SS 或 DD:HH:MM:SS（及带毫秒）。
 */
export function parseTimeToHours(rawVal: string | number | undefined, unit: TimeUnit): number {
  if (typeof rawVal === 'number') {
    if (!Number.isFinite(rawVal)) return NaN;
    return unit === 'min' ? rawVal / 60 : unit === 's' ? rawVal / 3600 : rawVal;
  }
  if (rawVal === undefined || rawVal === null) return NaN;
  const s = rawVal.trim().replace(/−/g, '-');
  if (!s) return NaN;

  // 时长字符串：DD:HH:MM:SS 或 HH:MM:SS 或 MM:SS
  if (s.includes(':')) {
    const parts = s.split(':').map((p) => Number(p.trim()));
    if (parts.every((p) => Number.isFinite(p) && p >= 0)) {
      if (parts.length === 4) {
        return parts[0] * 24 + parts[1] + parts[2] / 60 + parts[3] / 3600;
      }
      if (parts.length === 3) {
        return parts[0] + parts[1] / 60 + parts[2] / 3600;
      }
      if (parts.length === 2) {
        return parts[0] / 60 + parts[1] / 3600;
      }
    }
    return NaN;
  }

  const num = Number(s);
  if (!Number.isFinite(num)) return NaN;
  return unit === 'min' ? num / 60 : unit === 's' ? num / 3600 : num;
}
