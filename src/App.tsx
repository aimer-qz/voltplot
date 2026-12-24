import { useCallback, useMemo, useState } from 'react';
import { ColumnMapperModal } from './components/ColumnMapperModal';
import { LeftPanel } from './components/LeftPanel';
import { PlotCanvas } from './components/PlotCanvas';
import { RightPanel } from './components/RightPanel';
import { TopBar } from './components/TopBar';
import {
  createDemoCvDataset,
  createDemoCyclingDataset,
  createDemoEisDataset,
  createDemoGcdDataset,
  createDemoRateDataset,
  createDemoSymmetricDataset,
  generateSampleCsvContent,
} from './data/demoDatasets';
import {
  applyJournalPresetToStyle,
  createDefaultStyleConfig,
  DEFAULT_ALGO_CONFIG,
  getVoltageAxisLabel,
  PALETTES,
  REFERENCE_ELECTRODES,
} from './data/presets';
import {
  computeActiveMetrics,
  computeCvBValue,
  computeDqDv,
  deriveCyclingDataset,
  getMassScaleFactor,
  scaleGcdDataset,
  scaleRateDataset,
} from './engine/electrochem';
import {
  copyHighResPngToClipboard,
  downloadHighResPng,
  downloadProcessedCsv,
  downloadSvg,
  downloadTextFile,
  exportThemeJson,
  importThemeJson,
} from './engine/exporter';
import {
  autoDetectMapping,
  buildCvFromTable,
  buildCyclingFromTable,
  buildEisFromTable,
  buildGcdFromTable,
  buildRateFromTable,
  buildSymmetricFromTable,
} from './engine/parsers';
import { parseFileInWorker } from './engine/workerParser';
import { DEFAULT_IMPORT_UNITS } from './engine/units';
import { renderPlotSvg } from './engine/svgRenderer';
import type {
  AlgoConfig,
  ColumnMapping,
  CvDataset,
  CyclingDataset,
  EisDataset,
  GcdDataset,
  ImportMode,
  ImportUnitConfig,
  JournalPresetId,
  MarkerShape,
  PaletteId,
  PlotStyleConfig,
  PlotType,
  RateDataset,
  RawTableData,
  ReferenceElectrodeId,
  SeriesStyle,
  SymmetricDataset,
  UiLang,
} from './types/electrochem';

const DEFAULT_MARKERS: MarkerShape[] = ['circle', 'square', 'triangle', 'diamond', 'circle-open'];

function formatCycleOrdinal(cycle: number): string {
  const mod100 = cycle % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${cycle}th cycle`;
  const mod10 = cycle % 10;
  if (mod10 === 1) return `${cycle}st cycle`;
  if (mod10 === 2) return `${cycle}nd cycle`;
  if (mod10 === 3) return `${cycle}rd cycle`;
  return `${cycle}th cycle`;
}

function buildInitialStyles(
  plotType: PlotType,
  paletteId: PaletteId,
  data: {
    cycling: CyclingDataset;
    gcd: GcdDataset;
    rate: RateDataset;
    cv: CvDataset;
    eis: EisDataset;
    symmetric: SymmetricDataset;
  }
): SeriesStyle[] {
  const colors = PALETTES[paletteId].colors;
  if (plotType === 'cycling') {
    return data.cycling.series.map((s, i) => ({
      id: s.id,
      name: s.name,
      visible: true,
      color: colors[i % colors.length],
      lineStyle: 'solid',
      lineWidthPt: 1.2,
      marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
      markerSizePt: 2.3,
      markerEvery: Math.max(1, Math.round(s.points.length / 22)),
    }));
  }
  if (plotType === 'gcd' || plotType === 'dqdv') {
    return data.gcd.cycles.map((c, i) => ({
      id: `cyc-${c.cycle}`,
      name: formatCycleOrdinal(c.cycle),
      visible: true,
      color: colors[i % colors.length],
      lineStyle: i === 0 ? 'solid' : i === 4 ? 'dashed' : 'solid',
      lineWidthPt: 1.2,
      marker: 'none',
      markerSizePt: 2.0,
      markerEvery: 1,
    }));
  }
  if (plotType === 'rate') {
    return data.rate.series.map((s, i) => ({
      id: s.id,
      name: s.name,
      visible: true,
      color: colors[i % colors.length],
      lineStyle: 'solid',
      lineWidthPt: 1.15,
      marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
      markerSizePt: 2.4,
      markerEvery: 1,
    }));
  }
  if (plotType === 'cv') {
    return data.cv.series.map((s, i) => ({
      id: s.id,
      name: s.name,
      visible: true,
      color: colors[i % colors.length],
      lineStyle: 'solid',
      lineWidthPt: 1.2,
      marker: 'none',
      markerSizePt: 2.0,
      markerEvery: 1,
    }));
  }
  if (plotType === 'symmetric') {
    return data.symmetric.series.map((s, i) => ({
      id: s.id,
      name: s.name,
      visible: true,
      color: colors[i % colors.length],
      lineStyle: 'solid',
      lineWidthPt: 0.9,
      marker: 'none',
      markerSizePt: 2.0,
      markerEvery: 1,
    }));
  }
  return data.eis.series.map((s, i) => ({
    id: s.id,
    name: s.name,
    visible: true,
    color: colors[i % colors.length],
    lineStyle: 'solid',
    lineWidthPt: 1.0,
    marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
    markerSizePt: 2.2,
    markerEvery: 2,
  }));
}

export default function App() {
  const [lang, setLang] = useState<UiLang>('zh');
  const [plotType, setPlotType] = useState<PlotType>('cycling');
  const [toast, setToast] = useState<string | null>(null);

  // 各图型独立数据集状态
  const [cycling, setCycling] = useState<CyclingDataset>(() => createDemoCyclingDataset());
  const [gcd, setGcd] = useState<GcdDataset>(() => createDemoGcdDataset());
  const [rate, setRate] = useState<RateDataset>(() => createDemoRateDataset());
  const [cv, setCv] = useState<CvDataset>(() => createDemoCvDataset());
  const [eis, setEis] = useState<EisDataset>(() => createDemoEisDataset());
  const [symmetric, setSymmetric] = useState<SymmetricDataset>(() => createDemoSymmetricDataset());

  // 各图型独立的排版样式配置
  const [styleByPlot, setStyleByPlot] = useState<Record<PlotType, PlotStyleConfig>>(() => ({
    cycling: createDefaultStyleConfig('cycling', 'nature'),
    gcd: createDefaultStyleConfig('gcd', 'nature'),
    dqdv: createDefaultStyleConfig('dqdv', 'nature'),
    rate: createDefaultStyleConfig('rate', 'nature'),
    cv: createDefaultStyleConfig('cv', 'nature'),
    eis: createDefaultStyleConfig('eis', 'nature'),
    symmetric: createDefaultStyleConfig('symmetric', 'nature'),
  }));

  const [algo, setAlgo] = useState<AlgoConfig>(DEFAULT_ALGO_CONFIG);

  // 各图型独立曲线样式数组
  const [seriesStylesByPlot, setSeriesStylesByPlot] = useState<Record<PlotType, SeriesStyle[]>>(() => {
    const initialData = {
      cycling: createDemoCyclingDataset(),
      gcd: createDemoGcdDataset(),
      rate: createDemoRateDataset(),
      cv: createDemoCvDataset(),
      eis: createDemoEisDataset(),
      symmetric: createDemoSymmetricDataset(),
    };
    return {
      cycling: buildInitialStyles('cycling', 'npg', initialData),
      gcd: buildInitialStyles('gcd', 'npg', initialData),
      dqdv: buildInitialStyles('dqdv', 'npg', initialData),
      rate: buildInitialStyles('rate', 'npg', initialData),
      cv: buildInitialStyles('cv', 'npg', initialData),
      eis: buildInitialStyles('eis', 'npg', initialData),
      symmetric: buildInitialStyles('symmetric', 'npg', initialData),
    };
  });

  // 最近导入的原始表与列映射弹窗状态
  const [importMode, setImportMode] = useState<ImportMode>('append');
  const [isParsing, setIsParsing] = useState(false);
  const [lastTableByPlot, setLastTableByPlot] = useState<Partial<Record<PlotType, RawTableData>>>({});
  const [mapperState, setMapperState] = useState<{
    open: boolean;
    plotType: PlotType;
    mode: 'import' | 'remap';
    table: RawTableData | null;
    mapping: ColumnMapping | null;
    invertZim: boolean;
    units: ImportUnitConfig;
    needsMassForCapacity: boolean;
    missingRequired: string[];
    remainingFiles: File[];
  }>({
    open: false,
    plotType: 'cycling',
    mode: 'import',
    table: null,
    mapping: null,
    invertZim: false,
    units: DEFAULT_IMPORT_UNITS,
    needsMassForCapacity: false,
    missingRequired: [],
    remainingFiles: [],
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  }, []);

  const currentStyle = styleByPlot[plotType];
  const currentSeriesStyles = seriesStylesByPlot[plotType];

  // 应用质量重算倍率与正/负极 CE 实时派生（保证曲线、摘要与 CSV 口径完全一致）
  const massScale = getMassScaleFactor(algo);
  const scaledCycling = useMemo(
    () => deriveCyclingDataset(cycling, algo.electrodeMode, massScale),
    [cycling, algo.electrodeMode, massScale]
  );
  const scaledGcd = useMemo(() => scaleGcdDataset(gcd, massScale), [gcd, massScale]);
  const scaledRate = useMemo(() => scaleRateDataset(rate, massScale), [rate, massScale]);

  // 实时计算 dQ/dV 曲线与主峰
  const dqdvResults = useMemo(
    () =>
      computeDqDv(scaledGcd.cycles, algo.selectedCycles, {
        voltageStepMv: algo.dqdvVoltageStepMv,
        smoothWindow: algo.dqdvSmoothWindow,
        polyOrder: algo.dqdvPolyOrder,
      }),
    [scaledGcd.cycles, algo.selectedCycles, algo.dqdvVoltageStepMv, algo.dqdvSmoothWindow, algo.dqdvPolyOrder]
  );

  // 实时计算 CV 动力学 b 值
  const cvBValue = useMemo(
    () => computeCvBValue(cv, seriesStylesByPlot.cv),
    [cv, seriesStylesByPlot.cv]
  );

  // 实时生成出版级 SVG
  const rendered = useMemo(
    () =>
      renderPlotSvg({
        plotType,
        cycling: scaledCycling,
        gcd: scaledGcd,
        dqdvResults,
        rate: scaledRate,
        cv,
        eis,
        symmetric,
        cvBValue,
        style: currentStyle,
        algo,
        seriesStyles: currentSeriesStyles,
      }),
    [plotType, scaledCycling, scaledGcd, dqdvResults, scaledRate, cv, eis, symmetric, cvBValue, currentStyle, algo, currentSeriesStyles]
  );

  // 实时计算电化学指标摘要
  const metrics = useMemo(
    () =>
      computeActiveMetrics(
        plotType,
        {
          cycling: scaledCycling,
          gcd: scaledGcd,
          dqdvResults,
          rate: scaledRate,
          cv,
          eis,
          symmetric,
        },
        algo,
        currentSeriesStyles
      ),
    [plotType, scaledCycling, scaledGcd, dqdvResults, scaledRate, cv, eis, symmetric, algo, currentSeriesStyles]
  );

  const handleChangeStyle = useCallback(
    (patch: Partial<PlotStyleConfig>) => {
      setStyleByPlot((prev) => ({
        ...prev,
        [plotType]: { ...prev[plotType], ...patch },
      }));
    },
    [plotType]
  );

  const handleMoveLegend = useCallback(
    (pos: { xFrac: number; yFrac: number }) => {
      setStyleByPlot((prev) => ({
        ...prev,
        [plotType]: { ...prev[plotType], legendPos: pos },
      }));
    },
    [plotType]
  );

  const handleChangeReference = useCallback(
    (ref: ReferenceElectrodeId) => {
      const knownDefaultLabels = new Set([
        ...REFERENCE_ELECTRODES.map((r) => r.axisLabel),
        ...REFERENCE_ELECTRODES.map((r) => getVoltageAxisLabel(r.id, true)),
        'Voltage (V)',
      ]);
      const nextStd = getVoltageAxisLabel(ref, false);
      const nextSym = getVoltageAxisLabel(ref, true);
      setAlgo((prev) => ({ ...prev, referenceElectrode: ref }));
      setStyleByPlot((prev) => {
        const updateIfDefault = (axisLabel: string, replacement: string) =>
          knownDefaultLabels.has(axisLabel) ? replacement : axisLabel;
        return {
          ...prev,
          gcd: { ...prev.gcd, yAxis: { ...prev.gcd.yAxis, label: updateIfDefault(prev.gcd.yAxis.label, nextStd) } },
          dqdv: { ...prev.dqdv, xAxis: { ...prev.dqdv.xAxis, label: updateIfDefault(prev.dqdv.xAxis.label, nextStd) } },
          cv: { ...prev.cv, xAxis: { ...prev.cv.xAxis, label: updateIfDefault(prev.cv.xAxis.label, nextStd) } },
          symmetric: { ...prev.symmetric, yAxis: { ...prev.symmetric.yAxis, label: updateIfDefault(prev.symmetric.yAxis.label, nextSym) } },
        };
      });
      const opt = REFERENCE_ELECTRODES.find((r) => r.id === ref);
      showToast(lang === 'zh' ? `已切换参比电极为 ${opt?.labelZh ?? ref}` : `Reference set to ${opt?.labelEn ?? ref}`);
    },
    [lang, showToast]
  );

  const handleApplyPalette = useCallback(
    (paletteId: PaletteId) => {
      const colors = PALETTES[paletteId].colors;
      setStyleByPlot((prev) => ({
        ...prev,
        [plotType]: { ...prev[plotType], paletteId },
      }));
      setSeriesStylesByPlot((prev) => ({
        ...prev,
        [plotType]: prev[plotType].map((s, i) => ({
          ...s,
          color: colors[i % colors.length],
        })),
      }));
    },
    [plotType]
  );

  const handleApplyPreset = useCallback(
    (presetId: Exclude<JournalPresetId, 'custom'>) => {
      const updated = applyJournalPresetToStyle(styleByPlot[plotType], presetId);
      setStyleByPlot((prev) => ({
        ...prev,
        [plotType]: updated,
      }));
      const colors = PALETTES[updated.paletteId].colors;
      setSeriesStylesByPlot((prev) => ({
        ...prev,
        [plotType]: prev[plotType].map((s, i) => ({
          ...s,
          color: colors[i % colors.length],
          lineWidthPt: updated.defaultLineWidthPt,
          markerSizePt: updated.defaultMarkerSizePt,
        })),
      }));
      showToast(lang === 'zh' ? `已切换至 ${presetId.toUpperCase()} 期刊排版规范` : `Applied ${presetId.toUpperCase()} preset`);
    },
    [plotType, styleByPlot, lang, showToast]
  );

  const handleUpdateSeries = useCallback(
    (id: string, patch: Partial<SeriesStyle>) => {
      setSeriesStylesByPlot((prev) => ({
        ...prev,
        [plotType]: prev[plotType].map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
    },
    [plotType]
  );

  const reorderArray = <T extends { id: string }>(arr: T[], id: string, dir: 'up' | 'down'): T[] => {
    const idx = arr.findIndex((x) => x.id === id);
    if (idx === -1) return arr;
    const swap = dir === 'up' ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= arr.length) return arr;
    const next = [...arr];
    const tmp = next[idx];
    next[idx] = next[swap];
    next[swap] = tmp;
    return next;
  };

  const handleMoveSeries = useCallback(
    (id: string, direction: 'up' | 'down') => {
      setSeriesStylesByPlot((prev) => ({
        ...prev,
        [plotType]: reorderArray(prev[plotType], id, direction),
      }));
      if (plotType === 'cycling') {
        setCycling((prev) => ({ ...prev, series: reorderArray(prev.series, id, direction) }));
      } else if (plotType === 'rate') {
        setRate((prev) => ({ ...prev, series: reorderArray(prev.series, id, direction) }));
      } else if (plotType === 'cv') {
        setCv((prev) => ({ ...prev, series: reorderArray(prev.series, id, direction) }));
      } else if (plotType === 'eis') {
        setEis((prev) => ({ ...prev, series: reorderArray(prev.series, id, direction) }));
      } else if (plotType === 'symmetric') {
        setSymmetric((prev) => ({ ...prev, series: reorderArray(prev.series, id, direction) }));
      } else if (plotType === 'gcd' || plotType === 'dqdv') {
        setGcd((prev) => {
          const idx = prev.cycles.findIndex((c) => `cyc-${c.cycle}` === id);
          const swap = direction === 'up' ? idx - 1 : idx + 1;
          if (idx === -1 || swap < 0 || swap >= prev.cycles.length) return prev;
          const next = [...prev.cycles];
          const tmp = next[idx];
          next[idx] = next[swap];
          next[swap] = tmp;
          return { ...prev, cycles: next };
        });
      }
    },
    [plotType]
  );

  const handleDeleteSeries = useCallback(
    (id: string) => {
      setSeriesStylesByPlot((prev) => ({
        ...prev,
        [plotType]: prev[plotType].filter((s) => s.id !== id),
      }));
      if (plotType === 'cycling') {
        setCycling((prev) => {
          const next = prev.series.filter((s) => s.id !== id);
          return { ...prev, sourceName: next.length === 1 ? next[0].name : `${next.length} files`, series: next };
        });
      } else if (plotType === 'rate') {
        setRate((prev) => {
          const next = prev.series.filter((s) => s.id !== id);
          return { ...prev, sourceName: next.length === 1 ? next[0].name : `${next.length} files`, series: next };
        });
      } else if (plotType === 'cv') {
        setCv((prev) => {
          const next = prev.series.filter((s) => s.id !== id);
          return { ...prev, sourceName: next.length === 1 ? next[0].name : `${next.length} files`, series: next };
        });
      } else if (plotType === 'eis') {
        setEis((prev) => {
          const next = prev.series.filter((s) => s.id !== id);
          return { ...prev, sourceName: next.length === 1 ? next[0].name : `${next.length} files`, series: next };
        });
      } else if (plotType === 'symmetric') {
        setSymmetric((prev) => {
          const next = prev.series.filter((s) => s.id !== id);
          return { ...prev, sourceName: next.length === 1 ? next[0].name : `${next.length} files`, series: next };
        });
      }
      showToast(lang === 'zh' ? '已删除该曲线系列' : 'Series removed');
    },
    [plotType, lang, showToast]
  );

  const applyTableWithMapping = useCallback(
    (
      table: RawTableData,
      mapping: ColumnMapping,
      invertZim: boolean,
      options?: { targetPlot?: PlotType; forceAppend?: boolean; isRemap?: boolean; units?: ImportUnitConfig }
    ) => {
      const targetPlot = options?.targetPlot ?? plotType;
      const targetStyle = styleByPlot[targetPlot];
      const colors = PALETTES[targetStyle.paletteId].colors;
      const shouldAppend = options?.isRemap ? false : (options?.forceAppend ?? importMode === 'append');
      const units = options?.units ?? DEFAULT_IMPORT_UNITS;

      if (targetPlot === 'cycling') {
        const ds = buildCyclingFromTable(table, mapping, algo.electrodeMode, units);
        if (ds.series[0].points.length === 0) {
          showToast('未能解析出有效循环数据行，请检查列映射');
          return;
        }
        const incoming = ds.series[0];
        if (shouldAppend && !cycling.isDemo && cycling.series.length > 0) {
          const nextIdx = cycling.series.length;
          const mergedName = `${cycling.series.length + 1} files`;
          setCycling((prev) => ({
            sourceName: mergedName,
            isDemo: false,
            series: [...prev.series, incoming],
          }));
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            cycling: [
              ...prev.cycling,
              {
                id: incoming.id,
                name: incoming.name,
                visible: true,
                color: colors[nextIdx % colors.length],
                lineStyle: 'solid',
                lineWidthPt: currentStyle.defaultLineWidthPt,
                marker: DEFAULT_MARKERS[nextIdx % DEFAULT_MARKERS.length],
                markerSizePt: currentStyle.defaultMarkerSizePt,
                markerEvery: Math.max(1, Math.round(incoming.points.length / 22)),
              },
            ],
          }));
        } else {
          setCycling(ds);
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            cycling: ds.series.map((s, i) => ({
              id: s.id,
              name: s.name,
              visible: true,
              color: colors[i % colors.length],
              lineStyle: 'solid',
              lineWidthPt: currentStyle.defaultLineWidthPt,
              marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
              markerSizePt: currentStyle.defaultMarkerSizePt,
              markerEvery: Math.max(1, Math.round(s.points.length / 22)),
            })),
          }));
        }
      } else if (targetPlot === 'gcd' || targetPlot === 'dqdv') {
        const ds = buildGcdFromTable(table, mapping, units);
        if (ds.cycles.length === 0) {
          showToast('未能解析出有效充放电曲线，请检查电压/容量列');
          return;
        }
        setGcd(ds);
        const pickedCycles = ds.cycles.slice(0, 5).map((c) => c.cycle);
        setAlgo((prev) => ({ ...prev, selectedCycles: pickedCycles }));
        const newStyles = ds.cycles.map((c, i) => ({
          id: `cyc-${c.cycle}`,
          name: formatCycleOrdinal(c.cycle),
          visible: true,
          color: colors[i % colors.length],
          lineStyle: 'solid' as const,
          lineWidthPt: currentStyle.defaultLineWidthPt,
          marker: 'none' as const,
          markerSizePt: 2.0,
          markerEvery: 1,
        }));
        setSeriesStylesByPlot((prev) => ({ ...prev, gcd: newStyles, dqdv: newStyles }));
      } else if (targetPlot === 'rate') {
        const ds = buildRateFromTable(table, mapping, units);
        if (ds.series[0].points.length === 0) {
          showToast('未能解析出有效倍率数据行');
          return;
        }
        const incoming = ds.series[0];
        if (shouldAppend && !rate.isDemo && rate.series.length > 0) {
          const nextIdx = rate.series.length;
          setRate((prev) => ({
            sourceName: `${prev.series.length + 1} files`,
            isDemo: false,
            stages: prev.stages.length >= ds.stages.length ? prev.stages : ds.stages,
            series: [...prev.series, incoming],
          }));
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            rate: [
              ...prev.rate,
              {
                id: incoming.id,
                name: incoming.name,
                visible: true,
                color: colors[nextIdx % colors.length],
                lineStyle: 'solid',
                lineWidthPt: currentStyle.defaultLineWidthPt,
                marker: DEFAULT_MARKERS[nextIdx % DEFAULT_MARKERS.length],
                markerSizePt: currentStyle.defaultMarkerSizePt,
                markerEvery: 1,
              },
            ],
          }));
        } else {
          setRate(ds);
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            rate: ds.series.map((s, i) => ({
              id: s.id,
              name: s.name,
              visible: true,
              color: colors[i % colors.length],
              lineStyle: 'solid',
              lineWidthPt: currentStyle.defaultLineWidthPt,
              marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
              markerSizePt: currentStyle.defaultMarkerSizePt,
              markerEvery: 1,
            })),
          }));
        }
      } else if (targetPlot === 'cv') {
        const ds = buildCvFromTable(table, mapping, units);
        if (ds.series.length === 0 || ds.series[0].points.length === 0) {
          showToast('未能解析出有效 CV 数据行');
          return;
        }
        if (ds.yUnitLabel && ds.yUnitLabel !== styleByPlot.cv.yAxis.label) {
          setStyleByPlot((prev) => ({
            ...prev,
            cv: { ...prev.cv, yAxis: { ...prev.cv.yAxis, label: ds.yUnitLabel } },
          }));
        }
        if (shouldAppend && !cv.isDemo && cv.series.length > 0) {
          const startIdx = cv.series.length;
          setCv((prev) => ({
            ...prev,
            sourceName: `${prev.series.length + ds.series.length} series`,
            isDemo: false,
            yUnitLabel: ds.yUnitLabel,
            series: [...prev.series, ...ds.series],
          }));
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            cv: [
              ...prev.cv,
              ...ds.series.map((s, i) => ({
                id: s.id,
                name: s.name,
                visible: true,
                color: colors[(startIdx + i) % colors.length],
                lineStyle: 'solid' as const,
                lineWidthPt: targetStyle.defaultLineWidthPt,
                marker: 'none' as const,
                markerSizePt: 2.0,
                markerEvery: 1,
              })),
            ],
          }));
        } else {
          setCv(ds);
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            cv: ds.series.map((s, i) => ({
              id: s.id,
              name: s.name,
              visible: true,
              color: colors[i % colors.length],
              lineStyle: 'solid' as const,
              lineWidthPt: targetStyle.defaultLineWidthPt,
              marker: 'none' as const,
              markerSizePt: 2.0,
              markerEvery: 1,
            })),
          }));
        }
      } else if (targetPlot === 'symmetric') {
        const ds = buildSymmetricFromTable(table, mapping, units);
        if (ds.series[0].points.length === 0) {
          showToast('未能解析出有效对称电池 V-t 数据行');
          return;
        }
        const incoming = ds.series[0];
        if (shouldAppend && !symmetric.isDemo && symmetric.series.length > 0) {
          const nextIdx = symmetric.series.length;
          setSymmetric((prev) => ({
            sourceName: `${prev.series.length + 1} files`,
            isDemo: false,
            series: [...prev.series, incoming],
          }));
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            symmetric: [
              ...prev.symmetric,
              {
                id: incoming.id,
                name: incoming.name,
                visible: true,
                color: colors[nextIdx % colors.length],
                lineStyle: 'solid',
                lineWidthPt: 0.9,
                marker: 'none',
                markerSizePt: 2.0,
                markerEvery: 1,
              },
            ],
          }));
        } else {
          setSymmetric(ds);
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            symmetric: ds.series.map((s, i) => ({
              id: s.id,
              name: s.name,
              visible: true,
              color: colors[i % colors.length],
              lineStyle: 'solid',
              lineWidthPt: 0.9,
              marker: 'none',
              markerSizePt: 2.0,
              markerEvery: 1,
            })),
          }));
        }
      } else if (targetPlot === 'eis') {
        const ds = buildEisFromTable(table, mapping, invertZim, units);
        if (ds.series[0].points.length === 0) {
          showToast('未能解析出有效 EIS 数据行');
          return;
        }
        const incoming = ds.series[0];
        if (shouldAppend && !eis.isDemo && eis.series.length > 0) {
          const nextIdx = eis.series.length;
          setEis((prev) => ({
            sourceName: `${prev.series.length + 1} files`,
            isDemo: false,
            series: [...prev.series, incoming],
          }));
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            eis: [
              ...prev.eis,
              {
                id: incoming.id,
                name: incoming.name,
                visible: true,
                color: colors[nextIdx % colors.length],
                lineStyle: 'solid',
                lineWidthPt: currentStyle.defaultLineWidthPt,
                marker: DEFAULT_MARKERS[nextIdx % DEFAULT_MARKERS.length],
                markerSizePt: currentStyle.defaultMarkerSizePt,
                markerEvery: 2,
              },
            ],
          }));
        } else {
          setEis(ds);
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            eis: ds.series.map((s, i) => ({
              id: s.id,
              name: s.name,
              visible: true,
              color: colors[i % colors.length],
              lineStyle: 'solid',
              lineWidthPt: currentStyle.defaultLineWidthPt,
              marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
              markerSizePt: currentStyle.defaultMarkerSizePt,
              markerEvery: 2,
            })),
          }));
        }
      }
      setMapperState((prev) => ({
        ...prev,
        open: false,
        table: null,
        mapping: null,
        invertZim: false,
        missingRequired: [],
        remainingFiles: [],
      }));
      showToast(
        lang === 'zh'
          ? `已${options?.isRemap ? '更新映射' : shouldAppend ? '叠加' : '导入'} ${table.fileName}（${table.detectedEncoding}）`
          : `Imported ${table.fileName}`
      );
    },
    [plotType, styleByPlot, currentStyle, lang, showToast, importMode, algo.electrodeMode, cycling, rate, cv, eis, symmetric]
  );

  const handleFilesSelected = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setIsParsing(true);
      try {
        // 批量解析并收集高置信度文件一次性合并，遇到低置信度文件弹出映射框
        const colors = PALETTES[currentStyle.paletteId].colors;
        const canMultiAppend =
          plotType === 'cycling' || plotType === 'rate' || plotType === 'cv' || plotType === 'eis' || plotType === 'symmetric';

        if (!canMultiAppend || files.length === 1) {
          const file = files[0];
          const table = await parseFileInWorker(file);
          if (table.headers.length === 0 || table.rows.length === 0) {
            showToast('文件为空或未能识别表格结构');
            return;
          }
          setLastTableByPlot((prev) => ({ ...prev, [plotType]: table }));
          const auto = autoDetectMapping(table.headers, table.rows, plotType, {
            columnUnits: table.columnUnits,
            preambleText: table.preambleText,
          });
          if (auto.confidence === 'high' && auto.missingRequired.length === 0) {
            applyTableWithMapping(table, auto.mapping, auto.invertZimSuggested, {
              targetPlot: plotType,
              units: auto.detectedUnits,
            });
          } else {
            setMapperState({
              open: true,
              plotType,
              mode: 'import',
              table,
              mapping: auto.mapping,
              invertZim: auto.invertZimSuggested,
              units: auto.detectedUnits,
              needsMassForCapacity: auto.needsMassForCapacity,
              missingRequired: auto.missingRequired,
              remainingFiles: [],
            });
          }
          return;
        }

        // 多文件叠图模式：顺序解析，遇低置信度文件或需输入质量时保留后续队列待确认后继续
        const parsedResults: {
          table: RawTableData;
          mapping: ColumnMapping;
          invertZim: boolean;
          units: ImportUnitConfig;
        }[] = [];
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const table = await parseFileInWorker(file);
          if (table.headers.length === 0 || table.rows.length === 0) continue;
          const auto = autoDetectMapping(table.headers, table.rows, plotType, {
            columnUnits: table.columnUnits,
            preambleText: table.preambleText,
          });
          if (auto.confidence === 'high' && auto.missingRequired.length === 0) {
            parsedResults.push({
              table,
              mapping: auto.mapping,
              invertZim: auto.invertZimSuggested,
              units: auto.detectedUnits,
            });
          } else {
            setLastTableByPlot((prev) => ({ ...prev, [plotType]: table }));
            setMapperState({
              open: true,
              plotType,
              mode: 'import',
              table,
              mapping: auto.mapping,
              invertZim: auto.invertZimSuggested,
              units: auto.detectedUnits,
              needsMassForCapacity: auto.needsMassForCapacity,
              missingRequired: auto.missingRequired,
              remainingFiles: files.slice(i + 1),
            });
            break;
          }
        }
        if (parsedResults.length === 0) return;
        setLastTableByPlot((prev) => ({
          ...prev,
          [plotType]: parsedResults[parsedResults.length - 1].table,
        }));

        if (plotType === 'cycling') {
          const newSeries = parsedResults.flatMap(
            (r) => buildCyclingFromTable(r.table, r.mapping, algo.electrodeMode, r.units).series
          );
          const keepExisting = importMode === 'append' && !cycling.isDemo;
          const combined = keepExisting ? [...cycling.series, ...newSeries] : newSeries;
          setCycling({ sourceName: `${combined.length} files`, isDemo: false, series: combined });
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            cycling: combined.map((s, i) => {
              const old = keepExisting ? prev.cycling.find((x) => x.id === s.id) : undefined;
              return (
                old ?? {
                  id: s.id,
                  name: s.name,
                  visible: true,
                  color: colors[i % colors.length],
                  lineStyle: 'solid',
                  lineWidthPt: currentStyle.defaultLineWidthPt,
                  marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
                  markerSizePt: currentStyle.defaultMarkerSizePt,
                  markerEvery: Math.max(1, Math.round(s.points.length / 22)),
                }
              );
            }),
          }));
        } else if (plotType === 'rate') {
          const newDatasets = parsedResults.map((r) => buildRateFromTable(r.table, r.mapping, r.units));
          const newSeries = newDatasets.flatMap((d) => d.series);
          const keepExisting = importMode === 'append' && !rate.isDemo;
          const combined = keepExisting ? [...rate.series, ...newSeries] : newSeries;
          const bestStages = (keepExisting ? [rate, ...newDatasets] : newDatasets).reduce(
            (best, d) => (d.stages.length > best.length ? d.stages : best),
            [] as RateDataset['stages']
          );
          setRate({ sourceName: `${combined.length} files`, isDemo: false, stages: bestStages, series: combined });
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            rate: combined.map((s, i) => {
              const old = keepExisting ? prev.rate.find((x) => x.id === s.id) : undefined;
              return (
                old ?? {
                  id: s.id,
                  name: s.name,
                  visible: true,
                  color: colors[i % colors.length],
                  lineStyle: 'solid',
                  lineWidthPt: currentStyle.defaultLineWidthPt,
                  marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
                  markerSizePt: currentStyle.defaultMarkerSizePt,
                  markerEvery: 1,
                }
              );
            }),
          }));
        } else if (plotType === 'cv') {
          const newSeries = parsedResults.flatMap((r) => buildCvFromTable(r.table, r.mapping, r.units).series);
          const keepExisting = importMode === 'append' && !cv.isDemo;
          const combined = keepExisting ? [...cv.series, ...newSeries] : newSeries;
          setCv((prev) => ({ ...prev, sourceName: `${combined.length} files`, isDemo: false, series: combined }));
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            cv: combined.map((s, i) => {
              const old = keepExisting ? prev.cv.find((x) => x.id === s.id) : undefined;
              return (
                old ?? {
                  id: s.id,
                  name: s.name,
                  visible: true,
                  color: colors[i % colors.length],
                  lineStyle: 'solid',
                  lineWidthPt: currentStyle.defaultLineWidthPt,
                  marker: 'none',
                  markerSizePt: 2.0,
                  markerEvery: 1,
                }
              );
            }),
          }));
        } else if (plotType === 'symmetric') {
          const newSeries = parsedResults.flatMap(
            (r) => buildSymmetricFromTable(r.table, r.mapping, r.units).series
          );
          const keepExisting = importMode === 'append' && !symmetric.isDemo;
          const combined = keepExisting ? [...symmetric.series, ...newSeries] : newSeries;
          setSymmetric({ sourceName: `${combined.length} files`, isDemo: false, series: combined });
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            symmetric: combined.map((s, i) => {
              const old = keepExisting ? prev.symmetric.find((x) => x.id === s.id) : undefined;
              return (
                old ?? {
                  id: s.id,
                  name: s.name,
                  visible: true,
                  color: colors[i % colors.length],
                  lineStyle: 'solid',
                  lineWidthPt: 0.9,
                  marker: 'none',
                  markerSizePt: 2.0,
                  markerEvery: 1,
                }
              );
            }),
          }));
        } else if (plotType === 'eis') {
          const newSeries = parsedResults.flatMap(
            (r) => buildEisFromTable(r.table, r.mapping, r.invertZim, r.units).series
          );
          const keepExisting = importMode === 'append' && !eis.isDemo;
          const combined = keepExisting ? [...eis.series, ...newSeries] : newSeries;
          setEis({ sourceName: `${combined.length} files`, isDemo: false, series: combined });
          setSeriesStylesByPlot((prev) => ({
            ...prev,
            eis: combined.map((s, i) => {
              const old = keepExisting ? prev.eis.find((x) => x.id === s.id) : undefined;
              return (
                old ?? {
                  id: s.id,
                  name: s.name,
                  visible: true,
                  color: colors[i % colors.length],
                  lineStyle: 'solid',
                  lineWidthPt: currentStyle.defaultLineWidthPt,
                  marker: DEFAULT_MARKERS[i % DEFAULT_MARKERS.length],
                  markerSizePt: currentStyle.defaultMarkerSizePt,
                  markerEvery: 2,
                }
              );
            }),
          }));
        }
        showToast(
          lang === 'zh'
            ? `已批量导入 ${parsedResults.length} 份文件叠图对比`
            : `Imported ${parsedResults.length} files`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(`文件解析失败: ${msg}`);
      } finally {
        setIsParsing(false);
      }
    },
    [
      plotType,
      currentStyle,
      importMode,
      algo.electrodeMode,
      cycling,
      rate,
      cv,
      eis,
      symmetric,
      applyTableWithMapping,
      lang,
      showToast,
    ]
  );

  const handleOpenMapper = useCallback(() => {
    const table = lastTableByPlot[plotType];
    if (!table) return;
    const auto = autoDetectMapping(table.headers, table.rows, plotType, {
      columnUnits: table.columnUnits,
      preambleText: table.preambleText,
    });
    setMapperState({
      open: true,
      plotType,
      mode: 'remap',
      table,
      mapping: auto.mapping,
      invertZim: auto.invertZimSuggested,
      units: auto.detectedUnits,
      needsMassForCapacity: auto.needsMassForCapacity,
      missingRequired: auto.missingRequired,
      remainingFiles: [],
    });
  }, [lastTableByPlot, plotType]);

  const handleSelectSheet = useCallback(
    async (sheetName: string) => {
      const file = mapperState.table?.rawFile;
      if (!file) return;
      const targetPlot = mapperState.plotType;
      try {
        const table = await parseFileInWorker(file, sheetName);
        setLastTableByPlot((prev) => ({ ...prev, [targetPlot]: table }));
        const auto = autoDetectMapping(table.headers, table.rows, targetPlot, {
          columnUnits: table.columnUnits,
          preambleText: table.preambleText,
        });
        setMapperState((prev) => ({
          ...prev,
          open: true,
          table,
          mapping: auto.mapping,
          invertZim: auto.invertZimSuggested,
          units: auto.detectedUnits,
          needsMassForCapacity: auto.needsMassForCapacity,
          missingRequired: auto.missingRequired,
        }));
      } catch (err) {
        showToast(`切换工作表失败: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [mapperState.table, mapperState.plotType, showToast]
  );

  const handleSelectHeaderRow = useCallback(
    async (rowIdx: number) => {
      const file = mapperState.table?.rawFile;
      if (!file) return;
      const targetPlot = mapperState.plotType;
      const targetSheet = mapperState.table?.activeSheet;
      try {
        const table = await parseFileInWorker(file, targetSheet, rowIdx);
        setLastTableByPlot((prev) => ({ ...prev, [targetPlot]: table }));
        const auto = autoDetectMapping(table.headers, table.rows, targetPlot, {
          columnUnits: table.columnUnits,
          preambleText: table.preambleText,
        });
        setMapperState((prev) => ({
          ...prev,
          open: true,
          table,
          mapping: auto.mapping,
          invertZim: auto.invertZimSuggested,
          units: auto.detectedUnits,
          needsMassForCapacity: auto.needsMassForCapacity,
          missingRequired: auto.missingRequired,
        }));
      } catch (err) {
        showToast(`切换表头行失败: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [mapperState.table, mapperState.plotType, showToast]
  );

  const handleResetDemo = useCallback(() => {
    const pal = currentStyle.paletteId;
    setLastTableByPlot((prev) => {
      const next = { ...prev };
      delete next[plotType];
      if (plotType === 'gcd' || plotType === 'dqdv') {
        delete next.gcd;
        delete next.dqdv;
      }
      return next;
    });
    if (plotType === 'cycling') {
      const ds = createDemoCyclingDataset();
      setCycling(ds);
      setSeriesStylesByPlot((p) => ({
        ...p,
        cycling: buildInitialStyles('cycling', pal, { cycling: ds, gcd, rate, cv, eis, symmetric }),
      }));
    } else if (plotType === 'gcd' || plotType === 'dqdv') {
      const ds = createDemoGcdDataset();
      setGcd(ds);
      setAlgo((prev) => ({ ...prev, selectedCycles: [1, 2, 50, 100, 200] }));
      const st = buildInitialStyles(plotType, pal, { cycling, gcd: ds, rate, cv, eis, symmetric });
      setSeriesStylesByPlot((p) => ({ ...p, gcd: st, dqdv: st }));
    } else if (plotType === 'rate') {
      const ds = createDemoRateDataset();
      setRate(ds);
      setSeriesStylesByPlot((p) => ({
        ...p,
        rate: buildInitialStyles('rate', pal, { cycling, gcd, rate: ds, cv, eis, symmetric }),
      }));
    } else if (plotType === 'cv') {
      const ds = createDemoCvDataset();
      setCv(ds);
      setSeriesStylesByPlot((p) => ({
        ...p,
        cv: buildInitialStyles('cv', pal, { cycling, gcd, rate, cv: ds, eis, symmetric }),
      }));
    } else if (plotType === 'symmetric') {
      const ds = createDemoSymmetricDataset();
      setSymmetric(ds);
      setSeriesStylesByPlot((p) => ({
        ...p,
        symmetric: buildInitialStyles('symmetric', pal, { cycling, gcd, rate, cv, eis, symmetric: ds }),
      }));
    } else {
      const ds = createDemoEisDataset();
      setEis(ds);
      setSeriesStylesByPlot((p) => ({
        ...p,
        eis: buildInitialStyles('eis', pal, { cycling, gcd, rate, cv, eis: ds, symmetric }),
      }));
    }
    showToast(lang === 'zh' ? '已恢复高仿真演示数据' : 'Demo dataset restored');
  }, [plotType, currentStyle.paletteId, cycling, gcd, rate, cv, eis, symmetric, lang, showToast]);

  const activeSource = useMemo(() => {
    if (plotType === 'cycling') return { name: cycling.sourceName, isDemo: cycling.isDemo };
    if (plotType === 'gcd' || plotType === 'dqdv') return { name: gcd.sourceName, isDemo: gcd.isDemo };
    if (plotType === 'rate') return { name: rate.sourceName, isDemo: rate.isDemo };
    if (plotType === 'cv') return { name: cv.sourceName, isDemo: cv.isDemo };
    if (plotType === 'symmetric') return { name: symmetric.sourceName, isDemo: symmetric.isDemo };
    return { name: eis.sourceName, isDemo: eis.isDemo };
  }, [plotType, cycling, gcd, rate, cv, eis, symmetric]);

  const availableCycles = useMemo(() => gcd.cycles.map((c) => c.cycle), [gcd.cycles]);

  const handleImportTheme = async (file: File) => {
    try {
      const loaded = await importThemeJson(file);
      handleChangeStyle(loaded);
      showToast(lang === 'zh' ? '已应用导入的样式预设' : 'Theme preset imported');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败');
    }
  };

  const handleExportPng = async (dpi: number) => {
    try {
      await downloadHighResPng(
        rendered.svg,
        currentStyle.widthMm,
        currentStyle.heightMm,
        dpi,
        `voltplot-${plotType}-${dpi}dpi.png`
      );
      showToast(`已导出 ${dpi} DPI 高清 PNG`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PNG 导出失败');
    }
  };

  const handleCopyPng = useCallback(async (): Promise<boolean> => {
    try {
      await copyHighResPngToClipboard(rendered.svg, currentStyle.widthMm, currentStyle.heightMm, 300);
      showToast(lang === 'zh' ? '已复制 300 DPI 高清图到剪贴板，可直接粘贴到 Word / PPT' : 'Copied 300 DPI PNG to clipboard');
      return true;
    } catch (err) {
      showToast(err instanceof Error ? err.message : '复制失败，请改用导出 PNG');
      return false;
    }
  }, [rendered.svg, currentStyle.widthMm, currentStyle.heightMm, lang, showToast]);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-slate-100 text-slate-900">
      <TopBar
        plotType={plotType}
        onChangePlotType={setPlotType}
        presetId={currentStyle.presetId}
        widthMm={currentStyle.widthMm}
        heightMm={currentStyle.heightMm}
        onSelectPreset={handleApplyPreset}
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'zh' ? 'en' : 'zh'))}
        onExportSvg={() => {
          downloadSvg(rendered.svg, `voltplot-${plotType}.svg`);
          showToast(lang === 'zh' ? '已导出矢量 SVG · 好用欢迎点颗 GitHub Star' : 'SVG exported · Star on GitHub if helpful!');
        }}
        onExportPng={handleExportPng}
        onCopyPng={() => {
          void handleCopyPng();
        }}
        onExportCsv={() => {
          downloadProcessedCsv(
            plotType,
            { cycling: scaledCycling, gcd: scaledGcd, dqdvResults, rate: scaledRate, cv, eis, symmetric },
            `voltplot-${plotType}-processed.csv`,
            { seriesStyles: currentSeriesStyles, selectedCycles: algo.selectedCycles }
          );
          showToast('已导出处理后 CSV 数据');
        }}
        onExportTheme={() => {
          exportThemeJson(currentStyle, `voltplot-theme-${currentStyle.presetId}.json`);
          showToast('已导出样式预设 JSON');
        }}
        onImportTheme={handleImportTheme}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <LeftPanel
          plotType={plotType}
          lang={lang}
          sourceName={activeSource.name}
          isDemo={activeSource.isDemo}
          isParsing={isParsing}
          importMode={importMode}
          onChangeImportMode={setImportMode}
          lastTable={lastTableByPlot[plotType] ?? null}
          availableCycles={availableCycles}
          algo={algo}
          onChangeAlgo={(patch) => setAlgo((prev) => ({ ...prev, ...patch }))}
          seriesStyles={currentSeriesStyles}
          onUpdateSeries={handleUpdateSeries}
          onMoveSeries={handleMoveSeries}
          onDeleteSeries={handleDeleteSeries}
          onFilesSelected={(files) => {
            void handleFilesSelected(files);
          }}
          onOpenMapper={handleOpenMapper}
          onDownloadSample={() => {
            const sample = generateSampleCsvContent(plotType);
            downloadTextFile(sample.content, sample.filename);
            showToast(`已下载测试样例 ${sample.filename}`);
          }}
          onResetDemo={handleResetDemo}
        />

        <PlotCanvas
          plotType={plotType}
          rendered={rendered}
          style={currentStyle}
          metrics={metrics}
          lang={lang}
          onMoveLegend={handleMoveLegend}
          onCopyPng={handleCopyPng}
        />

        <RightPanel
          key={plotType}
          plotType={plotType}
          lang={lang}
          style={currentStyle}
          algo={algo}
          onChangeStyle={handleChangeStyle}
          onApplyPreset={handleApplyPreset}
          onApplyPalette={handleApplyPalette}
          onChangeReference={handleChangeReference}
          onChangeAlgo={(patch) => setAlgo((prev) => ({ ...prev, ...patch }))}
        />
      </div>

      {/* 智能列映射弹窗 */}
      {mapperState.open && mapperState.table && mapperState.mapping && (
        <ColumnMapperModal
          key={`${mapperState.plotType}-${mapperState.table.fileName}-${mapperState.table.activeSheet ?? ''}-${mapperState.table.headerRowIndex ?? 0}`}
          table={mapperState.table}
          plotType={mapperState.plotType}
          initialMapping={mapperState.mapping}
          initialInvertZim={mapperState.invertZim}
          initialUnits={mapperState.units}
          needsMassForCapacity={mapperState.needsMassForCapacity}
          missingRequired={mapperState.missingRequired}
          lang={lang}
          onConfirm={(mapping, invertZim, units) => {
            const rest = mapperState.remainingFiles;
            applyTableWithMapping(mapperState.table!, mapping, invertZim, {
              targetPlot: mapperState.plotType,
              isRemap: mapperState.mode === 'remap',
              units,
            });
            if (rest.length > 0) {
              setTimeout(() => {
                void handleFilesSelected(rest);
              }, 0);
            }
          }}
          onCancel={() =>
            setMapperState({
              open: false,
              plotType,
              mode: 'import',
              table: null,
              mapping: null,
              invertZim: false,
              units: DEFAULT_IMPORT_UNITS,
              needsMassForCapacity: false,
              missingRequired: [],
              remainingFiles: [],
            })
          }
          onSelectSheet={handleSelectSheet}
          onSelectHeaderRow={handleSelectHeaderRow}
        />
      )}

      {/* 轻量顶部提示条 */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900/92 text-white text-xs font-medium shadow-lg pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
}
