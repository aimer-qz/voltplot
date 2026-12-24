import type {
  AlgoConfig,
  CvBValueFit,
  CvDataset,
  CyclingDataset,
  DqDvCycleResult,
  EisDataset,
  ElectrodeMode,
  GcdCycleData,
  GcdDataset,
  MetricItem,
  MetricsSummary,
  PlotType,
  Point2D,
  RateDataset,
  SeriesStyle,
  SymmetricDataset,
} from '../types/electrochem';
import { detectPeaks, minMax, resampleMonotonic, savitzkyGolayDerivative } from './math';

/** 计算活性物质质量修正倍率（若同时填写原始质量与目标质量） */
export function getMassScaleFactor(algo: AlgoConfig): number {
  if (
    algo.originalMassMg &&
    algo.activeMassMg &&
    algo.originalMassMg > 0 &&
    algo.activeMassMg > 0
  ) {
    return algo.originalMassMg / algo.activeMassMg;
  }
  return 1;
}

/** 应用质量重算到 Cycling 数据集 */
export function scaleCyclingDataset(dataset: CyclingDataset, factor: number): CyclingDataset {
  if (Math.abs(factor - 1) < 1e-9) return dataset;
  return {
    ...dataset,
    series: dataset.series.map((s) => ({
      ...s,
      points: s.points.map((p) => ({
        ...p,
        chargeCap: p.chargeCap * factor,
        dischargeCap: p.dischargeCap * factor,
      })),
    })),
  };
}

/** 应用质量重算到 GCD 数据集 */
export function scaleGcdDataset(dataset: GcdDataset, factor: number): GcdDataset {
  if (Math.abs(factor - 1) < 1e-9) return dataset;
  return {
    ...dataset,
    cycles: dataset.cycles.map((c) => ({
      ...c,
      charge: c.charge.map((p) => ({ x: p.x * factor, y: p.y })),
      discharge: c.discharge.map((p) => ({ x: p.x * factor, y: p.y })),
    })),
  };
}

/** 应用质量重算到 Rate 数据集 */
export function scaleRateDataset(dataset: RateDataset, factor: number): RateDataset {
  if (Math.abs(factor - 1) < 1e-9) return dataset;
  return {
    ...dataset,
    series: dataset.series.map((s) => ({
      ...s,
      points: s.points.map((p) => ({
        ...p,
        dischargeCap: p.dischargeCap * factor,
        chargeCap: p.chargeCap * factor,
      })),
    })),
  };
}

/**
 * 统一派生 Cycling 数据集（按圈号升序 + 应用质量倍率 + 按正/负极模式同步重算 CE），
 * 确保切换电极模式后右轴 CE 曲线、摘要卡和 CSV 导出完全一致。
 */
export function deriveCyclingDataset(
  dataset: CyclingDataset,
  electrodeMode: ElectrodeMode,
  massFactor: number
): CyclingDataset {
  const scale = Math.abs(massFactor - 1) < 1e-9 ? 1 : massFactor;
  return {
    ...dataset,
    series: dataset.series.map((s) => {
      const sorted = [...s.points].sort((a, b) => a.cycle - b.cycle);
      return {
        ...s,
        points: sorted.map((p) => {
          const chargeCap = Number.isFinite(p.chargeCap) ? p.chargeCap * scale : NaN;
          const dischargeCap = Number.isFinite(p.dischargeCap) ? p.dischargeCap * scale : NaN;
          let ce = p.ce;
          const canComputeFromCaps =
            p.hasSeparateCaps !== false &&
            Number.isFinite(chargeCap) &&
            Number.isFinite(dischargeCap);
          if (canComputeFromCaps) {
            if (electrodeMode === 'cathode') {
              ce = chargeCap > 1e-6 ? (dischargeCap / chargeCap) * 100 : NaN;
            } else {
              ce = dischargeCap > 1e-6 ? (chargeCap / dischargeCap) * 100 : NaN;
            }
          }
          return { ...p, chargeCap, dischargeCap, ce };
        }),
      };
    }),
  };
}

/**
 * 计算单条支路的 dQ/dV 曲线：
 * 1) 按电压聚合去重并等步长重采样（彻底消除 dV=0 除零与平台链式漂移）
 * 2) 一步 Savitzky-Golay 平滑一阶导数（点对称线性外推边界，纯线性 Q(V) 导数恒定无假峰）
 * 3) 保留真实带符号导数，仅在放电支路（原始 Q(V) 随 V 下降）按电化学惯例呈现负向峰
 */
function computeBranchDqDv(
  branch: Point2D[],
  expectedSign: 1 | -1,
  voltageStepMv: number,
  smoothWindow: number,
  polyOrder: 2 | 3
): Point2D[] {
  if (branch.length < 6) return [];

  const stepV = Math.max(0.001, Math.min(0.05, voltageStepMv / 1000));
  const voltages = branch.map((p) => p.y);
  const caps = branch.map((p) => p.x);

  const resampled = resampleMonotonic(voltages, caps, stepV);
  const n = resampled.x.length;
  if (n < 7) return [];

  const realStep = (resampled.x[n - 1] - resampled.x[0]) / Math.max(1, n - 1);
  if (!Number.isFinite(realStep) || realStep <= 1e-9) return [];

  const deriv = savitzkyGolayDerivative(resampled.y, realStep, smoothWindow, polyOrder);

  // 仅依据支路整体真实斜率决定是否取反（避免逐点 Math.abs 掩盖异常回退）
  const netDeltaQ = resampled.y[n - 1] - resampled.y[0];
  const branchSign = netDeltaQ >= 0 ? 1 : -1;
  const factor = branchSign * expectedSign;

  const out: Point2D[] = [];
  const trim = n > 10 ? 1 : 0;
  for (let i = trim; i < n - trim; i++) {
    out.push({ x: resampled.x[i], y: deriv[i] * factor });
  }
  return out;
}

/** 计算选定圈数的 dQ/dV 结果及主氧化/还原峰 */
export function computeDqDv(
  cycles: GcdCycleData[],
  selectedCycles: number[],
  options: { voltageStepMv: number; smoothWindow: number; polyOrder: 2 | 3 }
): DqDvCycleResult[] {
  const targetSet = new Set(selectedCycles);
  const activeCycles =
    selectedCycles.length > 0 ? cycles.filter((c) => targetSet.has(c.cycle)) : cycles.slice(0, 3);

  return activeCycles.map((cyc) => {
    const chargeCurve = computeBranchDqDv(
      cyc.charge,
      1,
      options.voltageStepMv,
      options.smoothWindow,
      options.polyOrder
    );
    const dischargeCurve = computeBranchDqDv(
      cyc.discharge,
      -1,
      options.voltageStepMv,
      options.smoothWindow,
      options.polyOrder
    );

    const oxPeaks = detectPeaks(
      chargeCurve.map((p) => p.x),
      chargeCurve.map((p) => p.y),
      'positive',
      0.12
    );
    const redPeaks = detectPeaks(
      dischargeCurve.map((p) => p.x),
      dischargeCurve.map((p) => p.y),
      'negative',
      0.12
    );

    const oxPeak =
      oxPeaks.length > 0
        ? { voltage: oxPeaks[0].x, intensity: oxPeaks[0].y, polarity: 'positive' as const }
        : null;
    const redPeak =
      redPeaks.length > 0
        ? { voltage: redPeaks[0].x, intensity: redPeaks[0].y, polarity: 'negative' as const }
        : null;

    const polarizationMv =
      oxPeak && redPeak ? Math.round((oxPeak.voltage - redPeak.voltage) * 1000) : null;

    return {
      cycle: cyc.cycle,
      chargeCurve,
      dischargeCurve,
      oxPeak,
      redPeak,
      polarizationMv,
    };
  });
}

/** 计算循环性能关键指标（严格区分正极 / 负极 ICE 定义） */
export function computeCyclingMetrics(
  dataset: CyclingDataset,
  algo: AlgoConfig,
  styles: SeriesStyle[]
): MetricsSummary {
  const items: MetricItem[] = [];
  const mdRows: string[] = [
    '| 样品 | 首圈容量 (mAh g⁻¹) | 首圈库伦效率 ICE (%) | 末圈保持率 (%) | 平均 CE (%) |',
    '| --- | ---: | ---: | ---: | ---: |',
  ];

  for (const s of dataset.series) {
    const st = styles.find((x) => x.id === s.id);
    if (st && !st.visible) continue;
    if (s.points.length === 0) continue;

    const displayName = st?.name ?? s.name;
    const sorted = [...s.points].sort((a, b) => a.cycle - b.cycle);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    // 正极先充后放：ICE = Q_dis / Q_chg；负极半电池先放后充：ICE = Q_chg / Q_dis
    const hasBothCaps =
      first.hasSeparateCaps !== false &&
      Number.isFinite(first.chargeCap) &&
      Number.isFinite(first.dischargeCap);
    const ice = hasBothCaps
      ? algo.electrodeMode === 'cathode'
        ? first.chargeCap > 1e-6
          ? (first.dischargeCap / first.chargeCap) * 100
          : NaN
        : first.dischargeCap > 1e-6
          ? (first.chargeCap / first.dischargeCap) * 100
          : NaN
      : Number.isFinite(first.ce)
        ? first.ce
        : NaN;

    const initCap =
      algo.electrodeMode === 'cathode' ? first.dischargeCap : first.chargeCap;
    const finalCap =
      algo.electrodeMode === 'cathode' ? last.dischargeCap : last.chargeCap;
    const retention =
      Number.isFinite(initCap) && Number.isFinite(finalCap) && initCap > 1e-6
        ? (finalCap / initCap) * 100
        : NaN;

    const steadyPoints = (sorted.length > 1 ? sorted.slice(1) : sorted).filter((p) =>
      Number.isFinite(p.ce)
    );
    const avgCe =
      steadyPoints.length > 0
        ? steadyPoints.reduce((acc, p) => acc + p.ce, 0) / steadyPoints.length
        : NaN;

    const fmt = (v: number, digits = 1) => (Number.isFinite(v) ? v.toFixed(digits) : '—');
    items.push({
      label: displayName,
      value: Number.isFinite(retention) ? `${retention.toFixed(1)}% 保持率` : '—',
      sub: `首圈 ${fmt(initCap)} · ICE ${fmt(ice)}% · 末圈 ${fmt(finalCap)} mAh g⁻¹`,
      color: st?.color,
    });
    mdRows.push(
      `| ${displayName} | ${fmt(initCap)} | ${fmt(ice, 2)} | ${fmt(retention)} | ${fmt(avgCe, 2)} |`
    );
  }

  return {
    title: algo.electrodeMode === 'cathode' ? '循环性能指标（正极模式）' : '循环性能指标（负极半电池模式）',
    note:
      algo.electrodeMode === 'cathode'
        ? 'ICE = Q_dis(1) / Q_chg(1)'
        : 'ICE = Q_chg(1) / Q_dis(1)',
    items,
    markdown: mdRows.join('\n'),
  };
}

/** 计算倍率性能指标与恢复率 */
export function computeRateMetrics(
  dataset: RateDataset,
  styles: SeriesStyle[]
): MetricsSummary {
  const items: MetricItem[] = [];
  const stageHeaders = dataset.stages.map((st) => st.label);
  const mdRows: string[] = [
    `| 样品 | ${stageHeaders.join(' | ')} | 恢复率 (%) |`,
    `| --- | ${stageHeaders.map(() => '---:').join(' | ')} | ---: |`,
  ];

  const normLabel = (lbl: string) => lbl.replace(/\s+/g, '').toLowerCase();

  for (const s of dataset.series) {
    const st = styles.find((x) => x.id === s.id);
    if (st && !st.visible) continue;
    const displayName = st?.name ?? s.name;

    // 按每个样品自身连续的倍率阶梯分段聚合（既区分首尾两个 0.1 C，也防多文件不同圈数协议串样品）
    const orderedPts = [...s.points]
      .filter((p) => Number.isFinite(p.dischargeCap))
      .sort((a, b) => a.cycle - b.cycle);
    const groupedRuns: { label: string; norm: string; sum: number; count: number }[] = [];
    for (const p of orderedPts) {
      const norm = normLabel(p.stageLabel || '');
      const prev = groupedRuns[groupedRuns.length - 1];
      if (prev && prev.norm === norm) {
        prev.sum += p.dischargeCap;
        prev.count += 1;
      } else {
        groupedRuns.push({ label: p.stageLabel || '', norm, sum: p.dischargeCap, count: 1 });
      }
    }

    const stageAvgs = dataset.stages.map((stage, idx) => {
      const targetNorm = normLabel(stage.label);
      const run = groupedRuns[idx];
      if (run && run.norm === targetNorm && run.count > 0) {
        return run.sum / run.count;
      }
      // 若多文件阶梯数不一致，按顺序匹配该样品中对应位置的同名阶梯
      const pts = orderedPts.filter(
        (p) => p.cycle >= stage.startCycle && p.cycle <= stage.endCycle && normLabel(p.stageLabel || '') === targetNorm
      );
      if (pts.length > 0) {
        return pts.reduce((acc, p) => acc + p.dischargeCap, 0) / pts.length;
      }
      return null;
    });

    const firstRun = groupedRuns[0];
    const lastRun = groupedRuns[groupedRuns.length - 1];
    const firstStage = dataset.stages[0];
    const isReturnToInitial =
      groupedRuns.length >= 2 &&
      Boolean(firstRun?.norm) &&
      firstRun.norm === lastRun?.norm;

    const firstVal = firstRun ? firstRun.sum / firstRun.count : null;
    const lastVal = lastRun ? lastRun.sum / lastRun.count : null;
    const recovery =
      isReturnToInitial && firstVal !== null && lastVal !== null && firstVal > 1e-6
        ? (lastVal / firstVal) * 100
        : null;
    const highIdx = Math.max(0, dataset.stages.length - 2);
    const highVal = stageAvgs[highIdx];

    items.push({
      label: displayName,
      value: recovery !== null ? `${recovery.toFixed(1)}% 恢复率` : '—',
      sub: `${firstRun?.label || firstStage?.label || '—'}: ${firstVal !== null ? firstVal.toFixed(1) : '—'} · ${dataset.stages[highIdx]?.label || '—'}: ${highVal !== null ? highVal.toFixed(1) : '—'} mAh g⁻¹`,
      color: st?.color,
    });

    mdRows.push(
      `| ${displayName} | ${stageAvgs.map((v) => (v !== null ? v.toFixed(1) : '—')).join(' | ')} | ${recovery !== null ? recovery.toFixed(1) : '—'} |`
    );
  }

  return {
    title: '倍率性能各阶梯均值 (mAh g⁻¹)',
    items,
    markdown: mdRows.join('\n'),
  };
}

/** 稳健几何估算 EIS 的 Rs 与 Rct（非等效电路拟合） */
export function computeEisMetrics(
  dataset: EisDataset,
  styles: SeriesStyle[]
): MetricsSummary {
  const items: MetricItem[] = [];
  const mdRows: string[] = [
    '| 样品 | Rs 估算 (Ω) | Rct 估算 (Ω) | 说明 |',
    '| --- | ---: | ---: | --- |',
  ];

  for (const s of dataset.series) {
    const st = styles.find((x) => x.id === s.id);
    if (st && !st.visible) continue;
    if (s.points.length < 5) continue;
    const displayName = st?.name ?? s.name;

    // 优先按频率降序（高频 → 低频），否则按实部升序
    const hasFreq = s.points.every((p) => typeof p.freqHz === 'number' && Number.isFinite(p.freqHz));
    const ordered = [...s.points].sort((a, b) =>
      hasFreq ? (b.freqHz ?? 0) - (a.freqHz ?? 0) : a.zRe - b.zRe
    );

    const rs = ordered[0].zRe;

    // 必须检出真正的局部极大值弧顶（两侧均有下降），纯扩散斜线不再强行报出虚假 Rct
    let peakIdx = -1;
    let peakIm = -Infinity;
    const scanEnd = Math.min(ordered.length - 2, Math.floor(ordered.length * 0.85));
    for (let i = 1; i < scanEnd; i++) {
      const prev = ordered[i - 1].zImNeg;
      const cur = ordered[i].zImNeg;
      const next = ordered[i + 1].zImNeg;
      if (cur >= prev && cur > next && cur > peakIm && cur > 0) {
        peakIm = cur;
        peakIdx = i;
      }
    }

    if (peakIdx === -1) {
      items.push({
        label: displayName,
        value: '无法估算',
        sub: `Rs ≈ ${Math.max(0, rs).toFixed(2)} Ω（未检出完整半圆）`,
        color: st?.color,
      });
      mdRows.push(`| ${displayName} | ${Math.max(0, rs).toFixed(2)} | — | 未检出完整半圆 |`);
      continue;
    }

    let valleyIdx = -1;
    let valleyIm = Infinity;
    for (let i = peakIdx + 1; i < ordered.length - 1; i++) {
      const cur = ordered[i].zImNeg;
      if (cur < valleyIm) {
        valleyIm = cur;
        valleyIdx = i;
      } else if (cur > valleyIm * 1.1 && i > peakIdx + 2) {
        break;
      }
    }

    const dSym = Math.max(0, 2 * (ordered[peakIdx].zRe - rs));
    const dValley = valleyIdx !== -1 ? Math.max(0, ordered[valleyIdx].zRe - rs) : dSym;
    // 若低频 Warburg 尾明显抬高谷点跨度，采用对称半圆直径避免 +50% 级高估
    const rct = dValley > dSym * 1.25 && dSym > 0 ? dSym : dValley;

    items.push({
      label: displayName,
      value: `Rct ≈ ${rct.toFixed(1)} Ω`,
      sub: `Rs ≈ ${Math.max(0, rs).toFixed(2)} Ω（几何估算）`,
      color: st?.color,
    });
    mdRows.push(`| ${displayName} | ${Math.max(0, rs).toFixed(2)} | ${rct.toFixed(1)} | 几何估算值 |`);
  }

  return {
    title: 'EIS 阻抗参数（几何估算值）',
    note: '仅基于实轴截距与半圆谷点估算，正式拟合请使用 ZView/RelaxIS',
    items,
    markdown: mdRows.join('\n'),
  };
}

/** 对多扫速 CV 曲线主峰电流做 log10(|i_p|) = b * log10(v) + c 最小二乘动力学拟合 */
export function computeCvBValue(
  dataset: CvDataset,
  styles: SeriesStyle[]
): { ox: CvBValueFit | null; red: CvBValueFit | null } {
  const oxPts: { logV: number; logI: number; scanRateMvS: number; peakCurrent: number }[] = [];
  const redPts: { logV: number; logI: number; scanRateMvS: number; peakCurrent: number }[] = [];

  for (const s of dataset.series) {
    const st = styles.find((x) => x.id === s.id);
    if (st && !st.visible) continue;
    if (!Number.isFinite(s.scanRateMvS) || s.scanRateMvS <= 0 || s.points.length < 5) continue;

    const xs = s.points.map((p) => p.x);
    const ys = s.points.map((p) => p.y);
    const oxPeaks = detectPeaks(xs, ys, 'positive', 0.12);
    const redPeaks = detectPeaks(xs, ys, 'negative', 0.12);
    const logV = Math.log10(s.scanRateMvS);

    if (oxPeaks.length > 0 && oxPeaks[0].y > 1e-9) {
      oxPts.push({ logV, logI: Math.log10(oxPeaks[0].y), scanRateMvS: s.scanRateMvS, peakCurrent: oxPeaks[0].y });
    }
    if (redPeaks.length > 0 && Math.abs(redPeaks[0].y) > 1e-9) {
      const absI = Math.abs(redPeaks[0].y);
      redPts.push({ logV, logI: Math.log10(absI), scanRateMvS: s.scanRateMvS, peakCurrent: absI });
    }
  }

  const fitLine = (
    polarity: 'ox' | 'red',
    pts: { logV: number; logI: number; scanRateMvS: number; peakCurrent: number }[]
  ): CvBValueFit | null => {
    if (pts.length < 3) return null;
    const distinctV = new Set(pts.map((p) => p.scanRateMvS.toFixed(6)));
    if (distinctV.size < 2) return null;

    const n = pts.length;
    const meanX = pts.reduce((a, p) => a + p.logV, 0) / n;
    const meanY = pts.reduce((a, p) => a + p.logI, 0) / n;
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    for (const p of pts) {
      const dx = p.logV - meanX;
      const dy = p.logI - meanY;
      sxx += dx * dx;
      sxy += dx * dy;
      syy += dy * dy;
    }
    if (sxx <= 1e-12) return null;
    const b = sxy / sxx;
    const intercept = meanY - b * meanX;
    let sse = 0;
    for (const p of pts) {
      const pred = b * p.logV + intercept;
      const err = p.logI - pred;
      sse += err * err;
    }
    const r2 = syy > 1e-12 ? Math.max(0, Math.min(1, 1 - sse / syy)) : 1;
    return {
      polarity,
      b,
      intercept,
      r2,
      points: [...pts].sort((a, c) => a.logV - c.logV),
    };
  };

  return {
    ox: fitLine('ox', oxPts),
    red: fitLine('red', redPts),
  };
}

/** 计算对称电池 V-t 过电位长循环关键指标（总时长 / 早期与后期过电位） */
export function computeSymmetricMetrics(
  dataset: SymmetricDataset,
  styles: SeriesStyle[]
): MetricsSummary {
  const items: MetricItem[] = [];
  const mdRows: string[] = [
    '| 样品 | 循环时长 (h) | 早期过电位 (mV) | 后期过电位 (mV) |',
    '| --- | ---: | ---: | ---: |',
  ];

  const quantile = (arr: number[], q: number) => {
    if (arr.length === 0) return NaN;
    const sorted = [...arr].sort((a, b) => a - b);
    const pos = Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q)));
    return sorted[pos];
  };

  for (const s of dataset.series) {
    const st = styles.find((x) => x.id === s.id);
    if (st && !st.visible) continue;
    if (s.points.length < 4) continue;
    const displayName = st?.name ?? s.name;

    const [tMin, tMax] = minMax(s.points.map((p) => p.timeH));
    const span = Math.max(0, tMax - tMin);
    const earlyEnd = tMin + span * 0.15;
    const lateStart = tMax - span * 0.2;

    const earlyAbs = s.points.filter((p) => p.timeH <= earlyEnd).map((p) => Math.abs(p.voltageV) * 1000);
    const lateAbs = s.points.filter((p) => p.timeH >= lateStart).map((p) => Math.abs(p.voltageV) * 1000);
    const earlyMv = quantile(earlyAbs, 0.85);
    const lateMv = quantile(lateAbs, 0.85);

    const fmt = (v: number, digits = 1) => (Number.isFinite(v) ? v.toFixed(digits) : '—');
    items.push({
      label: displayName,
      value: `${span.toFixed(0)} h · ≈ ${fmt(lateMv, 1)} mV`,
      sub: `早期 ${fmt(earlyMv, 1)} mV → 后期 ${fmt(lateMv, 1)} mV`,
      color: st?.color,
    });
    mdRows.push(`| ${displayName} | ${span.toFixed(1)} | ${fmt(earlyMv, 1)} | ${fmt(lateMv, 1)} |`);
  }

  return {
    title: '对称电池过电位与循环寿命摘要',
    note: '过电位取各时段 |V| 的 85 分位稳态估算值',
    items,
    markdown: mdRows.join('\n'),
  };
}

/** 计算 CV 各扫速主氧化/还原峰及动力学 b 值 */
export function computeCvMetrics(
  dataset: CvDataset,
  styles: SeriesStyle[]
): MetricsSummary {
  const items: MetricItem[] = [];
  const mdRows: string[] = [
    '| 曲线 | 氧化峰 E_ox (V) | 还原峰 E_red (V) | 峰电位差 ΔEp (mV) |',
    '| --- | ---: | ---: | ---: |',
  ];

  for (const s of dataset.series) {
    const st = styles.find((x) => x.id === s.id);
    if (st && !st.visible) continue;
    if (s.points.length < 5) continue;
    const displayName = st?.name ?? s.name;

    const xs = s.points.map((p) => p.x);
    const ys = s.points.map((p) => p.y);
    const oxPeaks = detectPeaks(xs, ys, 'positive', 0.12);
    const redPeaks = detectPeaks(xs, ys, 'negative', 0.12);
    const ox = oxPeaks.length > 0 ? oxPeaks[0] : null;
    const red = redPeaks.length > 0 ? redPeaks[0] : null;

    if (!ox && !red) {
      items.push({
        label: displayName,
        value: '未检出明显峰',
        sub: '曲线无显著氧化/还原局部极值',
        color: st?.color,
      });
      mdRows.push(`| ${displayName} | — | — | — |`);
      continue;
    }

    const deltaMv = ox && red ? Math.round(Math.abs(ox.x - red.x) * 1000) : null;
    items.push({
      label: displayName,
      value: deltaMv !== null ? `ΔEp = ${deltaMv} mV` : '单侧峰',
      sub: `Ox ${ox ? ox.x.toFixed(3) : '—'} V · Red ${red ? red.x.toFixed(3) : '—'} V`,
      color: st?.color,
    });
    mdRows.push(
      `| ${displayName} | ${ox ? ox.x.toFixed(3) : '—'} | ${red ? red.x.toFixed(3) : '—'} | ${deltaMv ?? '—'} |`
    );
  }

  const bFit = computeCvBValue(dataset, styles);
  let note: string | undefined;
  if (bFit.ox || bFit.red) {
    const oxStr = bFit.ox ? `Ox b = ${bFit.ox.b.toFixed(2)} (R²=${bFit.ox.r2.toFixed(3)})` : 'Ox —';
    const redStr = bFit.red ? `Red b = ${bFit.red.b.toFixed(2)} (R²=${bFit.red.r2.toFixed(3)})` : 'Red —';
    items.push({
      label: '动力学 b 值拟合',
      value: bFit.ox ? `b_ox = ${bFit.ox.b.toFixed(2)}` : `b_red = ${bFit.red!.b.toFixed(2)}`,
      sub: `${oxStr} · ${redStr}`,
      color: '#0F172A',
    });
    mdRows.push('');
    mdRows.push(`动力学 b 值（log|i| vs log v）：${oxStr}；${redStr}`);
    note = 'b≈0.5 偏扩散控制 · b≈1.0 偏电容控制';
  }

  return {
    title: 'CV 循环伏安峰位特征',
    note,
    items,
    markdown: mdRows.join('\n'),
  };
}

/** 计算当前激活图型的指标摘要 */
export function computeActiveMetrics(
  plotType: PlotType,
  data: {
    cycling: CyclingDataset;
    gcd: GcdDataset;
    dqdvResults: DqDvCycleResult[];
    rate: RateDataset;
    cv: CvDataset;
    eis: EisDataset;
    symmetric: SymmetricDataset;
  },
  algo: AlgoConfig,
  styles: SeriesStyle[]
): MetricsSummary {
  if (plotType === 'cycling') return computeCyclingMetrics(data.cycling, algo, styles);
  if (plotType === 'rate') return computeRateMetrics(data.rate, styles);
  if (plotType === 'eis') return computeEisMetrics(data.eis, styles);
  if (plotType === 'cv') return computeCvMetrics(data.cv, styles);
  if (plotType === 'symmetric') return computeSymmetricMetrics(data.symmetric, styles);

  if (plotType === 'dqdv') {
    const items: MetricItem[] = [];
    const mdRows = [
      '| 圈号 | 氧化峰 (V) | 还原峰 (V) | 极化电位差 ΔE (mV) |',
      '| --- | ---: | ---: | ---: |',
    ];
    for (const r of data.dqdvResults) {
      const st = styles.find((x) => x.id === `cyc-${r.cycle}`);
      if (st && !st.visible) continue;
      items.push({
        label: `Cycle ${r.cycle}`,
        value: r.polarizationMv !== null ? `ΔE = ${r.polarizationMv} mV` : '—',
        sub: `Ox ${r.oxPeak ? r.oxPeak.voltage.toFixed(3) : '—'} V · Red ${r.redPeak ? r.redPeak.voltage.toFixed(3) : '—'} V`,
        color: st?.color,
      });
      mdRows.push(
        `| ${r.cycle} | ${r.oxPeak ? r.oxPeak.voltage.toFixed(3) : '—'} | ${r.redPeak ? r.redPeak.voltage.toFixed(3) : '—'} | ${r.polarizationMv ?? '—'} |`
      );
    }
    return {
      title: 'dQ/dV 峰位与极化演化',
      note: `SG 平滑窗口 ${algo.dqdvSmoothWindow} · 重采样步长 ${algo.dqdvVoltageStepMv} mV`,
      items,
      markdown: mdRows.join('\n'),
    };
  }

  // GCD 摘要
  const items: MetricItem[] = [];
  const mdRows = [
    '| 圈号 | 充电容量 (mAh g⁻¹) | 放电容量 (mAh g⁻¹) | 电压区间 (V) |',
    '| --- | ---: | ---: | --- |',
  ];
  const selected = new Set(algo.selectedCycles);
  for (const c of data.gcd.cycles) {
    if (!selected.has(c.cycle)) continue;
    const st = styles.find((x) => x.id === `cyc-${c.cycle}`);
    if (st && !st.visible) continue;
    const [, chgCap] = c.charge.length ? minMax(c.charge.map((p) => p.x)) : [0, 0];
    const [, disCap] = c.discharge.length ? minMax(c.discharge.map((p) => p.x)) : [0, 0];
    const allV: number[] = [];
    for (const p of c.charge) allV.push(p.y);
    for (const p of c.discharge) allV.push(p.y);
    const [vMin, vMax] = allV.length ? minMax(allV) : [0, 0];
    items.push({
      label: st?.name ?? `Cycle ${c.cycle}`,
      value: `${disCap.toFixed(1)} mAh g⁻¹`,
      sub: `Chg ${chgCap.toFixed(1)} · ${vMin.toFixed(2)}–${vMax.toFixed(2)} V`,
      color: st?.color,
    });
    mdRows.push(
      `| ${c.cycle} | ${chgCap.toFixed(1)} | ${disCap.toFixed(1)} | ${vMin.toFixed(2)}–${vMax.toFixed(2)} |`
    );
  }
  return {
    title: 'GCD 充放电圈次摘要',
    items,
    markdown: mdRows.join('\n'),
  };
}
