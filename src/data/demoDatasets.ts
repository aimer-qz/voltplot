import type {
  CvDataset,
  CyclingDataset,
  EisDataset,
  GcdCycleData,
  GcdDataset,
  PlotType,
  Point2D,
  RateDataset,
  RateStage,
  SymmetricDataset,
} from '../types/electrochem';

/** 可复现确定性伪随机数生成器（LCG），保证演示数据与测试完全稳定 */
function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gaussianNoise(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** 1. 演示循环性能数据：NCM811 三组改性对比（200 圈） */
export function createDemoCyclingDataset(): CyclingDataset {
  const rng = createSeededRng(20261220);
  const configs = [
    { id: 'ncm-mod', name: 'NCM811-Modified', initCap: 204.5, retention200: 0.892, ice: 0.916, ceBase: 99.78 },
    { id: 'ncm-coat', name: 'NCM811-Coated', initCap: 199.0, retention200: 0.818, ice: 0.901, ceBase: 99.55 },
    { id: 'ncm-pris', name: 'NCM811-Pristine', initCap: 193.5, retention200: 0.684, ice: 0.878, ceBase: 99.12 },
  ];

  return {
    sourceName: 'Demo_NCM811_Cycling_200c.csv',
    isDemo: true,
    series: configs.map((cfg) => {
      const points = [];
      for (let c = 1; c <= 200; c++) {
        const t = (c - 1) / 199;
        const decay = 1 - (1 - cfg.retention200) * Math.pow(t, 0.88);
        const ripple = gaussianNoise(rng) * 0.45;
        const dischargeCap = Math.max(10, cfg.initCap * decay + ripple);

        let ce: number;
        if (c === 1) {
          ce = cfg.ice * 100;
        } else if (c <= 6) {
          const ramp = (c - 1) / 5;
          ce = (cfg.ice + (cfg.ceBase / 100 - cfg.ice) * Math.pow(ramp, 0.42)) * 100;
        } else {
          ce = Math.min(99.98, Math.max(96.5, cfg.ceBase + gaussianNoise(rng) * 0.14));
        }
        const chargeCap = dischargeCap / (ce / 100);
        points.push({ cycle: c, chargeCap, dischargeCap, ce });
      }
      return { id: cfg.id, name: cfg.name, points };
    }),
  };
}

/**
 * 基于多平台 Fermi/Sigmoid 物理模型生成单圈高仿真充放电曲线
 * 确保 dQ/dV 计算后呈现 3 个清晰真实的 NCM811 相变氧化还原峰（H1-M, M-H2, H2-H3）
 */
function synthesizeGcdCycle(
  cycle: number,
  capScale: number,
  polarizationV: number,
  rng: () => number
): GcdCycleData {
  // NCM811 典型三对相变峰 (V, 权重, 宽度)
  const peaks = [
    { e0: 3.715, w: 0.46, s: 0.048 }, // H1 -> M 主峰
    { e0: 4.015, w: 0.25, s: 0.055 }, // M -> H2 次峰
    { e0: 4.215, w: 0.29, s: 0.036 }, // H2 -> H3 尖锐高电压峰
  ];

  const qTotal = (v: number, polShift: number): number => {
    let sum = 0;
    for (const p of peaks) {
      const z = (v - (p.e0 + polShift)) / p.s;
      sum += p.w * (1 / (1 + Math.exp(-z)));
    }
    return sum;
  };

  const vMin = 2.8;
  const vMax = 4.35;
  const nPts = 220;

  const qChgMin = qTotal(vMin, polarizationV * 0.5);
  const qChgMax = qTotal(vMax, polarizationV * 0.5);
  const charge: Point2D[] = [];
  for (let i = 0; i <= nPts; i++) {
    const vBase = vMin + ((vMax - vMin) * i) / nPts;
    const norm = (qTotal(vBase, polarizationV * 0.5) - qChgMin) / (qChgMax - qChgMin);
    const q = Math.max(0, norm * capScale * 1.018);
    // 叠加微采样电压噪点（便于直观演示 dQ/dV 平滑窗口效果）
    const vNoisy = vBase + gaussianNoise(rng) * 0.0011;
    charge.push({ x: q, y: vNoisy });
  }

  const qDisMin = qTotal(vMin, -polarizationV * 0.5);
  const qDisMax = qTotal(vMax, -polarizationV * 0.5);
  const discharge: Point2D[] = [];
  for (let i = 0; i <= nPts; i++) {
    const vBase = vMax - ((vMax - vMin) * i) / nPts;
    const norm = (qDisMax - qTotal(vBase, -polarizationV * 0.5)) / (qDisMax - qDisMin);
    const q = Math.max(0, norm * capScale);
    const vNoisy = vBase + gaussianNoise(rng) * 0.0011;
    discharge.push({ x: q, y: vNoisy });
  }

  return { cycle, charge, discharge };
}

/** 2. 演示 GCD 与 dQ/dV 同源逐点充放电数据 */
export function createDemoGcdDataset(): GcdDataset {
  const rng = createSeededRng(20261221);
  const cycleSpecs = [
    { cycle: 1, cap: 204.2, pol: 0.045 },
    { cycle: 2, cap: 203.1, pol: 0.042 },
    { cycle: 50, cap: 196.4, pol: 0.064 },
    { cycle: 100, cap: 189.2, pol: 0.088 },
    { cycle: 200, cap: 178.5, pol: 0.128 },
  ];

  return {
    sourceName: 'Demo_NCM811_GCD_dQdV.csv',
    isDemo: true,
    sampleName: 'NCM811-Modified',
    cycles: cycleSpecs.map((spec) => synthesizeGcdCycle(spec.cycle, spec.cap, spec.pol, rng)),
  };
}

/** 3. 演示倍率性能数据（7 阶梯 × 5 圈） */
export function createDemoRateDataset(): RateDataset {
  const rng = createSeededRng(20261222);
  const stageLabels = ['0.1 C', '0.2 C', '0.5 C', '1 C', '2 C', '5 C', '0.1 C'];
  const stages: RateStage[] = stageLabels.map((label, idx) => ({
    label,
    startCycle: idx * 5 + 1,
    endCycle: (idx + 1) * 5,
  }));

  const configs = [
    {
      id: 'rate-mod',
      name: 'NCM811-Modified',
      caps: [204, 195, 183, 171, 156, 132, 200],
    },
    {
      id: 'rate-coat',
      name: 'NCM811-Coated',
      caps: [198, 186, 170, 154, 135, 106, 190],
    },
    {
      id: 'rate-pris',
      name: 'NCM811-Pristine',
      caps: [192, 176, 152, 128, 102, 68, 177],
    },
  ];

  return {
    sourceName: 'Demo_NCM811_Rate_Test.csv',
    isDemo: true,
    stages,
    series: configs.map((cfg) => {
      const points = [];
      let cycle = 1;
      for (let sIdx = 0; sIdx < stages.length; sIdx++) {
        const base = cfg.caps[sIdx];
        for (let k = 0; k < 5; k++) {
          const dischargeCap = Math.max(5, base - k * 0.45 + gaussianNoise(rng) * 0.8);
          const ce = cycle === 1 ? 91.2 : Math.min(99.9, 99.5 + gaussianNoise(rng) * 0.25);
          points.push({
            cycle,
            dischargeCap,
            chargeCap: dischargeCap / (ce / 100),
            ce,
            stageLabel: stages[sIdx].label,
          });
          cycle++;
        }
      }
      return { id: cfg.id, name: cfg.name, points };
    }),
  };
}

/** 4. 演示 CV 循环伏安曲线（4 组扫速，含扩散峰与极化偏移） */
export function createDemoCvDataset(): CvDataset {
  const rates = [0.1, 0.2, 0.5, 1.0];
  const vMin = 2.8;
  const vMax = 4.35;
  const halfPts = 140;

  return {
    sourceName: 'Demo_NCM811_CV_MultiRate.csv',
    isDemo: true,
    yUnitLabel: 'Current Density (A g^-1)',
    series: rates.map((rate) => {
      const scale = Math.pow(rate / 0.1, 0.62);
      const shift = Math.log10(rate / 0.1) * 0.042;
      const capBg = 0.045 * (rate / 0.1);
      const points: Point2D[] = [];

      // 正扫（氧化，电流为正）
      for (let i = 0; i <= halfPts; i++) {
        const v = vMin + ((vMax - vMin) * i) / halfPts;
        const p1 = 0.62 * Math.exp(-Math.pow((v - (3.76 + shift)) / 0.085, 2));
        const p2 = 0.24 * Math.exp(-Math.pow((v - (4.03 + shift * 0.8)) / 0.09, 2));
        const p3 = 0.31 * Math.exp(-Math.pow((v - (4.22 + shift * 0.6)) / 0.065, 2));
        const edge = Math.min(1, (v - vMin) / 0.18);
        const cur = (p1 + p2 + p3) * scale + capBg * edge;
        points.push({ x: v, y: cur });
      }
      // 反扫（还原，电流为负）
      for (let i = 0; i <= halfPts; i++) {
        const v = vMax - ((vMax - vMin) * i) / halfPts;
        const p1 = -0.58 * Math.exp(-Math.pow((v - (3.67 - shift)) / 0.09, 2));
        const p2 = -0.21 * Math.exp(-Math.pow((v - (3.95 - shift * 0.8)) / 0.095, 2));
        const p3 = -0.27 * Math.exp(-Math.pow((v - (4.16 - shift * 0.6)) / 0.072, 2));
        const edge = Math.min(1, (vMax - v) / 0.18);
        const cur = (p1 + p2 + p3) * scale - capBg * edge;
        points.push({ x: v, y: cur });
      }

      return {
        id: `cv-${rate}`,
        name: `${rate} mV s⁻¹`,
        scanRateMvS: rate,
        points,
      };
    }),
  };
}

/**
 * 5. 演示 EIS 奈奎斯特图
 * 基于真实 Randles + CPE + Warburg 复阻抗解析解：
 * Z(ω) = Rs + 1 / (1 / (Rct + Zw(ω)) + Q*(jω)^n)
 */
export function createDemoEisDataset(): EisDataset {
  const configs = [
    { id: 'eis-mod', name: 'NCM811-Modified', rs: 3.1, rct: 28.5, sigma: 24, n: 0.88, q: 1.6e-5 },
    { id: 'eis-coat', name: 'NCM811-Coated', rs: 4.2, rct: 54.0, sigma: 32, n: 0.86, q: 1.4e-5 },
    { id: 'eis-pris', name: 'NCM811-Pristine', rs: 5.8, rct: 96.5, sigma: 42, n: 0.83, q: 1.2e-5 },
  ];

  const freqCount = 65;
  const fMax = 1e5;
  const fMin = 0.02;

  return {
    sourceName: 'Demo_NCM811_EIS_Nyquist.csv',
    isDemo: true,
    series: configs.map((cfg) => {
      const points = [];
      for (let i = 0; i < freqCount; i++) {
        const logF = Math.log10(fMax) - (i / (freqCount - 1)) * (Math.log10(fMax) - Math.log10(fMin));
        const freq = Math.pow(10, logF);
        const w = 2 * Math.PI * freq;

        // Warburg 阻抗: Zw = sigma / sqrt(w) * (1 - j)
        const wCoeff = cfg.sigma / Math.sqrt(w);
        const fRe = cfg.rct + wCoeff;
        const fIm = -wCoeff;

        // 法拉第导纳 Yf = 1 / (fRe + j*fIm)
        const fDen = fRe * fRe + fIm * fIm;
        const yfRe = fRe / fDen;
        const yfIm = -fIm / fDen;

        // CPE 导纳 Ycpe = Q * w^n * (cos(nπ/2) + j*sin(nπ/2))
        const cpeMag = cfg.q * Math.pow(w, cfg.n);
        const angle = (cfg.n * Math.PI) / 2;
        const ycRe = cpeMag * Math.cos(angle);
        const ycIm = cpeMag * Math.sin(angle);

        const yRe = yfRe + ycRe;
        const yIm = yfIm + ycIm;
        const yDen = yRe * yRe + yIm * yIm;

        const zRe = cfg.rs + yRe / yDen;
        const zIm = -yIm / yDen;
        points.push({ zRe, zImNeg: -zIm, freqHz: freq });
      }
      return { id: cfg.id, name: cfg.name, points };
    }),
  };
}

/**
 * 6. 演示对称电池 V-t 过电位长循环数据（Zn||Zn 1 mA cm⁻² / 1 mAh cm⁻²）
 * Modified：稳定循环 1000 h，过电位维持 ~28 mV；
 * Bare：初始 ~58 mV 并逐渐极化至 ~78 mV，约 340 h 突发软短路掉压。
 */
export function createDemoSymmetricDataset(): SymmetricDataset {
  const rng = createSeededRng(20261224);

  const buildCell = (
    id: string,
    name: string,
    totalHours: number,
    baseOverpotV: number,
    driftPerKh: number,
    shortCircuitAtH: number | null
  ) => {
    const points: { timeH: number; voltageV: number }[] = [];
    const halfCycleH = 1.0; // 每 1 h 翻转一次极性（周期 2 h）
    const stepsPerHalf = 10; // 在放大窗 10 h 内每周期 20 个真实方波采样点，保证清晰成核峰与平台

    for (let tIdx = 0; tIdx <= Math.round(totalHours / halfCycleH); tIdx++) {
      const baseT = tIdx * halfCycleH;
      const sign = tIdx % 2 === 0 ? 1 : -1;
      for (let k = 0; k < stepsPerHalf; k++) {
        const timeH = baseT + (k / stepsPerHalf) * halfCycleH;
        if (timeH > totalHours) break;
        const frac = k / stepsPerHalf;
        // 典型 Zn 沉积/剥离微成核过电位尖峰
        const nuc = frac === 0 ? 1.24 : frac === 0.1 ? 1.08 : 1.0;
        let amp = baseOverpotV + driftPerKh * (timeH / 1000);
        if (shortCircuitAtH !== null && timeH >= shortCircuitAtH) {
          // 软短路后电压骤降至 ~8 mV 并伴随不规则微震荡
          amp = 0.0075 + Math.abs(gaussianNoise(rng)) * 0.0028;
        } else {
          amp = Math.max(0.012, amp * nuc + gaussianNoise(rng) * 0.0014);
        }
        points.push({ timeH: Number(timeH.toFixed(3)), voltageV: Number((sign * amp).toFixed(5)) });
      }
    }
    return {
      id,
      name,
      currentDensityLabel: '1 mA cm⁻² / 1 mAh cm⁻²',
      points,
    };
  };

  return {
    sourceName: 'Demo_ZnZn_Symmetric_1000h.csv',
    isDemo: true,
    series: [
      buildCell('sym-mod', 'Modified Zn||Zn', 1000, 0.028, 0.004, null),
      buildCell('sym-bare', 'Bare Zn||Zn', 420, 0.056, 0.068, 340),
    ],
  };
}

/** 生成可供用户一键下载并反向测试上传解析链路的仿真 CSV 样例 */
export function generateSampleCsvContent(plotType: PlotType): {
  filename: string;
  content: string;
} {
  if (plotType === 'symmetric') {
    const sym = createDemoSymmetricDataset().series[0];
    const lines = [
      'Neware BTS Symmetric Cell (Sample)',
      'Condition: 1 mA cm-2 / 1 mAh cm-2 (Zn||Zn)',
      'Time(h), Voltage(V)',
    ];
    for (const p of sym.points) {
      lines.push(`${p.timeH.toFixed(3)}, ${p.voltageV.toFixed(5)}`);
    }
    return { filename: 'Sample_Neware_Sym_ZnZn.csv', content: lines.join('\n') };
  }
  if (plotType === 'eis') {
    const eis = createDemoEisDataset().series[0];
    const header = [
      'CHI660E Electrochemical Workstation',
      'Technique: A.C. Impedance',
      'Init E (V) = 3.80',
      '',
      "Freq/Hz, Z'/ohm, Z\"/ohm",
    ];
    const body = eis.points.map(
      (p) => `${(p.freqHz ?? 1).toExponential(3)}, ${p.zRe.toFixed(3)}, ${(-p.zImNeg).toFixed(3)}`
    );
    return { filename: 'Sample_CHI_EIS_Raw.csv', content: [...header, ...body].join('\n') };
  }

  if (plotType === 'cv') {
    const cv = createDemoCvDataset().series[1];
    const header = [
      'CHI660E Cyclic Voltammetry',
      'Scan Rate (V/s) = 0.0002',
      '',
      'Potential/V, Current_Density(A/g)',
    ];
    const body = cv.points.map((p) => `${p.x.toFixed(4)}, ${p.y.toFixed(5)}`);
    return { filename: 'Sample_CHI_CV_0.2mVs.csv', content: [...header, ...body].join('\n') };
  }

  if (plotType === 'gcd' || plotType === 'dqdv') {
    const gcd = createDemoGcdDataset();
    const lines = ['Cycle Index, Step Type, Voltage(V), Specific Capacity(mAh/g)'];
    for (const c of gcd.cycles) {
      for (const p of c.charge) {
        lines.push(`${c.cycle}, CC_Chg, ${p.y.toFixed(5)}, ${p.x.toFixed(4)}`);
      }
      for (const p of c.discharge) {
        lines.push(`${c.cycle}, CC_DChg, ${p.y.toFixed(5)}, ${p.x.toFixed(4)}`);
      }
    }
    return { filename: 'Sample_Neware_GCD_Cycles.csv', content: lines.join('\n') };
  }

  if (plotType === 'rate') {
    const rate = createDemoRateDataset().series[0];
    const lines = ['Cycle Index, Rate, Charge Cap(mAh/g), Discharge Cap(mAh/g), CE(%)'];
    for (const p of rate.points) {
      lines.push(
        `${p.cycle}, ${p.stageLabel}, ${p.chargeCap.toFixed(2)}, ${p.dischargeCap.toFixed(2)}, ${p.ce.toFixed(2)}`
      );
    }
    return { filename: 'Sample_Neware_Rate.csv', content: lines.join('\n') };
  }

  // cycling
  const cyc = createDemoCyclingDataset().series[0];
  const lines = [
    'Neware BTS Export (Sample)',
    'Active Mass (mg): 4.20',
    'Cycle Index, Charge Spec Cap(mAh/g), Discharge Spec Cap(mAh/g), Coulombic Efficiency(%)',
  ];
  for (const p of cyc.points) {
    lines.push(
      `${p.cycle}, ${p.chargeCap.toFixed(2)}, ${p.dischargeCap.toFixed(2)}, ${p.ce.toFixed(2)}`
    );
  }
  return { filename: 'Sample_Neware_Cycling_200c.csv', content: lines.join('\n') };
}
