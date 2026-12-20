import type {
  AlgoConfig,
  AxisConfig,
  JournalPresetId,
  PaletteId,
  PlotStyleConfig,
  PlotType,
} from '../types/electrochem';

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
  eisLockEqualAspect: true,
  eisShowInset: true,
  eisInvertZim: false,
};

export const PLOT_TABS: { id: PlotType; labelZh: string; labelEn: string; shortDescZh: string }[] = [
  { id: 'cycling', labelZh: '循环 Cycling', labelEn: 'Cycling', shortDescZh: '双 Y 轴容量与库伦效率' },
  { id: 'gcd', labelZh: '充放电 GCD', labelEn: 'GCD', shortDescZh: '多圈恒流充放电曲线' },
  { id: 'dqdv', labelZh: 'dQ/dV', labelEn: 'dQ/dV', shortDescZh: '差分容量与平滑寻峰' },
  { id: 'rate', labelZh: '倍率 Rate', labelEn: 'Rate', shortDescZh: '多阶梯倍率性能与恢复' },
  { id: 'cv', labelZh: 'CV', labelEn: 'CV', shortDescZh: '循环伏安与峰电位差' },
  { id: 'eis', labelZh: 'EIS', labelEn: 'EIS', shortDescZh: '1:1 奈奎斯特与高频插图' },
];
