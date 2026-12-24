import { describe, expect, it } from 'vitest';
import {
  createDemoCvDataset,
  createDemoCyclingDataset,
  createDemoEisDataset,
  createDemoGcdDataset,
  createDemoRateDataset,
  createDemoSymmetricDataset,
} from '../../data/demoDatasets';
import { createDefaultStyleConfig, DEFAULT_ALGO_CONFIG, getVoltageAxisLabel, PALETTES } from '../../data/presets';
import type { PlotType, SeriesStyle } from '../../types/electrochem';
import {
  computeCvBValue,
  computeCvMetrics,
  computeCyclingMetrics,
  computeDqDv,
  computeEisMetrics,
  computeRateMetrics,
  computeSymmetricMetrics,
  deriveCyclingDataset,
} from '../electrochem';
import { escapeCsvCell, validateThemeObject } from '../exporter';
import { lttbDownsample, niceTicks, resampleMonotonic, savitzkyGolayFilter } from '../math';
import {
  autoDetectMapping,
  buildCvFromTable,
  buildCyclingFromTable,
  buildEisFromTable,
  buildGcdFromTable,
  buildSymmetricFromTable,
  decodeFileBuffer,
  parseCsvText,
} from '../parsers';
import {
  DEFAULT_IMPORT_UNITS,
  parseTimeToHours,
  toStandardCapacityMahG,
  toStandardImpedanceOhm,
  toStandardVoltageV,
} from '../units';
import { renderPlotSvg, renderRichSpans } from '../svgRenderer';

describe('math engine', () => {
  it('niceTicks generates clean ticks and handles degenerate equal bounds', () => {
    const t = niceTicks(0, 187, 5);
    expect(t.min).toBe(0);
    expect(t.max).toBeGreaterThanOrEqual(187);
    expect(t.major.length).toBeGreaterThanOrEqual(4);
    expect(t.minor.length).toBeGreaterThan(0);

    const eq = niceTicks(3.5, 3.5, 4);
    expect(eq.max).toBeGreaterThan(eq.min);
    expect(eq.major.every(Number.isFinite)).toBe(true);
  });

  it('savitzkyGolayFilter attenuates noise while preserving peak location', () => {
    const n = 101;
    const clean: number[] = [];
    const noisy: number[] = [];
    for (let i = 0; i < n; i++) {
      const y = Math.exp(-Math.pow((i - 50) / 8, 2));
      clean.push(y);
      noisy.push(y + (i % 2 === 0 ? 0.08 : -0.08));
    }
    const smoothed = savitzkyGolayFilter(noisy, 11, 2);
    const noisyErr = noisy.reduce((acc, v, i) => acc + Math.pow(v - clean[i], 2), 0);
    const smoothErr = smoothed.reduce((acc, v, i) => acc + Math.pow(v - clean[i], 2), 0);
    expect(smoothErr).toBeLessThan(noisyErr * 0.25);

    const peakIdx = smoothed.indexOf(Math.max(...smoothed));
    expect(Math.abs(peakIdx - 50)).toBeLessThanOrEqual(2);
  });

  it('resampleMonotonic merges duplicate x values and stays strictly ascending', () => {
    const x = [3.0, 3.0, 3.005, 3.01, 3.02, 3.03];
    const y = [10, 12, 15, 20, 30, 40];
    const res = resampleMonotonic(x, y, 0.005);
    expect(res.x.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < res.x.length; i++) {
      expect(res.x[i]).toBeGreaterThan(res.x[i - 1]);
    }
  });

  it('lttbDownsample reduces size while preserving endpoints', () => {
    const pts = Array.from({ length: 500 }, (_, i) => ({ x: i, y: Math.sin(i / 10) }));
    const sampled = lttbDownsample(pts, 50);
    expect(sampled.length).toBe(50);
    expect(sampled[0]).toEqual(pts[0]);
    expect(sampled[49]).toEqual(pts[499]);
  });
});

describe('electrochem calculations', () => {
  it('computeDqDv produces finite curves and accurate H1-M redox peak voltages', () => {
    const gcd = createDemoGcdDataset();
    const res = computeDqDv(gcd.cycles, [1], {
      voltageStepMv: 5,
      smoothWindow: 15,
      polyOrder: 2,
    });
    expect(res.length).toBe(1);
    const c1 = res[0];
    expect(c1.chargeCurve.length).toBeGreaterThan(50);
    expect(c1.dischargeCurve.length).toBeGreaterThan(50);
    expect(c1.chargeCurve.every((p) => Number.isFinite(p.y) && p.y >= -1e-6)).toBe(true);
    expect(c1.dischargeCurve.every((p) => Number.isFinite(p.y) && p.y <= 1e-6)).toBe(true);

    // 合成模型 Cycle 1 的 H1-M 峰位约在 3.715 ± 0.0225 V（误差 < 25 mV）
    expect(c1.oxPeak).not.toBeNull();
    expect(c1.redPeak).not.toBeNull();
    expect(Math.abs(c1.oxPeak!.voltage - 3.738)).toBeLessThan(0.03);
    expect(Math.abs(c1.redPeak!.voltage - 3.693)).toBeLessThan(0.03);
    expect(c1.polarizationMv!).toBeGreaterThan(15);
    expect(c1.polarizationMv!).toBeLessThan(90);
  });

  it('computeCyclingMetrics switches ICE formula between cathode and anode modes', () => {
    const dataset = {
      sourceName: 'test.csv',
      isDemo: false,
      series: [
        {
          id: 's1',
          name: 'SampleA',
          points: [
            { cycle: 1, chargeCap: 100, dischargeCap: 80, ce: 80 },
            { cycle: 2, chargeCap: 82, dischargeCap: 80, ce: 97.6 },
          ],
        },
      ],
    };
    const cathode = computeCyclingMetrics(
      dataset,
      { ...DEFAULT_ALGO_CONFIG, electrodeMode: 'cathode' },
      []
    );
    const anode = computeCyclingMetrics(
      dataset,
      { ...DEFAULT_ALGO_CONFIG, electrodeMode: 'anode' },
      []
    );
    expect(cathode.markdown).toContain('80.00');
    expect(anode.markdown).toContain('125.00');
  });
});

describe('parser & auto-mapping', () => {
  it('parseCsvText skips CHI-style metadata header lines and detects Z\' / Z\'\' columns', () => {
    const raw = [
      'CHI660E Electrochemical Workstation',
      'Technique: A.C. Impedance',
      'Init E (V) = 3.80',
      '',
      "Freq/Hz, Z'/ohm, Z\"/ohm",
      '1.000e+5, 3.100, -0.450',
      '5.000e+4, 4.200, -1.800',
      '1.000e+3, 18.500, -12.300',
    ].join('\n');

    const table = parseCsvText(raw, 'chi_eis.csv');
    expect(table.skippedHeaderLines).toBe(4);
    expect(table.rows.length).toBe(3);
    expect(table.instrumentGuess).toBe('chi');

    const detected = autoDetectMapping(table.headers, table.rows, 'eis');
    expect(detected.confidence).toBe('high');
    expect(detected.mapping.zRe).toBe(1);
    expect(detected.mapping.zIm).toBe(2);
    expect(detected.invertZimSuggested).toBe(true);
  });

  it('autoDetectMapping recognizes Chinese LAND/Neware cycling headers', () => {
    const raw = [
      '蓝电测试导出',
      '循环序号\t充电比容量(mAh/g)\t放电比容量(mAh/g)\t库伦效率(%)',
      '1\t220.5\t199.8\t90.61',
      '2\t200.1\t199.2\t99.55',
    ].join('\n');
    const table = parseCsvText(raw, 'land.txt');
    expect(table.skippedHeaderLines).toBe(1);
    const detected = autoDetectMapping(table.headers, table.rows, 'cycling');
    expect(detected.missingRequired).toEqual([]);
    expect(detected.mapping.cycle).toBe(0);
    expect(detected.mapping.chargeCap).toBe(1);
    expect(detected.mapping.dischargeCap).toBe(2);
    expect(detected.mapping.ce).toBe(3);
  });
});

describe('SVG publication renderer', () => {
  it('renders valid standalone inline SVG for all 6 plot types with rich superscripts and EIS inset', () => {
    const cycling = createDemoCyclingDataset();
    const gcd = createDemoGcdDataset();
    const rate = createDemoRateDataset();
    const cv = createDemoCvDataset();
    const eis = createDemoEisDataset();
    const symmetric = createDemoSymmetricDataset();
    const dqdvResults = computeDqDv(gcd.cycles, DEFAULT_ALGO_CONFIG.selectedCycles, {
      voltageStepMv: 5,
      smoothWindow: 15,
      polyOrder: 2,
    });

    const types: PlotType[] = ['cycling', 'gcd', 'dqdv', 'rate', 'cv', 'eis', 'symmetric'];
    const colors = PALETTES.npg.colors;

    for (const plotType of types) {
      const style = createDefaultStyleConfig(plotType, 'nature');
      const ids =
        plotType === 'cycling'
          ? cycling.series.map((s) => s.id)
          : plotType === 'gcd' || plotType === 'dqdv'
            ? gcd.cycles.map((c) => `cyc-${c.cycle}`)
            : plotType === 'rate'
              ? rate.series.map((s) => s.id)
              : plotType === 'cv'
                ? cv.series.map((s) => s.id)
                : plotType === 'symmetric'
                  ? symmetric.series.map((s) => s.id)
                  : eis.series.map((s) => s.id);

      const seriesStyles: SeriesStyle[] = ids.map((id, i) => ({
        id,
        name: id,
        visible: true,
        color: colors[i % colors.length],
        lineStyle: 'solid',
        lineWidthPt: 1.2,
        marker: 'circle',
        markerSizePt: 2.2,
        markerEvery: 2,
      }));

      const res = renderPlotSvg({
        plotType,
        cycling,
        gcd,
        dqdvResults,
        rate,
        cv,
        eis,
        symmetric,
        style,
        algo: DEFAULT_ALGO_CONFIG,
        seriesStyles,
      });

      expect(res.svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
      expect(res.svg).toContain('width="89mm"');
      expect(res.svg).toContain('height="66mm"');
      expect(res.svg).not.toContain('NaN');
      expect(res.svg).not.toContain('Infinity');
      if (plotType === 'cycling' || plotType === 'gcd' || plotType === 'dqdv') {
        expect(res.svg).toContain('<tspan baseline-shift="super"');
      }
      if (plotType === 'eis') {
        expect(res.svg).toContain('id="eis-inset"');
        expect(res.warning).toBeUndefined();
      }
    }
  });

  it('buildCyclingFromTable aggregates point-level records per cycle and skips Rest steps', () => {
    const raw = [
      'Cycle Index, Step Type, Specific Capacity(mAh/g)',
      '1, Rest, 0',
      '1, CC_Chg, 100',
      '1, CC_Chg, 200',
      '1, Rest, 200',
      '1, CC_DChg, 90',
      '1, CC_DChg, 180',
      '2, CC_Chg, 182',
      '2, CC_DChg, 180',
    ].join('\n');

    const table = parseCsvText(raw, 'point_level.csv');
    const detected = autoDetectMapping(table.headers, table.rows, 'cycling');

    const cathode = buildCyclingFromTable(table, detected.mapping, 'cathode');
    expect(cathode.series[0].points.length).toBe(2);
    expect(cathode.series[0].points[0].chargeCap).toBeCloseTo(200);
    expect(cathode.series[0].points[0].dischargeCap).toBeCloseTo(180);
    expect(cathode.series[0].points[0].ce).toBeCloseTo(90);

    const anode = buildCyclingFromTable(table, detected.mapping, 'anode');
    expect(anode.series[0].points[0].ce).toBeCloseTo((200 / 180) * 100, 3);
  });

  it('renders panelTag and respects custom tick counts and empty/hidden series safely', () => {
    const cycling = createDemoCyclingDataset();
    const gcd = createDemoGcdDataset();
    const rate = createDemoRateDataset();
    const cv = createDemoCvDataset();
    const eis = createDemoEisDataset();
    const symmetric = createDemoSymmetricDataset();
    const dqdvResults = computeDqDv(gcd.cycles, [1], {
      voltageStepMv: 5,
      smoothWindow: 15,
      polyOrder: 2,
    });

    const taggedStyle = {
      ...createDefaultStyleConfig('cycling', 'nature'),
      panelTag: '(a)',
      xTickCount: 3,
      yTickCount: 7,
    };
    const tagged = renderPlotSvg({
      plotType: 'cycling',
      cycling,
      gcd,
      dqdvResults,
      rate,
      cv,
      eis,
      symmetric,
      style: taggedStyle,
      algo: DEFAULT_ALGO_CONFIG,
      seriesStyles: cycling.series.map((s) => ({
        id: s.id,
        name: s.name,
        visible: true,
        color: '#2563EB',
        lineStyle: 'solid' as const,
        lineWidthPt: 1.2,
        marker: 'circle' as const,
        markerSizePt: 2.2,
        markerEvery: 10,
      })),
    });
    expect(tagged.svg).toContain('id="panel-tag"');
    expect(tagged.svg).toContain('(a)');
    expect(tagged.svg).not.toContain('NaN');

    // 空系列 / 全隐藏边界安全测试（全部 7 张图）
    const emptyCycling = { sourceName: 'empty', isDemo: false, series: [] };
    const emptyGcd = { sourceName: 'empty', isDemo: false, sampleName: '', cycles: [] };
    const emptyRate = { sourceName: 'empty', isDemo: false, stages: [], series: [] };
    const emptyCv = { sourceName: 'empty', isDemo: false, yUnitLabel: '', series: [] };
    const emptyEis = { sourceName: 'empty', isDemo: false, series: [] };
    const emptySym = { sourceName: 'empty', isDemo: false, series: [] };

    const allTypes: PlotType[] = ['cycling', 'gcd', 'dqdv', 'rate', 'cv', 'eis', 'symmetric'];
    for (const pt of allTypes) {
      const res = renderPlotSvg({
        plotType: pt,
        cycling: emptyCycling,
        gcd: emptyGcd,
        dqdvResults: [],
        rate: emptyRate,
        cv: emptyCv,
        eis: emptyEis,
        symmetric: emptySym,
        style: createDefaultStyleConfig(pt, 'nature'),
        algo: DEFAULT_ALGO_CONFIG,
        seriesStyles: [],
      });
      expect(res.svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
      expect(res.svg).not.toContain('NaN');
      expect(res.svg).not.toContain('Infinity');
    }
  });
});

describe('Codex blind-review regression suite', () => {
  it('maps Discharge Capacity before Charge Capacity correctly without ICE 100% collision', () => {
    const raw = [
      'Cycle,Discharge Capacity,Charge Capacity',
      '1,80,100',
      '2,80,82',
    ].join('\n');
    const table = parseCsvText(raw, 'dis_first.csv');
    const detected = autoDetectMapping(table.headers, table.rows, 'cycling');
    expect(detected.confidence).toBe('high');
    expect(detected.mapping.dischargeCap).toBe(1);
    expect(detected.mapping.chargeCap).toBe(2);

    const ds = buildCyclingFromTable(table, detected.mapping, 'cathode');
    expect(ds.series[0].points[0].dischargeCap).toBeCloseTo(80);
    expect(ds.series[0].points[0].chargeCap).toBeCloseTo(100);
    expect(ds.series[0].points[0].ce).toBeCloseTo(80);
  });

  it('keeps blank CE/capacity cells as NaN instead of coercing to 0', () => {
    const raw = [
      'Cycle,Charge Capacity,Discharge Capacity,CE',
      '1,100,80,',
    ].join('\n');
    const table = parseCsvText(raw, 'blank_ce.csv');
    const detected = autoDetectMapping(table.headers, table.rows, 'cycling');
    const ds = buildCyclingFromTable(table, detected.mapping, 'cathode');
    expect(ds.series[0].points[0].ce).toBeCloseTo(80);
  });

  it('produces zero false peaks on perfectly linear Q(V) in dQ/dV', () => {
    const charge = Array.from({ length: 101 }, (_, i) => ({ x: i, y: 3 + i * 0.005 }));
    const res = computeDqDv([{ cycle: 1, charge, discharge: [] }], [1], {
      voltageStepMv: 5,
      smoothWindow: 15,
      polyOrder: 2,
    });
    expect(res[0].oxPeak).toBeNull();
    expect(res[0].chargeCurve.every((p) => Math.abs(p.y - 200) < 1e-2)).toBe(true);
  });

  it('estimates EIS Modified Rct accurately and rejects pure diffusion line', () => {
    const eis = createDemoEisDataset();
    const metrics = computeEisMetrics(eis, []);
    const modItem = metrics.items.find((it) => it.label === 'NCM811-Modified');
    expect(modItem).toBeDefined();
    const match = /Rct ≈ ([\d.]+)/.exec(modItem!.value);
    expect(match).not.toBeNull();
    const rctEst = Number(match![1]);
    expect(rctEst).toBeGreaterThan(20);
    expect(rctEst).toBeLessThan(36);

    const lineOnly = {
      sourceName: 'line.csv',
      isDemo: false,
      series: [
        {
          id: 'l1',
          name: 'WarburgOnly',
          points: Array.from({ length: 10 }, (_, i) => ({ zRe: i + 1, zImNeg: i + 1 })),
        },
      ],
    };
    const lineMetrics = computeEisMetrics(lineOnly, []);
    expect(lineMetrics.items[0].value).toBe('无法估算');
  });

  it('rejects monotonic CV curve without fake peaks', () => {
    const monoCv = {
      sourceName: 'mono.csv',
      isDemo: false,
      yUnitLabel: 'A g^-1',
      series: [
        {
          id: 'm1',
          name: 'Slope',
          scanRateMvS: 0.1,
          points: Array.from({ length: 30 }, (_, i) => ({ x: 2.8 + i * 0.05, y: 0.1 + i * 0.02 })),
        },
      ],
    };
    const metrics = computeCvMetrics(monoCv, []);
    expect(metrics.items[0].value).toBe('未检出明显峰');
  });

  it('preserves freqHz in buildEisFromTable and handles 200k-point CV without stack overflow', () => {
    const raw = [
      "Freq/Hz, Z'/ohm, Z\"/ohm",
      '1.0e5, 3.1, -0.5',
      '1.0e3, 12.0, -8.0',
      '1.0e1, 30.0, -4.0',
    ].join('\n');
    const table = parseCsvText(raw, 'eis_freq.csv');
    const auto = autoDetectMapping(table.headers, table.rows, 'eis');
    const ds = buildEisFromTable(table, auto.mapping, auto.invertZimSuggested);
    expect(ds.series[0].points[0].freqHz).toBeCloseTo(1e5);

    const bigCv = {
      sourceName: 'big.csv',
      isDemo: false,
      yUnitLabel: 'A g^-1',
      series: [
        {
          id: 'big1',
          name: 'Big',
          scanRateMvS: 0.1,
          points: Array.from({ length: 200000 }, (_, i) => ({
            x: 2.8 + (i % 1000) * 0.0015,
            y: Math.sin(i / 500),
          })),
        },
      ],
    };
    const rendered = renderPlotSvg({
      plotType: 'cv',
      cycling: { sourceName: '', isDemo: false, series: [] },
      gcd: { sourceName: '', isDemo: false, sampleName: '', cycles: [] },
      dqdvResults: [],
      rate: { sourceName: '', isDemo: false, stages: [], series: [] },
      cv: bigCv,
      eis: { sourceName: '', isDemo: false, series: [] },
      symmetric: { sourceName: '', isDemo: false, series: [] },
      style: createDefaultStyleConfig('cv', 'nature'),
      algo: DEFAULT_ALGO_CONFIG,
      seriesStyles: [],
    });
    expect(rendered.svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
  });

  it('round-trips GCD CSV Branch column accurately and derives CE on electrode switch', () => {
    const gcd = createDemoGcdDataset();
    const lines = ['Cycle,Branch,Capacity_mAh_g,Voltage_V'];
    const c1 = gcd.cycles[0];
    for (const p of c1.charge) lines.push(`1,Charge,${p.x.toFixed(4)},${p.y.toFixed(5)}`);
    for (const p of c1.discharge) lines.push(`1,Discharge,${p.x.toFixed(4)},${p.y.toFixed(5)}`);
    const table = parseCsvText(lines.join('\n'), 'gcd_rt.csv');
    const auto = autoDetectMapping(table.headers, table.rows, 'gcd');
    const parsed = buildGcdFromTable(table, auto.mapping);
    expect(parsed.cycles[0].charge.length).toBe(c1.charge.length);
    expect(parsed.cycles[0].discharge.length).toBe(c1.discharge.length);

    const base = {
      sourceName: 'sw.csv',
      isDemo: false,
      series: [
        {
          id: 's1',
          name: 'S1',
          points: [{ cycle: 1, chargeCap: 100, dischargeCap: 80, ce: 80, hasSeparateCaps: true }],
        },
      ],
    };
    const anodeDerived = deriveCyclingDataset(base, 'anode', 1);
    expect(anodeDerived.series[0].points[0].ce).toBeCloseTo(125);
  });

  it('renders H_2O subscript cleanly, escapes CSV cells, and rejects invalid theme JSON', () => {
    expect(renderRichSpans('H_2O')).toBe('H<tspan baseline-shift="sub" font-size="72%">2</tspan>O');
    expect(renderRichSpans('NCM_811_sample', false)).toBe('NCM_811_sample');
    expect(escapeCsvCell('A,B"C')).toBe('"A,B""C"');
    expect(escapeCsvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(() => validateThemeObject({ widthMm: 89, heightMm: 66, fontFamily: 'Arial" onload="alert(1)' })).toThrow();
    expect(() => validateThemeObject({ widthMm: 89, heightMm: 66, fontFamily: 'Arial', xAxis: null })).toThrow();
  });

  it('computes distinct initial and return Rate stage averages for true recovery rate', () => {
    const rate = createDemoRateDataset();
    const metrics = computeRateMetrics(rate, []);
    // 演示数据各样品回切 0.1 C 容量均低于首段 0.1 C，绝不能合并成同一个桶算出 100.0%
    for (const item of metrics.items) {
      expect(item.value).not.toBe('100.0% 恢复率');
      expect(item.value).toMatch(/^\d+\.\d% 恢复率$/);
    }
  });
});

describe('VoltPlot v0.3 units, UTF-16, CC+CV, and CV multi-cycle', () => {
  it('converts mAh + mg, mV, and kOhm accurately to standard units', () => {
    expect(toStandardCapacityMahG(0.8, 'mAh', 4)).toBeCloseTo(200);
    expect(toStandardCapacityMahG(0.0008, 'Ah', 4)).toBeCloseTo(200);
    expect(toStandardCapacityMahG(800, 'uAh', 4)).toBeCloseTo(200);
    expect(toStandardVoltageV(3700, 'mV')).toBeCloseTo(3.7);
    expect(toStandardImpedanceOhm(0.05, 'kohm')).toBeCloseTo(50);
    expect(toStandardImpedanceOhm(500, 'mohm')).toBeCloseTo(0.5);
  });

  it('retains independent unit sub-row and triggers needsMassForCapacity for mAh', () => {
    const raw = [
      'Cycle, Voltage, Capacity',
      '(no), (mV), (mAh)',
      '1, 3700, 0.80',
      '2, 3680, 0.79',
    ].join('\n');
    const table = parseCsvText(raw, 'two_row_header.csv');
    expect(table.columnUnits).toEqual(['(no)', '(mV)', '(mAh)']);
    expect(table.rows.length).toBe(2);

    const detected = autoDetectMapping(table.headers, table.rows, 'cycling', {
      columnUnits: table.columnUnits,
      preambleText: table.preambleText,
    });
    expect(detected.detectedUnits.voltage).toBe('mV');
    expect(detected.detectedUnits.capacity).toBe('mAh');
    expect(detected.needsMassForCapacity).toBe(true);
    expect(detected.confidence).toBe('medium');
  });

  it('decodes UTF-16LE BOM buffer with Chinese headers accurately', () => {
    const str = '\uFEFF循环序号\t放电比容量(mAh/g)\n1\t195.5\n2\t194.8';
    const bytes = new Uint8Array(str.length * 2);
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      bytes[i * 2] = code & 0xff;
      bytes[i * 2 + 1] = (code >> 8) & 0xff;
    }
    const decoded = decodeFileBuffer(bytes.buffer);
    expect(decoded.encoding).toBe('UTF-16LE');
    const table = parseCsvText(decoded.text, 'utf16.txt', decoded.encoding);
    expect(table.headers[0]).toContain('循环序号');
    expect(table.rows.length).toBe(2);
  });

  it('accumulates CC+CV capacity resets without double-counting cumulative capacity', () => {
    const resetCsv = [
      'Cycle Index, Step Type, Voltage(V), Specific Capacity(mAh/g)',
      '1, CC_Chg, 3.5, 0',
      '1, CC_Chg, 3.9, 100',
      '1, CC_Chg, 4.3, 150',
      '1, CV_Chg, 4.3, 0',
      '1, CV_Chg, 4.3, 10',
      '1, CV_Chg, 4.3, 20',
      '1, CC_DChg, 4.2, 0',
      '1, CC_DChg, 3.0, 160',
      '2, CC_Chg, 3.5, 0',
      '2, CC_Chg, 4.3, 162',
      '2, CC_DChg, 3.0, 160',
    ].join('\n');
    const tReset = parseCsvText(resetCsv, 'cc_cv_reset.csv');
    const mReset = autoDetectMapping(tReset.headers, tReset.rows, 'cycling');
    const cycReset = buildCyclingFromTable(tReset, mReset.mapping, 'cathode', DEFAULT_IMPORT_UNITS);
    expect(cycReset.series[0].points[0].chargeCap).toBeCloseTo(170);
    expect(cycReset.series[0].points[0].dischargeCap).toBeCloseTo(160);

    const gcdReset = buildGcdFromTable(tReset, mReset.mapping, DEFAULT_IMPORT_UNITS);
    const maxChgCap = Math.max(...gcdReset.cycles[0].charge.map((p) => p.x));
    expect(maxChgCap).toBeCloseTo(170);

    // 已经累计递增的 CC+CV 数据（CV 从 150 接到 170）绝不能误累加为 320
    const cumCsv = [
      'Cycle Index, Step Type, Voltage(V), Specific Capacity(mAh/g)',
      '1, CC_Chg, 3.5, 0',
      '1, CC_Chg, 4.3, 150',
      '1, CV_Chg, 4.3, 160',
      '1, CV_Chg, 4.3, 170',
      '1, CC_DChg, 3.0, 160',
      '2, CC_Chg, 4.3, 162',
      '2, CC_DChg, 3.0, 160',
    ].join('\n');
    const tCum = parseCsvText(cumCsv, 'cc_cv_cum.csv');
    const mCum = autoDetectMapping(tCum.headers, tCum.rows, 'cycling');
    const cycCum = buildCyclingFromTable(tCum, mCum.mapping, 'cathode', DEFAULT_IMPORT_UNITS);
    expect(cycCum.series[0].points[0].chargeCap).toBeCloseTo(170);
  });

  it('splits multi-cycle CV by voltage reversal and extracts CHI preamble scan rate', () => {
    const lines = [
      'CHI660E Cyclic Voltammetry',
      'Scan Rate (V/s) = 0.0002',
      '',
      'Potential/V, Current_Density(A/g)',
    ];
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i <= 20; i++) lines.push(`${(2.8 + i * 0.075).toFixed(3)}, ${(0.2 * Math.sin(i / 5)).toFixed(4)}`);
      for (let i = 20; i >= 0; i--) lines.push(`${(2.8 + i * 0.075).toFixed(3)}, ${(-0.2 * Math.sin(i / 5)).toFixed(4)}`);
    }
    const table = parseCsvText(lines.join('\n'), 'cv_3cyc.csv');
    const auto = autoDetectMapping(table.headers, table.rows, 'cv', {
      columnUnits: table.columnUnits,
      preambleText: table.preambleText,
    });
    const ds = buildCvFromTable(table, auto.mapping, auto.detectedUnits);
    expect(ds.series.length).toBe(3);
    expect(ds.series[0].scanRateMvS).toBeCloseTo(0.2);
  });

  it('applies dashed lineStyle in Rate and EIS SVG rendering', () => {
    const cycling = createDemoCyclingDataset();
    const gcd = createDemoGcdDataset();
    const rate = createDemoRateDataset();
    const cv = createDemoCvDataset();
    const eis = createDemoEisDataset();
    const symmetric = createDemoSymmetricDataset();

    const eisDashed = renderPlotSvg({
      plotType: 'eis',
      cycling,
      gcd,
      dqdvResults: [],
      rate,
      cv,
      eis,
      symmetric,
      style: createDefaultStyleConfig('eis', 'nature'),
      algo: DEFAULT_ALGO_CONFIG,
      seriesStyles: eis.series.map((s) => ({
        id: s.id,
        name: s.name,
        visible: true,
        color: '#2563EB',
        lineStyle: 'dashed' as const,
        lineWidthPt: 1.2,
        marker: 'none' as const,
        markerSizePt: 2.0,
        markerEvery: 2,
      })),
    });
    expect(eisDashed.svg).toContain('stroke-dasharray=');

    const rateDashed = renderPlotSvg({
      plotType: 'rate',
      cycling,
      gcd,
      dqdvResults: [],
      rate,
      cv,
      eis,
      symmetric,
      style: createDefaultStyleConfig('rate', 'nature'),
      algo: DEFAULT_ALGO_CONFIG,
      seriesStyles: rate.series.map((s) => ({
        id: s.id,
        name: s.name,
        visible: true,
        color: '#2563EB',
        lineStyle: 'dashed' as const,
        lineWidthPt: 1.2,
        marker: 'none' as const,
        markerSizePt: 2.0,
        markerEvery: 1,
      })),
    });
    expect(rateDashed.svg).toContain('stroke-dasharray=');
  });
});

describe('VoltPlot v0.4 reference electrodes, symmetric V-t, and CV b-value', () => {
  it('renders Zn/Zn^2+ reference electrode label with superscript 2+', () => {
    const label = getVoltageAxisLabel('zn');
    expect(label).toBe('Voltage (V vs. Zn/Zn^2+)');
    expect(renderRichSpans(label)).toContain('<tspan baseline-shift="super" font-size="72%">2+</tspan>');
    expect(getVoltageAxisLabel('rhe')).toBe('Potential (V vs. RHE)');
  });

  it('parses h / min / s numeric values and HH:MM:SS / DD:HH:MM:SS durations to hours', () => {
    expect(parseTimeToHours(2.5, 'h')).toBeCloseTo(2.5);
    expect(parseTimeToHours(150, 'min')).toBeCloseTo(2.5);
    expect(parseTimeToHours(9000, 's')).toBeCloseTo(2.5);
    expect(parseTimeToHours('02:30:00', 'h')).toBeCloseTo(2.5);
    expect(parseTimeToHours('01:02:30:00', 'h')).toBeCloseTo(26.5);
    expect(parseTimeToHours('', 'h')).toBeNaN();
  });

  it('auto-detects and parses symmetric cell CSV with HH:MM:SS time and mV voltage', () => {
    const raw = [
      'Time, Voltage(mV)',
      '00:00:00, 30',
      '01:00:00, 28',
      '02:00:00, -29',
      '03:00:00, -27',
    ].join('\n');
    const table = parseCsvText(raw, 'sym_zn.csv');
    const auto = autoDetectMapping(table.headers, table.rows, 'symmetric', {
      columnUnits: table.columnUnits,
      preambleText: table.preambleText,
    });
    expect(auto.missingRequired).toEqual([]);
    expect(auto.detectedUnits.voltage).toBe('mV');

    const ds = buildSymmetricFromTable(table, auto.mapping, auto.detectedUnits);
    expect(ds.series[0].points.length).toBe(4);
    expect(ds.series[0].points[1].timeH).toBeCloseTo(1);
    expect(ds.series[0].points[1].voltageV).toBeCloseTo(0.028);
    expect(ds.series[0].points[2].voltageV).toBeCloseTo(-0.029);
  });

  it('computes symmetric cell metrics and renders dual zoom-in insets cleanly', () => {
    const sym = createDemoSymmetricDataset();
    const metrics = computeSymmetricMetrics(sym, []);
    expect(metrics.items.length).toBe(2);
    expect(metrics.items[0].value).toContain('1000 h');

    const res = renderPlotSvg({
      plotType: 'symmetric',
      cycling: { sourceName: '', isDemo: false, series: [] },
      gcd: { sourceName: '', isDemo: false, sampleName: '', cycles: [] },
      dqdvResults: [],
      rate: { sourceName: '', isDemo: false, stages: [], series: [] },
      cv: { sourceName: '', isDemo: false, yUnitLabel: '', series: [] },
      eis: { sourceName: '', isDemo: false, series: [] },
      symmetric: sym,
      style: createDefaultStyleConfig('symmetric', 'nature'),
      algo: DEFAULT_ALGO_CONFIG,
      seriesStyles: [],
    });
    expect(res.svg).toContain('id="sym-inset-1"');
    expect(res.svg).toContain('id="sym-inset-2"');
    expect(res.svg).not.toContain('NaN');
    expect(res.svg).not.toContain('Infinity');
  });

  it('fits CV multi-rate b-value close to synthetic exponent 0.62 and renders inset', () => {
    const cv = createDemoCvDataset();
    const bFit = computeCvBValue(cv, []);
    expect(bFit.ox).not.toBeNull();
    expect(bFit.red).not.toBeNull();
    expect(Math.abs(bFit.ox!.b - 0.62)).toBeLessThan(0.05);
    expect(Math.abs(bFit.red!.b - 0.62)).toBeLessThan(0.05);
    expect(bFit.ox!.r2).toBeGreaterThan(0.99);
    expect(bFit.red!.r2).toBeGreaterThan(0.99);

    const res = renderPlotSvg({
      plotType: 'cv',
      cycling: { sourceName: '', isDemo: false, series: [] },
      gcd: { sourceName: '', isDemo: false, sampleName: '', cycles: [] },
      dqdvResults: [],
      rate: { sourceName: '', isDemo: false, stages: [], series: [] },
      cv,
      eis: { sourceName: '', isDemo: false, series: [] },
      symmetric: { sourceName: '', isDemo: false, series: [] },
      cvBValue: bFit,
      style: createDefaultStyleConfig('cv', 'nature'),
      algo: DEFAULT_ALGO_CONFIG,
      seriesStyles: [],
    });
    expect(res.svg).toContain('id="cv-bvalue-inset"');
    expect(res.svg).toContain('baseline-shift="sub"');
    expect(res.svg).not.toContain('NaN');
  });
});
