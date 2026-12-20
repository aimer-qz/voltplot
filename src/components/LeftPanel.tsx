import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Loader2,
  RotateCcw,
  Sliders,
  Trash2,
  BatteryCharging,
  Scale,
} from 'lucide-react';
import type {
  AlgoConfig,
  ImportMode,
  LineStyle,
  MarkerShape,
  PlotType,
  RawTableData,
  SeriesStyle,
  UiLang,
} from '../types/electrochem';

interface LeftPanelProps {
  plotType: PlotType;
  lang: UiLang;
  sourceName: string;
  isDemo: boolean;
  isParsing: boolean;
  importMode: ImportMode;
  onChangeImportMode: (mode: ImportMode) => void;
  lastTable: RawTableData | null;
  availableCycles: number[];
  algo: AlgoConfig;
  onChangeAlgo: (patch: Partial<AlgoConfig>) => void;
  seriesStyles: SeriesStyle[];
  onUpdateSeries: (id: string, patch: Partial<SeriesStyle>) => void;
  onMoveSeries: (id: string, direction: 'up' | 'down') => void;
  onDeleteSeries: (id: string) => void;
  onFilesSelected: (files: File[]) => void;
  onOpenMapper: () => void;
  onDownloadSample: () => void;
  onResetDemo: () => void;
}

const LINE_STYLE_OPTIONS: { value: LineStyle; labelZh: string; labelEn: string }[] = [
  { value: 'solid', labelZh: '实线', labelEn: 'Solid' },
  { value: 'dashed', labelZh: '虚线', labelEn: 'Dashed' },
  { value: 'dotted', labelZh: '点线', labelEn: 'Dotted' },
  { value: 'dashdot', labelZh: '点划线', labelEn: 'Dash-dot' },
];

const MARKER_OPTIONS: { value: MarkerShape; labelZh: string; labelEn: string }[] = [
  { value: 'none', labelZh: '无', labelEn: 'None' },
  { value: 'circle', labelZh: '实心圆', labelEn: 'Circle' },
  { value: 'circle-open', labelZh: '空心圆', labelEn: 'Open Circle' },
  { value: 'square', labelZh: '实心方', labelEn: 'Square' },
  { value: 'square-open', labelZh: '空心方', labelEn: 'Open Square' },
  { value: 'triangle', labelZh: '三角', labelEn: 'Triangle' },
  { value: 'diamond', labelZh: '菱形', labelEn: 'Diamond' },
];

export function LeftPanel({
  plotType,
  lang,
  sourceName,
  isDemo,
  isParsing,
  importMode,
  onChangeImportMode,
  lastTable,
  availableCycles,
  algo,
  onChangeAlgo,
  seriesStyles,
  onUpdateSeries,
  onMoveSeries,
  onDeleteSeries,
  onFilesSelected,
  onOpenMapper,
  onDownloadSample,
  onResetDemo,
}: LeftPanelProps) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const toggleCycle = (c: number) => {
    const exists = algo.selectedCycles.includes(c);
    if (exists && algo.selectedCycles.length === 1) return; // 至少保留 1 圈
    const next = exists
      ? algo.selectedCycles.filter((x) => x !== c)
      : [...algo.selectedCycles, c].sort((a, b) => a - b);
    onChangeAlgo({ selectedCycles: next });
  };

  const supportsMassScale = plotType === 'cycling' || plotType === 'gcd' || plotType === 'dqdv' || plotType === 'rate';
  const supportsMultiFileOverlay = plotType !== 'gcd' && plotType !== 'dqdv';

  return (
    <aside className="w-72 shrink-0 border-r border-slate-200 bg-white flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto thin-scroll p-3.5 space-y-4">
        {/* 1. 数据导入拖拽区 */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {lang === 'zh' ? '数据源' : 'Data Source'}
            </h2>
            {!isDemo && (
              <button
                type="button"
                onClick={onResetDemo}
                className="text-[11px] text-slate-500 hover:text-blue-600 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {lang === 'zh' ? '恢复演示' : 'Reset Demo'}
              </button>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (isParsing) return;
              const list = Array.from(e.dataTransfer.files ?? []);
              if (list.length > 0) onFilesSelected(list);
            }}
            onClick={() => {
              if (!isParsing) inputRef.current?.click();
            }}
            className={`rounded-xl border-2 border-dashed p-3.5 text-center transition-all ${
              isParsing
                ? 'border-blue-300 bg-blue-50/40 cursor-wait opacity-80'
                : dragging
                  ? 'border-blue-500 bg-blue-50/70 cursor-pointer'
                  : 'border-slate-200 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/30 cursor-pointer'
            }`}
          >
            {isParsing ? (
              <Loader2 className="w-5 h-5 mx-auto mb-1.5 text-blue-600 animate-spin" />
            ) : (
              <FileUp className={`w-5 h-5 mx-auto mb-1.5 ${dragging ? 'text-blue-600' : 'text-slate-400'}`} />
            )}
            <p className="text-xs font-medium text-slate-700">
              {isParsing
                ? lang === 'zh' ? '后台线程解析中…' : 'Parsing in background…'
                : lang === 'zh'
                  ? '拖入 CSV / TXT / XLSX（可多选）'
                  : 'Drop CSV / TXT / XLSX (Multi)'}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              {lang === 'zh'
                ? '支持新威 / 蓝电(GBK) / 辰华导出'
                : 'Auto-detects Neware / LAND / CHI'}
            </p>
            <input
              ref={inputRef}
              type="file"
              multiple={supportsMultiFileOverlay}
              accept=".csv,.tsv,.txt,.xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                if (list.length > 0) onFilesSelected(list);
                e.target.value = '';
              }}
            />
          </div>

          {supportsMultiFileOverlay && (
            <div className="mt-2 grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeImportMode('append')}
                className={`py-1 rounded-md text-[10px] font-medium cursor-pointer transition-all ${
                  importMode === 'append'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'zh' ? '叠加对比' : 'Append Overlay'}
              </button>
              <button
                type="button"
                onClick={() => onChangeImportMode('replace')}
                className={`py-1 rounded-md text-[10px] font-medium cursor-pointer transition-all ${
                  importMode === 'replace'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'zh' ? '替换数据' : 'Replace'}
              </button>
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-500 truncate" title={sourceName}>
              {isDemo ? (lang === 'zh' ? '演示: ' : 'Demo: ') : ''}
              <span className="font-medium text-slate-700">{sourceName}</span>
            </span>
            <button
              type="button"
              onClick={onDownloadSample}
              className="shrink-0 text-blue-600 hover:text-blue-700 flex items-center gap-0.5 font-medium cursor-pointer"
              title={lang === 'zh' ? '下载仿真仪器导出文件测试上传' : 'Download sample instrument CSV'}
            >
              <Download className="w-3 h-3" />
              {lang === 'zh' ? '样例' : 'Sample'}
            </button>
          </div>

          {lastTable && (
            <button
              type="button"
              onClick={onOpenMapper}
              className="mt-2 w-full py-1.5 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-700 text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sliders className="w-3 h-3" />
              {lang === 'zh' ? '调整列映射 / 抬头行' : 'Adjust Column Mapping'}
            </button>
          )}
        </section>

        {/* 2. 电极模式与质量重算 */}
        {supportsMassScale && (
          <section className="pt-3 border-t border-slate-100 space-y-2.5">
            {plotType === 'cycling' && (
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                  <BatteryCharging className="w-3.5 h-3.5" />
                  <span>{lang === 'zh' ? '电极类型 (首效 ICE)' : 'Electrode Mode (ICE)'}</span>
                </div>
                <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg">
                  <button
                    type="button"
                    onClick={() => onChangeAlgo({ electrodeMode: 'cathode' })}
                    className={`py-1 rounded-md text-[11px] font-medium cursor-pointer transition-all ${
                      algo.electrodeMode === 'cathode'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang === 'zh' ? '正极 (先充)' : 'Cathode'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeAlgo({ electrodeMode: 'anode' })}
                    className={`py-1 rounded-md text-[11px] font-medium cursor-pointer transition-all ${
                      algo.electrodeMode === 'anode'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang === 'zh' ? '负极 (先放)' : 'Anode'}
                  </button>
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                <Scale className="w-3.5 h-3.5" />
                <span>{lang === 'zh' ? '质量重算 (可选, mg)' : 'Mass Rescale (Optional)'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '原输入质量' : 'Input mg'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="—"
                    value={algo.originalMassMg ?? ''}
                    onChange={(e) => {
                      const v = e.target.value === '' ? null : Number(e.target.value);
                      onChangeAlgo({ originalMassMg: v && v > 0 ? v : null });
                    }}
                    className="mt-0.5 w-full px-2 py-1 text-xs rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '修正后质量' : 'Actual mg'}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="—"
                    value={algo.activeMassMg ?? ''}
                    onChange={(e) => {
                      const v = e.target.value === '' ? null : Number(e.target.value);
                      onChangeAlgo({ activeMassMg: v && v > 0 ? v : null });
                    }}
                    className="mt-0.5 w-full px-2 py-1 text-xs rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 outline-none"
                  />
                </label>
              </div>
              {algo.originalMassMg && algo.activeMassMg && (
                <p className="mt-1 text-[10px] text-blue-600">
                  {lang === 'zh'
                    ? `当前比容量已按 ${(algo.originalMassMg / algo.activeMassMg).toFixed(3)}× 实时缩放`
                    : `Scaled by ${(algo.originalMassMg / algo.activeMassMg).toFixed(3)}×`}
                </p>
              )}
            </div>
          </section>
        )}

        {/* 3. GCD / dQ/dV 圈数选择 */}
        {(plotType === 'gcd' || plotType === 'dqdv') && availableCycles.length > 0 && (
          <section className="pt-3 border-t border-slate-100">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              {lang === 'zh' ? '选择展示圈数' : 'Visible Cycles'}
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {availableCycles.slice(0, 30).map((cyc) => {
                const active = algo.selectedCycles.includes(cyc);
                return (
                  <button
                    key={cyc}
                    type="button"
                    onClick={() => toggleCycle(cyc)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-all cursor-pointer ${
                      active
                        ? 'bg-blue-50 border-blue-400 text-blue-700'
                        : 'bg-white border-slate-200 text-slate-500 hover:border-slate-300'
                    }`}
                  >
                    #{cyc}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 4. 曲线系列样式列表 */}
        <section className="pt-3 border-t border-slate-100">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
            {lang === 'zh' ? '曲线系列' : 'Series Styles'} ({seriesStyles.length})
          </h2>
          <div className="space-y-2">
            {seriesStyles.map((s, idx) => (
              <div
                key={s.id}
                className={`rounded-lg border p-2 transition-colors ${
                  s.visible
                    ? 'border-slate-200 bg-white'
                    : 'border-slate-100 bg-slate-50/70 opacity-65'
                }`}
              >
                <div className="flex items-center gap-1">
                  <input
                    type="color"
                    value={s.color}
                    onChange={(e) => onUpdateSeries(s.id, { color: e.target.value })}
                    className="w-5 h-5 rounded border border-slate-200 cursor-pointer shrink-0 p-0 bg-transparent"
                    title={lang === 'zh' ? '修改颜色' : 'Change color'}
                  />
                  <input
                    type="text"
                    value={s.name}
                    onChange={(e) => onUpdateSeries(s.id, { name: e.target.value })}
                    className="flex-1 min-w-0 text-xs font-medium text-slate-800 bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-400 focus:bg-slate-50 rounded px-1 py-0.5 outline-none"
                  />
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveSeries(s.id, 'up')}
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-25 cursor-pointer disabled:cursor-default"
                    title={lang === 'zh' ? '上移图层' : 'Move up'}
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === seriesStyles.length - 1}
                    onClick={() => onMoveSeries(s.id, 'down')}
                    className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-25 cursor-pointer disabled:cursor-default"
                    title={lang === 'zh' ? '下移图层' : 'Move down'}
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSeries(s.id, { visible: !s.visible })}
                    className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title={s.visible ? '隐藏' : '显示'}
                  >
                    {s.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  </button>
                  {supportsMultiFileOverlay && (
                    <button
                      type="button"
                      onClick={() => onDeleteSeries(s.id)}
                      className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title={lang === 'zh' ? '删除系列' : 'Delete series'}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  <select
                    value={s.lineStyle}
                    onChange={(e) =>
                      onUpdateSeries(s.id, { lineStyle: e.target.value as LineStyle })
                    }
                    className="text-[11px] px-1.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-700 outline-none cursor-pointer"
                  >
                    {LINE_STYLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {lang === 'zh' ? opt.labelZh : opt.labelEn}
                      </option>
                    ))}
                  </select>
                  <select
                    value={s.marker}
                    onChange={(e) =>
                      onUpdateSeries(s.id, { marker: e.target.value as MarkerShape })
                    }
                    className="text-[11px] px-1.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-700 outline-none cursor-pointer"
                  >
                    {MARKER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {lang === 'zh' ? opt.labelZh : opt.labelEn}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
}
