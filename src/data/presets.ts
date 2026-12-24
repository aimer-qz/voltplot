import type {
  AlgoConfig,
  AxisConfig,
  JournalPresetId,
  PaletteId,
  PlotStyleConfig,
  PlotType,
  ReferenceElectrodeId,
} from '../types/electrochem';

export interface ReferenceElectrodeOption {
  id: ReferenceElectrodeId;
  labelZh: string;
  labelEn: string;
  axisLabel: string;
}

export const REFERENCE_ELECTRODES: ReferenceElectrodeOption[] = [
  { id: 'li', labelZh: 'Li / Li⁺ (锂电)', labelEn: 'Li / Li⁺', axisLabel: 'Voltage (V vs. Li/Li^+)' },
  { id: 'zn', labelZh: 'Zn / Zn²⁺ (水系锌电)', labelEn: 'Zn / Zn²⁺', axisLabel: 'Voltage (V vs. Zn/Zn^2+)' },
  { id: 'na', labelZh: 'Na / Na⁺ (钠电)', labelEn: 'Na / Na⁺', axisLabel: 'Voltage (V vs. Na/Na^+)' },
  { id: 'k', labelZh: 'K / K⁺ (钾电)', labelEn: 'K / K⁺', axisLabel: 'Voltage (V vs. K/K^+)' },
  { id: 'rhe', labelZh: 'RHE (电催化)', labelEn: 'RHE', axisLabel: 'Potential (V vs. RHE)' },
  { id: 'agcl', labelZh: 'Ag / AgCl', labelEn: 'Ag / AgCl', axisLabel: 'Potential (V vs. Ag/AgCl)' },
  { id: 'sce', labelZh: 'SCE (甘汞电极)', labelEn: 'SCE', axisLabel: 'Potential (V vs. SCE)' },
  { id: 'full', labelZh: '全电池 / 对称电池 (V)', labelEn: 'Full / Sym. Cell (V)', axisLabel: 'Voltage (V)' },
];

export function getVoltageAxisLabel(ref: ReferenceElectrodeId, isSymmetric = false): string {
  if (isSymmetric) {
    if (ref === 'full') return 'Voltage (V)';
    const pair = ref === 'zn' ? 'Zn/Zn^2+' : ref === 'na' ? 'Na/Na^+' : ref === 'k' ? 'K/K^+' : ref === 'li' ? 'Li/Li^+' : null;
    return pair ? `Voltage (V vs. ${pair})` : 'Voltage (V)';
  }
  return REFERENCE_ELECTRODES.find((r) => r.id === ref)?.axisLabel ?? 'Voltage (V vs. Li/Li^+)';
}

export interface PalettePreset {
  id: PaletteId;
  nameZh: string;
  nameEn: string;
  colors: string[];
}

export interface JournalPreset {
  id: Exclude<JournalPresetId, 'custom'>;
  name: string;
  subtitleZh: string;
  subtitleEn: string;
  widthMm: number;
  heightMm: number;
  fontFamily: 'Arial' | 'Helvetica' | 'Times New Roman';
  axisLabelSizePt: number;
  tickLabelSizePt: number;
  legendSizePt: number;
  frameLineWidthPt: number;
  defaultLineWidthPt: number;
  defaultMarkerSizePt: number;
  paletteId: PaletteId;
  boxStyle: 'full' | 'half';
  tickDirection: 'in' | 'out';
  showMinorTicks: boolean;
}

export const PALETTES: Record<PaletteId, PalettePreset> = {
  npg: {
    id: 'npg',
    nameZh: 'NPG (Nature)',
    nameEn: 'NPG (Nature)',
    colors: ['#E64B35', '#4DBBD5', '#00A087', '#3C5488', '#F39B7F', '#8491B4', '#91D1C2', '#DC0000'],
  },
  aaas: {
    id: 'aaas',
    nameZh: 'AAAS (Science)',
    nameEn: 'AAAS (Science)',
    colors: ['#3B4992', '#EE0000', '#008B45', '#631879', '#008280', '#BB0021', '#5F559B', '#A20056'],
  },
  acs: {
    id: 'acs',
    nameZh: 'ACS (JACS)',
    nameEn: 'ACS (JACS)',
    colors: ['#1F4E79', '#C0392B', '#1E8449', '#D68910', '#6C3483', '#117A65', '#2E86C1', '#7F8C8D'],
  },
  'okabe-ito': {
    id: 'okabe-ito',
    nameZh: 'Okabe-Ito (色盲友好)',
    nameEn: 'Okabe-Ito (Colorblind)',
    colors: ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#000000', '#F0E442'],
  },
  morandi: {
    id: 'morandi',
    nameZh: '莫兰迪学术',
    nameEn: 'Morandi Academic',
    colors: ['#4A6FA5', '#C06C62', '#5F9389', '#8E74A3', '#C99B63', '#6E8594', '#A67C6F', '#4E5D6C'],
  },
  classic: {
    id: 'classic',
    nameZh: '经典高对比',
    nameEn: 'Classic Contrast',
    colors: ['#D62728', '#1F77B4', '#2CA02C', '#FF7F0E', '#9467BD', '#17BECF', '#8C564B', '#333333'],
  },
};

export const JOURNAL_PRESETS: JournalPreset[] = [
  {
    id: 'nature',
    name: 'Nature',
    subtitleZh: '单栏 · 89 × 66 mm',
    subtitleEn: 'Single Col · 89 × 66 mm',
    widthMm: 89,
    heightMm: 66,
    fontFamily: 'Arial',
    axisLabelSizePt: 8,
    tickLabelSizePt: 7,
    legendSizePt: 6.8,
    frameLineWidthPt: 0.75,
    defaultLineWidthPt: 1.2,
    defaultMarkerSizePt: 2.3,
    paletteId: 'npg',
    boxStyle: 'full',
    tickDirection: 'in',
    showMinorTicks: true,
  },
  {
    id: 'am',
    name: 'Adv. Mater.',
    subtitleZh: '单栏 · 83 × 62 mm',
    subtitleEn: 'Single Col · 83 × 62 mm',
    widthMm: 83,
    heightMm: 62,
    fontFamily: 'Arial',
    axisLabelSizePt: 9,
    tickLabelSizePt: 7.5,
    legendSizePt: 7,
    frameLineWidthPt: 0.8,
    defaultLineWidthPt: 1.35,
    defaultMarkerSizePt: 2.5,
    paletteId: 'classic',
    boxStyle: 'full',
    tickDirection: 'in',
    showMinorTicks: true,
  },
  {
    id: 'jacs',
    name: 'JACS (ACS)',
    subtitleZh: '单栏 · 84 × 63 mm',
    subtitleEn: 'Single Col · 84 × 63 mm',
    widthMm: 84,
    heightMm: 63,
    fontFamily: 'Helvetica',
    axisLabelSizePt: 8.5,
    tickLabelSizePt: 7.5,
    legendSizePt: 7,
    frameLineWidthPt: 0.8,
    defaultLineWidthPt: 1.3,
    defaultMarkerSizePt: 2.4,
    paletteId: 'acs',
    boxStyle: 'full',
    tickDirection: 'in',
    showMinorTicks: true,
  },
  {
    id: 'ees',
    name: 'EES (RSC)',
    subtitleZh: '单栏 · 83 × 62 mm',
    subtitleEn: 'Single Col · 83 × 62 mm',
    widthMm: 83,
    heightMm: 62,
    fontFamily: 'Arial',
    axisLabelSizePt: 8.5,
    tickLabelSizePt: 7.5,
    legendSizePt: 6.8,
    frameLineWidthPt: 0.75,
    defaultLineWidthPt: 1.25,
    defaultMarkerSizePt: 2.3,
    paletteId: 'okabe-ito',
    boxStyle: 'full',
    tickDirection: 'in',
    showMinorTicks: true,
  },
  {
    id: 'science',
    name: 'Science',
    subtitleZh: '双栏紧凑 · 114 × 76 mm',
    subtitleEn: 'Compact 2-Col · 114 × 76 mm',
    widthMm: 114,
    heightMm: 76,
    fontFamily: 'Helvetica',
    axisLabelSizePt: 9,
    tickLabelSizePt: 8,
    legendSizePt: 7.5,
    frameLineWidthPt: 0.8,
    defaultLineWidthPt: 1.4,
    defaultMarkerSizePt: 2.6,
    paletteId: 'aaas',
    boxStyle: 'full',
    tickDirection: 'in',
    showMinorTicks: true,
  },
];

export const DEFAULT_AXES_BY_PLOT: Record<
  PlotType,
  { xAxis: AxisConfig; yAxis: AxisConfig; y2Axis: AxisConfig; legendPos: { xFrac: number; yFrac: number } }
> = {
  cycling: {
    xAxis: { label: 'Cycle Number', min: 0, max: null },
    yAxis: { label: 'Specific Capacity (mAh g^-1)', min: 0, max: null },
    y2Axis: { label: 'Coulombic Efficiency (%)', min: 0, max: 110 },
    legendPos: { xFrac: 0.04, yFrac: 0.62 },
  },
  gcd: {
    xAxis: { label: 'Specific Capacity (mAh g^-1)', min: 0, max: null },
    yAxis: { label: 'Voltage (V vs. Li/Li^+)', min: null, max: null },
    y2Axis: { label: '', min: null, max: null },
    legendPos: { xFrac: 0.72, yFrac: 0.05 },
  },
  dqdv: {
    xAxis: { label: 'Voltage (V vs. Li/Li^+)', min: null, max: null },
    yAxis: { label: 'dQ/dV (mAh g^-1 V^-1)', min: null, max: null },
    y2Axis: { label: '', min: null, max: null },
    legendPos: { xFrac: 0.04, yFrac: 0.05 },
  },
  rate: {
    xAxis: { label: 'Cycle Number', min: 0, max: null },
    yAxis: { label: 'Specific Capacity (mAh g^-1)', min: 0, max: null },
    y2Axis: { label: '', min: null, max: null },
    legendPos: { xFrac: 0.04, yFrac: 0.06 },
  },
  cv: {
    xAxis: { label: 'Voltage (V vs. Li/Li^+)', min: null, max: null },
    yAxis: { label: 'Current Density (A g^-1)', min: null, max: null },
    y2Axis: { label: '', min: null, max: null },
    legendPos: { xFrac: 0.04, yFrac: 0.05 },
  },
  eis: {
    xAxis: { label: "Z' (Ω)", min: 0, max: null },
    yAxis: { label: "-Z'' (Ω)", min: 0, max: null },
    y2Axis: { label: '', min: null, max: null },
    legendPos: { xFrac: 0.04, yFrac: 0.05 },
  },
  symmetric: {
    xAxis: { label: 'Time (h)', min: 0, max: null },
    yAxis: { label: 'Voltage (V)', min: null, max: null },
    y2Axis: { label: '', min: null, max: null },
    legendPos: { xFrac: 0.03, yFrac: 0.81 },
  },
};

export function createDefaultStyleConfig(
  plotType: PlotType,
  presetId: Exclude<JournalPresetId, 'custom'> = 'nature'
): PlotStyleConfig {
  const preset = JOURNAL_PRESETS.find((p) => p.id === presetId) ?? JOURNAL_PRESETS[0];
  const axes = DEFAULT_AXES_BY_PLOT[plotType];
  return {
    presetId: preset.id,
    paletteId: preset.paletteId,
    widthMm: preset.widthMm,
    heightMm: preset.heightMm,
    fontFamily: preset.fontFamily,
    axisLabelSizePt: preset.axisLabelSizePt,
    tickLabelSizePt: preset.tickLabelSizePt,
    legendSizePt: preset.legendSizePt,
    frameLineWidthPt: preset.frameLineWidthPt,
    defaultLineWidthPt: preset.defaultLineWidthPt,
    defaultMarkerSizePt: preset.defaultMarkerSizePt,
    boxStyle: preset.boxStyle,
    tickDirection: preset.tickDirection,
    showMinorTicks: preset.showMinorTicks,
    showGrid: false,
    showLegend: true,
    legendFrame: false,
    legendPos: { ...axes.legendPos },
    panelTag: '',
    xTickCount: 5,
    yTickCount: 5,
    xAxis: { ...axes.xAxis },
    yAxis: { ...axes.yAxis },
    y2Axis: { ...axes.y2Axis },
  };
}

export function applyJournalPresetToStyle(
  current: PlotStyleConfig,
  presetId: Exclude<JournalPresetId, 'custom'>
): PlotStyleConfig {
  const preset = JOURNAL_PRESETS.find((p) => p.id === presetId) ?? JOURNAL_PRESETS[0];
  return {
    ...current,
    presetId: preset.id,
    paletteId: preset.paletteId,
    widthMm: preset.widthMm,
    heightMm: preset.heightMm,
    fontFamily: preset.fontFamily,
    axisLabelSizePt: preset.axisLabelSizePt,
    tickLabelSizePt: preset.tickLabelSizePt,
    legendSizePt: preset.legendSizePt,
    frameLineWidthPt: preset.frameLineWidthPt,
    defaultLineWidthPt: preset.defaultLineWidthPt,
    defaultMarkerSizePt: preset.defaultMarkerSizePt,
    boxStyle: preset.boxStyle,
    tickDirection: preset.tickDirection,
    showMinorTicks: preset.showMinorTicks,
  };
}

export const DEFAULT_ALGO_CONFIG: AlgoConfig = {
  electrodeMode: 'cathode',
  referenceElectrode: 'li',
  originalMassMg: null,
  activeMassMg: null,
  cyclingShowCharge: false,
  cyclingShowDischarge: true,
  cyclingShowCE: true,
  selectedCycles: [1, 2, 50, 100, 200],
  dqdvVoltageStepMv: 5,
  dqdvSmoothWindow: 15,
  dqdvPolyOrder: 2,
  dqdvShowPeaks: true,
  rateShowLabels: true,
  rateShowDividers: true,
  cvShowZeroLine: true,
  cvShowScanArrow: true,
  cvShowBValueInset: true,
  eisLockEqualAspect: true,
  eisShowInset: true,
  eisInvertZim: false,
  symShowZeroLine: true,
  symShowInsets: true,
  symInset1StartH: 40,
  symInset2StartH: 500,
  symInsetSpanH: 10,
};

export const PLOT_TABS: {
  id: PlotType;
  labelZh: string;
  labelEn: string;
  shortDescZh: string;
  guideZh: string;
  guideEn: string;
}[] = [
  {
    id: 'cycling',
    labelZh: '循环 Cycling',
    labelEn: 'Cycling',
    shortDescZh: '双 Y 轴容量与库伦效率',
    guideZh: '看电池用得久不久：左轴是每圈比容量（衰减越慢越好），右轴是库伦效率 CE（越接近 100% 越可逆）。',
    guideEn: 'Tracks capacity retention (left Y) and coulombic efficiency (right Y) over cycles.',
  },
  {
    id: 'gcd',
    labelZh: '充放电 GCD',
    labelEn: 'GCD',
    shortDescZh: '多圈恒流充放电曲线',
    guideZh: '看充放电电压平台和极化演变：曲线越长容量越高，充放电平台间距越大说明极化越严重。',
    guideEn: 'Shows charge/discharge voltage plateaus and capacity evolution across cycles.',
  },
  {
    id: 'dqdv',
    labelZh: 'dQ/dV',
    labelEn: 'dQ/dV',
    shortDescZh: '差分容量与平滑寻峰',
    guideZh: '把平缓的充放电平台求导变成尖峰（微分容量），用来抓相变电位和极化偏移 ΔE（ΔE 越小通常可逆性越好）。',
    guideEn: 'Differential capacity turns GCD plateaus into sharp redox peaks to track phase transitions and polarization ΔE.',
  },
  {
    id: 'rate',
    labelZh: '倍率 Rate',
    labelEn: 'Rate',
    shortDescZh: '多阶梯倍率性能与恢复',
    guideZh: '看大电流快充放抗不抗打：从 0.1 C 逐级升到高倍率，再回到 0.1 C 看容量恢复率。',
    guideEn: 'Evaluates capacity retention under stepwise C-rates and recovery upon returning to low rate.',
  },
  {
    id: 'cv',
    labelZh: 'CV',
    labelEn: 'CV',
    shortDescZh: '循环伏安与峰电位差',
    guideZh: '扫描电位看氧化还原峰与极化差 ΔEp；多扫速下还能拟合 b 值（b≈0.5 偏扩散控制，b≈1.0 偏电容控制）。',
    guideEn: 'Cyclic voltammetry reveals redox peaks, ΔEp, and multi-rate b-value kinetics (0.5 diffusion, 1.0 capacitive).',
  },
  {
    id: 'eis',
    labelZh: 'EIS',
    labelEn: 'EIS',
    shortDescZh: '1:1 奈奎斯特与高频插图',
    guideZh: '看内阻和界面传荷：严格 1:1 比例尺下高频起点是 Rs，半圆直径大致对应 Rct，低频斜线反映离子扩散。',
    guideEn: 'Nyquist plot with locked 1:1 scaling: intercept ~Rs, semicircle diameter ~Rct, low-freq. tail for diffusion.',
  },
  {
    id: 'symmetric',
    labelZh: '对称电池 V-t',
    labelEn: 'Sym. V-t',
    shortDescZh: 'Zn||Zn / Li||Li 过电位长循环与双局部放大',
    guideZh: '锌电/锂金属刚需：看恒流沉积剥离的过电位稳不稳定、能跑多少小时不软短路，顶部双插图对比前期与后期波形。',
    guideEn: 'Symmetric cell voltage-time stripping/plating stability with dual zoom-in insets to inspect early vs. late cycles.',
  },
];
