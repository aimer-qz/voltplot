export type PlotType = 'cycling' | 'gcd' | 'dqdv' | 'rate' | 'cv' | 'eis' | 'symmetric';

export type ReferenceElectrodeId = 'li' | 'na' | 'zn' | 'k' | 'rhe' | 'agcl' | 'sce' | 'full';

export type TimeUnit = 'h' | 'min' | 's';

export type UiLang = 'zh' | 'en';

export type ElectrodeMode = 'cathode' | 'anode';

export type ImportMode = 'append' | 'replace';

export type JournalPresetId = 'nature' | 'am' | 'jacs' | 'ees' | 'science' | 'custom';

export type PaletteId = 'npg' | 'aaas' | 'acs' | 'okabe-ito' | 'morandi' | 'classic';

export type LineStyle = 'solid' | 'dashed' | 'dotted' | 'dashdot';

export type MarkerShape =
  | 'none'
  | 'circle'
  | 'square'
  | 'triangle'
  | 'diamond'
  | 'circle-open'
  | 'square-open';

export type InstrumentGuess = 'neware' | 'land' | 'chi' | 'biologic' | 'generic';

export type VoltageUnit = 'V' | 'mV';
export type CapacityUnit = 'mAh/g' | 'Ah/g' | 'mAh' | 'Ah' | 'uAh';
export type CurrentUnit = 'A/g' | 'mA/g' | 'mA/cm2' | 'A' | 'mA' | 'uA';
export type ImpedanceUnit = 'ohm' | 'kohm' | 'mohm';

export interface ImportUnitConfig {
  voltage: VoltageUnit;
  capacity: CapacityUnit;
  current: CurrentUnit;
  impedance: ImpedanceUnit;
  time: TimeUnit;
  massMg: number | null;
}

export interface RawTableData {
  fileName: string;
  headers: string[];
  rows: (string | number)[][];
  detectedEncoding: string;
  skippedHeaderLines: number;
  instrumentGuess: InstrumentGuess;
  sheetNames?: string[];
  activeSheet?: string;
  /** 独立单位子行（若存在），供单位嗅探引擎识别 */
  columnUnits?: string[];
  /** 被跳过的前导元信息文本（供提取扫速、活性物质质量等） */
  preambleText?: string;
  /** 0-based 非空行表头位置，支持手动切换抬头行 */
  headerRowIndex?: number;
  /** 前 30 行原始拆分文本预览，供弹窗切换抬头行 */
  allRawLines?: string[][];
  /** 保留原始工作表二维文本供列映射切换抬头行或 Sheet */
  rawFile?: File;
}

export interface ColumnMapping {
  cycle: number | null;
  voltage: number | null;
  current: number | null;
  time: number | null;
  chargeCap: number | null;
  dischargeCap: number | null;
  capacity: number | null;
  ce: number | null;
  step: number | null;
  zRe: number | null;
  zIm: number | null;
  rateLabel: number | null;
  scanRate: number | null;
  freq: number | null;
}

export interface AutoMappingResult {
  mapping: ColumnMapping;
  instrumentGuess: InstrumentGuess;
  confidence: 'high' | 'medium' | 'low';
  missingRequired: string[];
  invertZimSuggested: boolean;
  detectedUnits: ImportUnitConfig;
  needsMassForCapacity: boolean;
}

export interface SeriesStyle {
  id: string;
  name: string;
  visible: boolean;
  color: string;
  lineStyle: LineStyle;
  lineWidthPt: number;
  marker: MarkerShape;
  markerSizePt: number;
  markerEvery: number;
}

export interface AxisConfig {
  label: string;
  min: number | null;
  max: number | null;
}

export interface PlotStyleConfig {
  presetId: JournalPresetId;
  paletteId: PaletteId;
  widthMm: number;
  heightMm: number;
  fontFamily: 'Arial' | 'Helvetica' | 'Times New Roman';
  axisLabelSizePt: number;
  tickLabelSizePt: number;
  legendSizePt: number;
  frameLineWidthPt: number;
  defaultLineWidthPt: number;
  defaultMarkerSizePt: number;
  boxStyle: 'full' | 'half';
  tickDirection: 'in' | 'out';
  showMinorTicks: boolean;
  showGrid: boolean;
  showLegend: boolean;
  legendFrame: boolean;
  /** 图例左上角相对绘图区的归一化位置 (0..1) */
  legendPos: { xFrac: number; yFrac: number };
  /** 学术子图角标，如 'a' 或 '(a)'，留空不显示 */
  panelTag: string;
  /** X 轴目标主刻度数 (3–8) */
  xTickCount: number;
  /** Y 轴目标主刻度数 (3–8) */
  yTickCount: number;
  xAxis: AxisConfig;
  yAxis: AxisConfig;
  y2Axis: AxisConfig;
}

export interface AlgoConfig {
  electrodeMode: ElectrodeMode;
  referenceElectrode: ReferenceElectrodeId;
  /** 原始文件活性物质质量 (mg)；若为空则不做重算缩放 */
  originalMassMg: number | null;
  /** 目标活性物质质量 (mg)；与 originalMassMg 同时存在时按比例重算比容量 */
  activeMassMg: number | null;
  cyclingShowCharge: boolean;
  cyclingShowDischarge: boolean;
  cyclingShowCE: boolean;
  /** GCD 与 dQ/dV 选中的圈号列表 */
  selectedCycles: number[];
  dqdvVoltageStepMv: number;
  dqdvSmoothWindow: number;
  dqdvPolyOrder: 2 | 3;
  dqdvShowPeaks: boolean;
  rateShowLabels: boolean;
  rateShowDividers: boolean;
  cvShowZeroLine: boolean;
  cvShowScanArrow: boolean;
  cvShowBValueInset: boolean;
  eisLockEqualAspect: boolean;
  eisShowInset: boolean;
  eisInvertZim: boolean;
  symShowZeroLine: boolean;
  symShowInsets: boolean;
  symInset1StartH: number;
  symInset2StartH: number;
  symInsetSpanH: number;
}

// ==================== 各图型标准化数据结构 ====================

export interface Point2D {
  x: number;
  y: number;
}

export interface CyclingPoint {
  cycle: number;
  chargeCap: number;
  dischargeCap: number;
  ce: number; // %（缺失时为 NaN）
  /** 是否同时拥有独立的充/放电容量列（用于区分单列缺测与真实 100% CE） */
  hasSeparateCaps?: boolean;
}

export interface CyclingSeries {
  id: string;
  name: string;
  points: CyclingPoint[];
}

export interface CyclingDataset {
  sourceName: string;
  isDemo: boolean;
  series: CyclingSeries[];
}

export interface GcdCycleData {
  cycle: number;
  /** 充电支路: x = 比容量 (mAh g⁻¹), y = 电压 (V) */
  charge: Point2D[];
  /** 放电支路: x = 比容量 (mAh g⁻¹), y = 电压 (V) */
  discharge: Point2D[];
}

export interface GcdDataset {
  sourceName: string;
  isDemo: boolean;
  sampleName: string;
  cycles: GcdCycleData[];
}

export interface RateStage {
  label: string;
  startCycle: number;
  endCycle: number;
}

export interface RatePoint {
  cycle: number;
  dischargeCap: number;
  chargeCap: number;
  ce: number;
  stageLabel: string;
}

export interface RateSeries {
  id: string;
  name: string;
  points: RatePoint[];
}

export interface RateDataset {
  sourceName: string;
  isDemo: boolean;
  stages: RateStage[];
  series: RateSeries[];
}

export interface CvSeries {
  id: string;
  name: string;
  scanRateMvS: number;
  points: Point2D[]; // x = Voltage (V), y = Current density (A g⁻¹ or mA cm⁻²)
}

export interface CvDataset {
  sourceName: string;
  isDemo: boolean;
  yUnitLabel: string;
  series: CvSeries[];
}

export interface EisPoint {
  zRe: number;
  zImNeg: number; // -Z'' (Ω), 正值代表容抗半圆在第一象限
  freqHz?: number;
}

export interface EisSeries {
  id: string;
  name: string;
  points: EisPoint[];
}

export interface EisDataset {
  sourceName: string;
  isDemo: boolean;
  series: EisSeries[];
}

export interface SymmetricPoint {
  timeH: number;
  voltageV: number;
}

export interface SymmetricSeries {
  id: string;
  name: string;
  currentDensityLabel?: string;
  points: SymmetricPoint[];
}

export interface SymmetricDataset {
  sourceName: string;
  isDemo: boolean;
  series: SymmetricSeries[];
}

export interface CvBValueFit {
  polarity: 'ox' | 'red';
  b: number;
  intercept: number;
  r2: number;
  points: { logV: number; logI: number; scanRateMvS: number; peakCurrent: number }[];
}

// ==================== dQ/dV 计算结果 ====================

export interface DqDvPeak {
  voltage: number;
  intensity: number;
  polarity: 'positive' | 'negative';
}

export interface DqDvCycleResult {
  cycle: number;
  chargeCurve: Point2D[]; // x = V, y = dQ/dV (>0)
  dischargeCurve: Point2D[]; // x = V, y = dQ/dV (<0)
  oxPeak: DqDvPeak | null;
  redPeak: DqDvPeak | null;
  polarizationMv: number | null;
}

// ==================== 关键电化学指标摘要 ====================

export interface MetricItem {
  label: string;
  value: string;
  sub?: string;
  color?: string;
}

export interface MetricsSummary {
  title: string;
  note?: string;
  items: MetricItem[];
  markdown: string;
}

export interface RenderedSvgResult {
  svg: string;
  widthPx: number;
  heightPx: number;
  plotRect: { x: number; y: number; width: number; height: number };
  legendRect: { x: number; y: number; width: number; height: number } | null;
  warning?: string;
}
