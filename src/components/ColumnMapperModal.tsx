import { useEffect, useState } from 'react';
import { X, CheckCircle2, FileSpreadsheet, AlertCircle } from 'lucide-react';
import type {
  CapacityUnit,
  ColumnMapping,
  CurrentUnit,
  ImpedanceUnit,
  ImportUnitConfig,
  PlotType,
  RawTableData,
  TimeUnit,
  UiLang,
  VoltageUnit,
} from '../types/electrochem';

interface ColumnMapperModalProps {
  table: RawTableData;
  plotType: PlotType;
  initialMapping: ColumnMapping;
  initialInvertZim: boolean;
  initialUnits: ImportUnitConfig;
  needsMassForCapacity: boolean;
  missingRequired: string[];
  lang: UiLang;
  onConfirm: (mapping: ColumnMapping, invertZim: boolean, units: ImportUnitConfig) => void;
  onCancel: () => void;
  onSelectSheet?: (sheetName: string) => void;
  onSelectHeaderRow?: (rowIdx: number) => void;
}

interface FieldDef {
  key: keyof ColumnMapping;
  labelZh: string;
  labelEn: string;
  required?: boolean;
}

function getFieldsForPlot(plotType: PlotType): FieldDef[] {
  if (plotType === 'cycling') {
    return [
      { key: 'cycle', labelZh: '圈号 (Cycle)', labelEn: 'Cycle Index', required: true },
      { key: 'dischargeCap', labelZh: '放电比容量', labelEn: 'Discharge Cap.', required: true },
      { key: 'chargeCap', labelZh: '充电比容量', labelEn: 'Charge Cap.' },
      { key: 'capacity', labelZh: '通用比容量 (备选)', labelEn: 'Generic Cap.' },
      { key: 'ce', labelZh: '库伦效率 (%)', labelEn: 'Coulombic Eff. (%)' },
      { key: 'step', labelZh: '工步类型 (逐点表过滤静置)', labelEn: 'Step Type' },
      { key: 'current', labelZh: '电流 (辅助区分充放/静置)', labelEn: 'Current' },
    ];
  }
  if (plotType === 'gcd' || plotType === 'dqdv') {
    return [
      { key: 'cycle', labelZh: '圈号 (Cycle)', labelEn: 'Cycle Index' },
      { key: 'voltage', labelZh: '电压 (V)', labelEn: 'Voltage (V)', required: true },
      { key: 'capacity', labelZh: '比容量 (mAh g⁻¹)', labelEn: 'Specific Cap.', required: true },
      { key: 'step', labelZh: '工步类型 (充/放/静置)', labelEn: 'Step Type' },
      { key: 'current', labelZh: '电流 (辅助判断充放)', labelEn: 'Current' },
    ];
  }
  if (plotType === 'rate') {
    return [
      { key: 'cycle', labelZh: '圈号 (Cycle)', labelEn: 'Cycle Index', required: true },
      { key: 'dischargeCap', labelZh: '放电比容量', labelEn: 'Discharge Cap.', required: true },
      { key: 'rateLabel', labelZh: '倍率标签 (如 0.1 C)', labelEn: 'Rate Label' },
      { key: 'ce', labelZh: '库伦效率 (%)', labelEn: 'CE (%)' },
    ];
  }
  if (plotType === 'cv') {
    return [
      { key: 'voltage', labelZh: '电位/电压 (V)', labelEn: 'Potential (V)', required: true },
      { key: 'current', labelZh: '电流/电流密度', labelEn: 'Current', required: true },
    ];
  }
  if (plotType === 'symmetric') {
    return [
      { key: 'time', labelZh: '时间 (Time)', labelEn: 'Time (h/min/s)', required: true },
      { key: 'voltage', labelZh: '电压 (Voltage)', labelEn: 'Voltage (V/mV)', required: true },
    ];
  }
  return [
    { key: 'zRe', labelZh: "实部 Z' (Ω)", labelEn: "Z' (Real, Ω)", required: true },
    { key: 'zIm', labelZh: "虚部 Z'' / -Z'' (Ω)", labelEn: "Z'' (Imag, Ω)", required: true },
    { key: 'freq', labelZh: '频率 (Hz, 推荐)', labelEn: 'Frequency (Hz)' },
  ];
}

export function ColumnMapperModal({
  table,
  plotType,
  initialMapping,
  initialInvertZim,
  initialUnits,
  needsMassForCapacity,
  missingRequired,
  lang,
  onConfirm,
  onCancel,
  onSelectSheet,
  onSelectHeaderRow,
}: ColumnMapperModalProps) {
  const [mapping, setMapping] = useState<ColumnMapping>(initialMapping);
  const [invertZim, setInvertZim] = useState(initialInvertZim);
  const [units, setUnits] = useState<ImportUnitConfig>(initialUnits);
  useEffect(() => {
    setMapping(initialMapping);
    setInvertZim(initialInvertZim);
    setUnits(initialUnits);
  }, [table.fileName, table.activeSheet, table.headerRowIndex, initialMapping, initialInvertZim, initialUnits]);
  const fields = getFieldsForPlot(plotType);
  const usesCapacity = plotType === 'cycling' || plotType === 'gcd' || plotType === 'dqdv' || plotType === 'rate';
  const usesVoltage = plotType === 'gcd' || plotType === 'dqdv' || plotType === 'cv' || plotType === 'symmetric';
  const usesTime = plotType === 'symmetric';
  const usesCurrent = plotType === 'cv';
  const usesImpedance = plotType === 'eis';
  const showMassInput =
    (usesCapacity && (units.capacity === 'mAh' || units.capacity === 'Ah' || units.capacity === 'uAh')) ||
    (usesCurrent && (units.current === 'A' || units.current === 'mA' || units.current === 'uA'));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* 头部 */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <FileSpreadsheet className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {lang === 'zh' ? '智能列映射确认' : 'Confirm Column Mapping'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {table.fileName} · {lang === 'zh' ? '编码' : 'Encoding'}:{' '}
                <span className="font-mono text-slate-700">{table.detectedEncoding}</span> ·{' '}
                {lang === 'zh' ? `已跳过 ${table.skippedHeaderLines} 行抬头` : `Skipped ${table.skippedHeaderLines} header lines`} ·{' '}
                {table.rows.length} {lang === 'zh' ? '行数据' : 'rows'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-4">
          {missingRequired.length > 0 && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'zh'
                  ? `未能自动识别：${missingRequired.join('、')}，请手动指定对应列。`
                  : `Could not auto-detect: ${missingRequired.join(', ')}. Please select manually.`}
              </span>
            </div>
          )}

          {/* Excel 多 Sheet 与抬头行选择 */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {table.sheetNames && table.sheetNames.length > 1 && onSelectSheet && (
              <div className="flex items-center gap-1.5">
                <span className="text-slate-600 font-medium">
                  {lang === 'zh' ? '工作表 (Sheet):' : 'Sheet:'}
                </span>
                <select
                  value={table.activeSheet}
                  onChange={(e) => onSelectSheet(e.target.value)}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-xs outline-none cursor-pointer"
                >
                  {table.sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {table.allRawLines && table.allRawLines.length > 1 && onSelectHeaderRow && (
              <div className="flex items-center gap-1.5 min-w-0 max-w-full">
                <span className="text-slate-600 font-medium shrink-0">
                  {lang === 'zh' ? '表头行:' : 'Header row:'}
                </span>
                <select
                  value={table.headerRowIndex ?? 0}
                  onChange={(e) => onSelectHeaderRow(Number(e.target.value))}
                  className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 text-xs outline-none max-w-[300px] truncate cursor-pointer"
                >
                  {table.allRawLines.slice(0, 15).map((cells, idx) => {
                    const preview = cells.filter(Boolean).slice(0, 4).join(' | ').slice(0, 40);
                    return (
                      <option key={idx} value={idx}>
                        #{idx + 1}: {preview || '(空)'}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>

          {/* 物理单位与质量换算 */}
          <div
            className={`rounded-xl border p-3 space-y-2 ${
              needsMassForCapacity && !units.massMg
                ? 'border-amber-300 bg-amber-50/60'
                : 'border-slate-200 bg-slate-50/60'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                {lang === 'zh' ? '物理单位标准化' : 'Unit Normalization'}
              </span>
              {needsMassForCapacity && !units.massMg && (
                <span className="text-[11px] font-medium text-amber-800">
                  {lang === 'zh'
                    ? '检测到绝对容量，请填写活性物质质量以换算为 mAh g⁻¹'
                    : 'Absolute capacity detected — enter active mass (mg)'}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {usesCapacity && (
                <label className="block">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '容量单位' : 'Capacity Unit'}
                  </span>
                  <select
                    value={units.capacity}
                    onChange={(e) =>
                      setUnits((prev) => ({ ...prev, capacity: e.target.value as CapacityUnit }))
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 bg-white text-xs outline-none cursor-pointer"
                  >
                    <option value="mAh/g">mAh g⁻¹ (比容量)</option>
                    <option value="Ah/g">Ah g⁻¹ (→ ×1000)</option>
                    <option value="mAh">mAh (绝对容量)</option>
                    <option value="Ah">Ah (绝对容量)</option>
                    <option value="uAh">μAh (绝对容量)</option>
                  </select>
                </label>
              )}
              {usesVoltage && (
                <label className="block">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '电压单位' : 'Voltage Unit'}
                  </span>
                  <select
                    value={units.voltage}
                    onChange={(e) =>
                      setUnits((prev) => ({ ...prev, voltage: e.target.value as VoltageUnit }))
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 bg-white text-xs outline-none cursor-pointer"
                  >
                    <option value="V">V</option>
                    <option value="mV">mV (→ ÷1000)</option>
                  </select>
                </label>
              )}
              {usesTime && (
                <label className="block">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '时间单位' : 'Time Unit'}
                  </span>
                  <select
                    value={units.time}
                    onChange={(e) =>
                      setUnits((prev) => ({ ...prev, time: e.target.value as TimeUnit }))
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 bg-white text-xs outline-none cursor-pointer"
                  >
                    <option value="h">h (小时)</option>
                    <option value="min">min (→ ÷60)</option>
                    <option value="s">s (→ ÷3600)</option>
                  </select>
                </label>
              )}
              {usesCurrent && (
                <label className="block">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '电流单位' : 'Current Unit'}
                  </span>
                  <select
                    value={units.current}
                    onChange={(e) =>
                      setUnits((prev) => ({ ...prev, current: e.target.value as CurrentUnit }))
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 bg-white text-xs outline-none cursor-pointer"
                  >
                    <option value="A/g">A g⁻¹</option>
                    <option value="mA/g">mA g⁻¹ (→ ÷1000)</option>
                    <option value="mA/cm2">mA cm⁻²</option>
                    <option value="A">A (绝对电流)</option>
                    <option value="mA">mA (绝对电流)</option>
                    <option value="uA">μA (绝对电流)</option>
                  </select>
                </label>
              )}
              {usesImpedance && (
                <label className="block">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '阻抗单位' : 'Impedance Unit'}
                  </span>
                  <select
                    value={units.impedance}
                    onChange={(e) =>
                      setUnits((prev) => ({ ...prev, impedance: e.target.value as ImpedanceUnit }))
                    }
                    className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 bg-white text-xs outline-none cursor-pointer"
                  >
                    <option value="ohm">Ω (Ohm)</option>
                    <option value="kohm">kΩ (→ ×1000)</option>
                    <option value="mohm">mΩ (→ ÷1000)</option>
                  </select>
                </label>
              )}
              {showMassInput && (
                <label className="block">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '活性物质质量 (mg)' : 'Active Mass (mg)'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.001"
                    placeholder={lang === 'zh' ? '例如 4.20' : 'e.g. 4.20'}
                    value={units.massMg ?? ''}
                    onChange={(e) => {
                      const v = e.target.value === '' ? null : Number(e.target.value);
                      setUnits((prev) => ({ ...prev, massMg: v && v > 0 ? v : null }));
                    }}
                    className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-300 bg-white text-xs font-mono outline-none focus:border-blue-500"
                  />
                </label>
              )}
            </div>
          </div>

          {/* 列映射下拉组 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {fields.map((f) => (
              <label key={f.key} className="block">
                <span className="text-[11px] font-medium text-slate-700">
                  {lang === 'zh' ? f.labelZh : f.labelEn}
                  {f.required && <span className="text-rose-500 ml-0.5">*</span>}
                </span>
                <select
                  value={mapping[f.key] ?? ''}
                  onChange={(e) =>
                    setMapping((prev) => ({
                      ...prev,
                      [f.key]: e.target.value === '' ? null : Number(e.target.value),
                    }))
                  }
                  className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs outline-none cursor-pointer"
                >
                  <option value="">{lang === 'zh' ? '— 不使用 —' : '— None —'}</option>
                  {table.headers.map((h, idx) => (
                    <option key={`${idx}-${h}`} value={idx}>
                      [{idx + 1}] {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {plotType === 'eis' && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={invertZim}
                onChange={(e) => setInvertZim(e.target.checked)}
                className="accent-blue-600"
              />
              <span>
                {lang === 'zh'
                  ? "虚部取反（原始数据 Z'' 为负值时勾选，绘制标准第一象限 -Z''）"
                  : "Invert Z'' (check if raw Z'' values are negative)"}
              </span>
            </label>
          )}

          {/* 前 8 行预览表 */}
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              {lang === 'zh' ? '数据预览（前 8 行）' : 'Data Preview (First 8 rows)'}
            </h3>
            <div className="border border-slate-200 rounded-lg overflow-x-auto thin-scroll">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-slate-50">
                  <tr>
                    {table.headers.map((h, idx) => (
                      <th
                        key={`${idx}-${h}`}
                        className="px-2.5 py-1.5 text-left font-medium text-slate-700 border-b border-r border-slate-200 last:border-r-0 whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.slice(0, 8).map((row, rIdx) => (
                    <tr key={rIdx} className="even:bg-slate-50/40">
                      {table.headers.map((_, cIdx) => (
                        <td
                          key={cIdx}
                          className="px-2.5 py-1 font-mono text-slate-600 border-b border-r border-slate-100 last:border-r-0 whitespace-nowrap"
                        >
                          {String(row[cIdx] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 底部按钮 */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
          >
            {lang === 'zh' ? '取消' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(mapping, invertZim, units)}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '应用并生成图表' : 'Apply & Plot'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
