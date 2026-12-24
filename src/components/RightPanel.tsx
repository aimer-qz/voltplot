import { useState } from 'react';
import { SlidersHorizontal, Palette, Compass } from 'lucide-react';
import { JOURNAL_PRESETS, PALETTES, REFERENCE_ELECTRODES } from '../data/presets';
import type {
  AlgoConfig,
  AxisConfig,
  JournalPresetId,
  PaletteId,
  PlotStyleConfig,
  PlotType,
  ReferenceElectrodeId,
  UiLang,
} from '../types/electrochem';

interface RightPanelProps {
  plotType: PlotType;
  lang: UiLang;
  style: PlotStyleConfig;
  algo: AlgoConfig;
  onChangeStyle: (patch: Partial<PlotStyleConfig>) => void;
  onApplyPreset: (id: Exclude<JournalPresetId, 'custom'>) => void;
  onApplyPalette: (id: PaletteId) => void;
  onChangeReference: (ref: ReferenceElectrodeId) => void;
  onChangeAlgo: (patch: Partial<AlgoConfig>) => void;
}

type PanelTab = 'algo' | 'style' | 'axes';

export function RightPanel({
  plotType,
  lang,
  style,
  algo,
  onChangeStyle,
  onApplyPreset,
  onApplyPalette,
  onChangeReference,
  onChangeAlgo,
}: RightPanelProps) {
  const [tab, setTab] = useState<PanelTab>(
    plotType === 'dqdv' || plotType === 'eis' || plotType === 'symmetric' || plotType === 'cv' ? 'algo' : 'style'
  );
  const hasVoltageAxis =
    plotType === 'gcd' || plotType === 'dqdv' || plotType === 'cv' || plotType === 'symmetric';

  const updateAxis = (key: 'xAxis' | 'yAxis' | 'y2Axis', patch: Partial<AxisConfig>) => {
    onChangeStyle({
      [key]: { ...style[key], ...patch },
    });
  };

  return (
    <aside className="w-76 shrink-0 border-l border-slate-200 bg-white flex flex-col overflow-hidden">
      {/* 顶部三页签 */}
      <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70 p-1 gap-1">
        {[
          { id: 'algo' as const, icon: SlidersHorizontal, zh: '算法', en: 'Algo' },
          { id: 'style' as const, icon: Palette, zh: '排版', en: 'Style' },
          { id: 'axes' as const, icon: Compass, zh: '坐标', en: 'Axes' },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-1.5 rounded-md text-xs font-medium flex items-center justify-center gap-1 cursor-pointer transition-all ${
                active
                  ? 'bg-white text-blue-600 shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? t.zh : t.en}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto thin-scroll p-3.5 space-y-4 text-xs">
        {/* === 算法与数据 === */}
        {tab === 'algo' && (
          <div className="space-y-4">
            {hasVoltageAxis && (
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 block">
                  {lang === 'zh' ? '参比电极 / 电池体系' : 'Reference Electrode'}
                </span>
                <select
                  aria-label={lang === 'zh' ? '参比电极' : 'Reference Electrode'}
                  value={algo.referenceElectrode}
                  onChange={(e) => onChangeReference(e.target.value as ReferenceElectrodeId)}
                  className="w-full px-2 py-1.5 rounded-md border border-slate-200 bg-white text-xs outline-none cursor-pointer focus:border-blue-500"
                >
                  {REFERENCE_ELECTRODES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {lang === 'zh' ? r.labelZh : r.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {plotType === 'cycling' && (
              <div className="space-y-2.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {lang === 'zh' ? '循环图显示项' : 'Cycling Layers'}
                </h3>
                <ToggleRow
                  label={lang === 'zh' ? '显示放电比容量 (实心)' : 'Show Discharge Cap.'}
                  checked={algo.cyclingShowDischarge}
                  onChange={(v) => onChangeAlgo({ cyclingShowDischarge: v })}
                />
                <ToggleRow
                  label={lang === 'zh' ? '显示充电比容量 (空心虚线)' : 'Show Charge Cap.'}
                  checked={algo.cyclingShowCharge}
                  onChange={(v) => onChangeAlgo({ cyclingShowCharge: v })}
                />
                <ToggleRow
                  label={lang === 'zh' ? '显示库伦效率 (右 Y 轴)' : 'Show Coulombic Eff. (Y2)'}
                  checked={algo.cyclingShowCE}
                  onChange={(v) => onChangeAlgo({ cyclingShowCE: v })}
                />
                <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-2.5 border border-slate-100 leading-relaxed">
                  {lang === 'zh'
                    ? '提示：在“坐标”页签可将右轴 Y2 范围改为 85–102%，能更清晰观察稳态库伦效率波动。'
                    : 'Tip: Set Y2 range to 85–102% under Axes to zoom into steady-state CE.'}
                </p>
              </div>
            )}

            {plotType === 'dqdv' && (
              <div className="space-y-3.5">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {lang === 'zh' ? 'dQ/dV 实时平滑引擎' : 'dQ/dV Smoothing Engine'}
                </h3>
                <SliderRow
                  label={lang === 'zh' ? 'Savitzky-Golay 平滑窗口' : 'SG Smooth Window'}
                  valueLabel={`${algo.dqdvSmoothWindow} pts`}
                  min={5}
                  max={45}
                  step={2}
                  value={algo.dqdvSmoothWindow}
                  onChange={(v) => onChangeAlgo({ dqdvSmoothWindow: v % 2 === 0 ? v + 1 : v })}
                />
                <SliderRow
                  label={lang === 'zh' ? '电压等步长重采样' : 'Voltage Resample Step'}
                  valueLabel={`${algo.dqdvVoltageStepMv} mV`}
                  min={2}
                  max={20}
                  step={1}
                  value={algo.dqdvVoltageStepMv}
                  onChange={(v) => onChangeAlgo({ dqdvVoltageStepMv: v })}
                />
                <div>
                  <span className="text-[11px] text-slate-600 block mb-1">
                    {lang === 'zh' ? '拟合多项式阶数' : 'Polynomial Order'}
                  </span>
                  <div className="grid grid-cols-2 gap-1 bg-slate-100 p-0.5 rounded-lg">
                    {[2, 3].map((order) => (
                      <button
                        key={order}
                        type="button"
                        onClick={() => onChangeAlgo({ dqdvPolyOrder: order as 2 | 3 })}
                        className={`py-1 rounded text-[11px] font-medium cursor-pointer ${
                          algo.dqdvPolyOrder === order
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {order === 2 ? (lang === 'zh' ? '二阶 (稳健)' : 'Order 2') : (lang === 'zh' ? '三阶 (保峰)' : 'Order 3')}
                      </button>
                    ))}
                  </div>
                </div>
                <ToggleRow
                  label={lang === 'zh' ? '自动标注主氧化/还原峰位' : 'Auto-annotate main peaks'}
                  checked={algo.dqdvShowPeaks}
                  onChange={(v) => onChangeAlgo({ dqdvShowPeaks: v })}
                />
                <p className="text-[11px] rounded-lg p-2.5 border leading-relaxed bg-blue-50/60 text-blue-900/80 border-blue-100">
                  {lang === 'zh'
                    ? `等效平滑电压跨度：${(algo.dqdvSmoothWindow - 1) * algo.dqdvVoltageStepMv} mV。`
                    : `Effective span: ${(algo.dqdvSmoothWindow - 1) * algo.dqdvVoltageStepMv} mV. `}
                  {(algo.dqdvSmoothWindow - 1) * algo.dqdvVoltageStepMv > 250 && (
                    <span className="font-medium text-amber-700">
                      {lang === 'zh' ? '跨度偏宽，可能压平相邻相变峰。' : 'Wide span may merge peaks.'}
                    </span>
                  )}
                  {lang === 'zh'
                    ? '采用一步 SG 平滑求导（线性外推边界），拖动滑块可实时对比毛刺与峰位。'
                    : 'Single-step SG derivative with linear-extrapolated boundaries.'}
                </p>
              </div>
            )}

            {plotType === 'eis' && (
              <div className="space-y-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {lang === 'zh' ? 'EIS 物理显示约束' : 'EIS Display Constraints'}
                </h3>
                <ToggleRow
                  label={lang === 'zh' ? '锁定 1:1 物理比例尺' : 'Lock 1:1 Aspect Ratio'}
                  checked={algo.eisLockEqualAspect}
                  onChange={(v) => onChangeAlgo({ eisLockEqualAspect: v })}
                />
                <ToggleRow
                  label={lang === 'zh' ? '显示高频半圆放大插图' : 'Show High-Freq. Inset'}
                  checked={algo.eisShowInset}
                  onChange={(v) => onChangeAlgo({ eisShowInset: v })}
                />
                <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-2.5 border border-slate-100 leading-relaxed">
                  {lang === 'zh'
                    ? '奈奎斯特图审稿规范要求实轴 Z\' 与虚轴 -Z\'\' 严格等比例，否则容抗半圆会被拉成椭圆。'
                    : 'Nyquist plots require equal X/Y physical scaling to avoid distorting semicircles.'}
                </p>
              </div>
            )}

            {plotType === 'rate' && (
              <div className="space-y-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {lang === 'zh' ? '倍率阶梯标注' : 'Rate Stage Guides'}
                </h3>
                <ToggleRow
                  label={lang === 'zh' ? '显示顶部倍率文字标注' : 'Show Rate Labels'}
                  checked={algo.rateShowLabels}
                  onChange={(v) => onChangeAlgo({ rateShowLabels: v })}
                />
                <ToggleRow
                  label={lang === 'zh' ? '显示阶梯竖向分隔虚线' : 'Show Stage Dividers'}
                  checked={algo.rateShowDividers}
                  onChange={(v) => onChangeAlgo({ rateShowDividers: v })}
                />
              </div>
            )}

            {plotType === 'cv' && (
              <div className="space-y-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {lang === 'zh' ? 'CV 辅助参考' : 'CV Guides'}
                </h3>
                <ToggleRow
                  label={lang === 'zh' ? '显示 I = 0 水平虚线' : 'Show Zero Current Line'}
                  checked={algo.cvShowZeroLine}
                  onChange={(v) => onChangeAlgo({ cvShowZeroLine: v })}
                />
                <ToggleRow
                  label={lang === 'zh' ? '显示扫描方向箭头' : 'Show Scan Direction Arrow'}
                  checked={algo.cvShowScanArrow}
                  onChange={(v) => onChangeAlgo({ cvShowScanArrow: v })}
                />
                <ToggleRow
                  label={lang === 'zh' ? '显示动力学 b 值拟合插图' : 'Show b-Value Kinetics Inset'}
                  checked={algo.cvShowBValueInset}
                  onChange={(v) => onChangeAlgo({ cvShowBValueInset: v })}
                />
                <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-2.5 border border-slate-100 leading-relaxed">
                  {lang === 'zh'
                    ? '当存在 ≥3 条不同扫速曲线时，自动对 log(|i_p|) vs. log(v) 做线性回归并标注 b 值与 R²。'
                    : 'Auto-fits log(|i_p|) vs. log(v) when ≥3 scan rates are visible.'}
                </p>
              </div>
            )}

            {plotType === 'symmetric' && (
              <div className="space-y-3">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {lang === 'zh' ? '对称电池双局部放大插图' : 'Symmetric Cell Insets'}
                </h3>
                <ToggleRow
                  label={lang === 'zh' ? '显示 V = 0 水平虚线' : 'Show Zero Voltage Line'}
                  checked={algo.symShowZeroLine}
                  onChange={(v) => onChangeAlgo({ symShowZeroLine: v })}
                />
                <ToggleRow
                  label={lang === 'zh' ? '显示顶部并排双放大插图' : 'Show Dual Zoom Insets'}
                  checked={algo.symShowInsets}
                  onChange={(v) => onChangeAlgo({ symShowInsets: v })}
                />
                {algo.symShowInsets && (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <NumberField
                        label={lang === 'zh' ? '插图1起点 (h)' : 'Inset 1 Start (h)'}
                        value={algo.symInset1StartH}
                        min={0}
                        max={2000}
                        onChange={(v) => onChangeAlgo({ symInset1StartH: v })}
                      />
                      <NumberField
                        label={lang === 'zh' ? '插图2起点 (h)' : 'Inset 2 Start (h)'}
                        value={algo.symInset2StartH}
                        min={0}
                        max={2000}
                        onChange={(v) => onChangeAlgo({ symInset2StartH: v })}
                      />
                    </div>
                    <SliderRow
                      label={lang === 'zh' ? '局部放大窗宽' : 'Zoom Window Width'}
                      valueLabel={`${algo.symInsetSpanH} h`}
                      min={2}
                      max={60}
                      step={2}
                      value={algo.symInsetSpanH}
                      onChange={(v) => onChangeAlgo({ symInsetSpanH: v })}
                    />
                  </div>
                )}
                <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-2.5 border border-slate-100 leading-relaxed">
                  {lang === 'zh'
                    ? '主图保留高频方波上下包络线不失真，顶部双插图用原始未降采样点集展示早期与后期成核/沉积剥离波形。'
                    : 'Main plot preserves envelope extrema; dual insets render full-resolution waveforms.'}
                </p>
              </div>
            )}

            {plotType === 'gcd' && (
              <div className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-3 border border-slate-100 leading-relaxed">
                {lang === 'zh'
                  ? '恒流充放电曲线的充电与放电支路已自动分离为独立矢量路径，杜绝终点串线。可在左侧勾选需要对比的圈号。'
                  : 'Charge and discharge branches are rendered as independent SVG paths.'}
              </div>
            )}
          </div>
        )}

        {/* === 期刊排版 === */}
        {tab === 'style' && (
          <div className="space-y-4">
            <section>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                {lang === 'zh' ? '顶刊排版规范预设' : 'Journal Presets'}
              </h3>
              <div className="grid grid-cols-2 gap-1.5">
                {JOURNAL_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onApplyPreset(p.id)}
                    className={`p-2 rounded-lg border text-left cursor-pointer transition-all ${
                      style.presetId === p.id
                        ? 'border-blue-500 bg-blue-50/70 text-blue-900'
                        : 'border-slate-200 hover:border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-[11px]">{p.name}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {lang === 'zh' ? p.subtitleZh : p.subtitleEn}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="pt-3 border-t border-slate-100">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                {lang === 'zh' ? '科研色板' : 'Color Palette'}
              </h3>
              <div className="space-y-1.5">
                {Object.values(PALETTES).map((pal) => (
                  <button
                    key={pal.id}
                    type="button"
                    onClick={() => onApplyPalette(pal.id)}
                    className={`w-full px-2.5 py-1.5 rounded-lg border flex items-center justify-between cursor-pointer transition-all ${
                      style.paletteId === pal.id
                        ? 'border-blue-500 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <span className="text-[11px] font-medium text-slate-700">
                      {lang === 'zh' ? pal.nameZh : pal.nameEn}
                    </span>
                    <div className="flex gap-0.5">
                      {pal.colors.slice(0, 6).map((c) => (
                        <span
                          key={c}
                          className="w-2.5 h-2.5 rounded-xs"
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="pt-3 border-t border-slate-100 space-y-2.5">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {lang === 'zh' ? '物理尺寸与字号' : 'Physical Size & Fonts'}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  label={lang === 'zh' ? '宽度 (mm)' : 'Width (mm)'}
                  value={style.widthMm}
                  min={50}
                  max={210}
                  onChange={(v) => onChangeStyle({ widthMm: v, presetId: 'custom' })}
                />
                <NumberField
                  label={lang === 'zh' ? '高度 (mm)' : 'Height (mm)'}
                  value={style.heightMm}
                  min={40}
                  max={180}
                  onChange={(v) => onChangeStyle({ heightMm: v, presetId: 'custom' })}
                />
              </div>

              <label className="block">
                <span className="text-[11px] text-slate-600">{lang === 'zh' ? '字体' : 'Font Family'}</span>
                <select
                  value={style.fontFamily}
                  onChange={(e) =>
                    onChangeStyle({
                      fontFamily: e.target.value as PlotStyleConfig['fontFamily'],
                      presetId: 'custom',
                    })
                  }
                  className="mt-0.5 w-full px-2 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-xs outline-none cursor-pointer"
                >
                  <option value="Arial">Arial (期刊主流)</option>
                  <option value="Helvetica">Helvetica</option>
                  <option value="Times New Roman">Times New Roman</option>
                </select>
              </label>

              <SliderRow
                label={lang === 'zh' ? '轴标题字号' : 'Axis Label Size'}
                valueLabel={`${style.axisLabelSizePt.toFixed(1)} pt`}
                min={6}
                max={14}
                step={0.5}
                value={style.axisLabelSizePt}
                onChange={(v) => onChangeStyle({ axisLabelSizePt: v, presetId: 'custom' })}
              />
              <SliderRow
                label={lang === 'zh' ? '刻度字号' : 'Tick Label Size'}
                valueLabel={`${style.tickLabelSizePt.toFixed(1)} pt`}
                min={5.5}
                max={12}
                step={0.5}
                value={style.tickLabelSizePt}
                onChange={(v) => onChangeStyle({ tickLabelSizePt: v, presetId: 'custom' })}
              />
              <SliderRow
                label={lang === 'zh' ? '边框线宽' : 'Frame Width'}
                valueLabel={`${style.frameLineWidthPt.toFixed(2)} pt`}
                min={0.5}
                max={1.5}
                step={0.05}
                value={style.frameLineWidthPt}
                onChange={(v) => onChangeStyle({ frameLineWidthPt: v, presetId: 'custom' })}
              />
            </section>

            <section className="pt-3 border-t border-slate-100 space-y-2">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeStyle({ boxStyle: style.boxStyle === 'full' ? 'half' : 'full' })}
                  className="py-1.5 px-2 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium cursor-pointer"
                >
                  {style.boxStyle === 'full'
                    ? lang === 'zh' ? '框型: 四面闭合' : 'Frame: Full Box'
                    : lang === 'zh' ? '框型: 半框 (L型)' : 'Frame: Half'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeStyle({ tickDirection: style.tickDirection === 'in' ? 'out' : 'in' })
                  }
                  className="py-1.5 px-2 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium cursor-pointer"
                >
                  {style.tickDirection === 'in'
                    ? lang === 'zh' ? '刻度: 朝内' : 'Ticks: Inward'
                    : lang === 'zh' ? '刻度: 朝外' : 'Ticks: Outward'}
                </button>
              </div>
              <ToggleRow
                label={lang === 'zh' ? '显示次刻度线 (Minor Ticks)' : 'Show Minor Ticks'}
                checked={style.showMinorTicks}
                onChange={(v) => onChangeStyle({ showMinorTicks: v })}
              />
              <ToggleRow
                label={lang === 'zh' ? '显示浅虚线网格' : 'Show Subtle Grid'}
                checked={style.showGrid}
                onChange={(v) => onChangeStyle({ showGrid: v })}
              />
              <ToggleRow
                label={lang === 'zh' ? '显示图例' : 'Show Legend'}
                checked={style.showLegend}
                onChange={(v) => onChangeStyle({ showLegend: v })}
              />
              <ToggleRow
                label={lang === 'zh' ? '图例外框' : 'Legend Border'}
                checked={style.legendFrame}
                onChange={(v) => onChangeStyle({ legendFrame: v })}
              />
            </section>

            <section className="pt-3 border-t border-slate-100 space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {lang === 'zh' ? '子图角标 (Panel Tag)' : 'Panel Tag'}
              </h3>
              <div className="flex flex-wrap gap-1">
                {['', 'a', 'b', 'c', '(a)', '(b)', '(c)'].map((tag) => {
                  const active = style.panelTag === tag;
                  return (
                    <button
                      key={tag || 'none'}
                      type="button"
                      onClick={() => onChangeStyle({ panelTag: tag })}
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer transition-all ${
                        active
                          ? 'border-blue-500 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {tag || (lang === 'zh' ? '无' : 'None')}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                maxLength={8}
                placeholder={lang === 'zh' ? '自定义角标，如 d 或 Fig.1a' : 'Custom tag, e.g. d'}
                value={style.panelTag}
                onChange={(e) => onChangeStyle({ panelTag: e.target.value })}
                className="w-full px-2 py-1 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs font-mono outline-none"
              />
            </section>
          </div>
        )}

        {/* === 坐标与标注 === */}
        {tab === 'axes' && (
          <div className="space-y-4">
            {hasVoltageAxis && (
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 block">
                  {lang === 'zh' ? '快捷切换参比电极' : 'Quick Reference Switch'}
                </span>
                <select
                  aria-label={lang === 'zh' ? '参比电极' : 'Reference Electrode'}
                  value={algo.referenceElectrode}
                  onChange={(e) => onChangeReference(e.target.value as ReferenceElectrodeId)}
                  className="w-full px-2 py-1.5 rounded-md border border-slate-200 bg-white text-xs outline-none cursor-pointer focus:border-blue-500"
                >
                  {REFERENCE_ELECTRODES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {lang === 'zh' ? r.labelZh : r.labelEn}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <AxisEditor
              title={lang === 'zh' ? 'X 轴' : 'X Axis'}
              axis={style.xAxis}
              lang={lang}
              onChange={(patch) => updateAxis('xAxis', patch)}
            />
            <AxisEditor
              title={lang === 'zh' ? '左 Y 轴' : 'Left Y Axis'}
              axis={style.yAxis}
              lang={lang}
              onChange={(patch) => updateAxis('yAxis', patch)}
            />
            {plotType === 'cycling' && algo.cyclingShowCE && (
              <AxisEditor
                title={lang === 'zh' ? '右 Y2 轴 (库伦效率)' : 'Right Y2 Axis (CE)'}
                axis={style.y2Axis}
                lang={lang}
                onChange={(patch) => updateAxis('y2Axis', patch)}
              />
            )}
            <section className="space-y-2.5 pt-2 border-t border-slate-100">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {lang === 'zh' ? '主刻度密度' : 'Tick Density'}
              </h3>
              <SliderRow
                label={lang === 'zh' ? 'X 轴主刻度数' : 'X Major Ticks'}
                valueLabel={`${style.xTickCount}`}
                min={3}
                max={8}
                step={1}
                value={style.xTickCount}
                onChange={(v) => onChangeStyle({ xTickCount: v })}
              />
              <SliderRow
                label={lang === 'zh' ? 'Y 轴主刻度数' : 'Y Major Ticks'}
                valueLabel={`${style.yTickCount}`}
                min={3}
                max={8}
                step={1}
                value={style.yTickCount}
                onChange={(v) => onChangeStyle({ yTickCount: v })}
              />
            </section>
            <p className="text-[11px] text-slate-500 bg-slate-50 rounded-lg p-2.5 border border-slate-100 leading-relaxed">
              {lang === 'zh'
                ? '上下标语法：输入 mAh g^-1 或 Li^+ 自动渲染为上标，输入 R_ct 或 H_2O 自动渲染为下标。留空范围即自动匹配最佳刻度。'
                : 'Syntax: g^-1 or Li^+ for superscript, R_ct for subscript. Leave min/max blank for auto ticks.'}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 py-0.5 cursor-pointer select-none">
      <span className="text-[11px] text-slate-700">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`w-8 h-4.5 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
          checked ? 'bg-blue-600' : 'bg-slate-300'
        }`}
      >
        <div
          className={`w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-3.5' : 'translate-x-0'
          }`}
        />
      </button>
    </label>
  );
}

function SliderRow({
  label,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] text-slate-600">{label}</span>
        <span className="text-[11px] font-mono font-medium text-blue-700">{valueLabel}</span>
      </div>
      <input
        type="range"
        className="w-full vp-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-slate-600">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && n >= min && n <= max) onChange(n);
        }}
        className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs font-mono outline-none"
      />
    </label>
  );
}

function AxisEditor({
  title,
  axis,
  lang,
  onChange,
}: {
  title: string;
  axis: AxisConfig;
  lang: UiLang;
  onChange: (patch: Partial<AxisConfig>) => void;
}) {
  return (
    <section className="space-y-2 pb-3 border-b border-slate-100 last:border-b-0">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
      <label className="block">
        <span className="text-[10px] text-slate-500">{lang === 'zh' ? '标题' : 'Label'}</span>
        <input
          type="text"
          value={axis.label}
          onChange={(e) => onChange({ label: e.target.value })}
          className="mt-0.5 w-full px-2 py-1.5 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs outline-none"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[10px] text-slate-500">{lang === 'zh' ? '最小值 (自动)' : 'Min (Auto)'}</span>
          <input
            type="number"
            placeholder="Auto"
            value={axis.min ?? ''}
            onChange={(e) => onChange({ min: e.target.value === '' ? null : Number(e.target.value) })}
            className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs font-mono outline-none"
          />
        </label>
        <label className="block">
          <span className="text-[10px] text-slate-500">{lang === 'zh' ? '最大值 (自动)' : 'Max (Auto)'}</span>
          <input
            type="number"
            placeholder="Auto"
            value={axis.max ?? ''}
            onChange={(e) => onChange({ max: e.target.value === '' ? null : Number(e.target.value) })}
            className="mt-0.5 w-full px-2 py-1 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-500 text-xs font-mono outline-none"
          />
        </label>
      </div>
    </section>
  );
}
