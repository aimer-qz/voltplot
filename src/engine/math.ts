import type { Point2D } from '../types/electrochem';

export interface NiceTickResult {
  min: number;
  max: number;
  step: number;
  major: number[];
  minor: number[];
}

function niceNum(range: number, round: boolean): number {
  if (range <= 0 || !Number.isFinite(range)) return 1;
  const exponent = Math.floor(Math.log10(range));
  const fraction = range / Math.pow(10, exponent);
  let niceFraction: number;
  if (round) {
    if (fraction < 1.5) niceFraction = 1;
    else if (fraction < 3) niceFraction = 2;
    else if (fraction < 7) niceFraction = 5;
    else niceFraction = 10;
  } else {
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
  }
  return niceFraction * Math.pow(10, exponent);
}

/** 单次循环累计极值，忽略非有限值，彻底避免 Math.min(...arr) 展开触发调用栈溢出 */
export function minMax(values: number[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (min === Infinity || max === -Infinity) return [0, 1];
  return [min, max];
}

/** 消除浮点累加误差（如 0.30000000000000004） */
export function cleanFloat(value: number, step: number): number {
  if (Math.abs(value) < Math.abs(step) * 1e-9) return 0;
  const digits = Math.max(0, Math.min(8, Math.ceil(-Math.log10(Math.abs(step))) + 2));
  return Number(value.toFixed(digits));
}

/**
 * Heckbert Nice Numbers 刻度生成算法
 * 支持显式锁定边界（如手动设定 min/max），并同时输出主刻度与次刻度。
 */
export function niceTicks(
  rawMin: number,
  rawMax: number,
  targetCount = 5,
  options?: { lockMin?: boolean; lockMax?: boolean; minorDivisions?: number }
): NiceTickResult {
  let min = Number.isFinite(rawMin) ? rawMin : 0;
  let max = Number.isFinite(rawMax) ? rawMax : 1;

  if (min > max) {
    const tmp = min;
    min = max;
    max = tmp;
  }
  if (Math.abs(max - min) < 1e-12) {
    const pad = Math.abs(min) > 1e-6 ? Math.abs(min) * 0.2 : 1;
    if (!options?.lockMin) min -= pad;
    if (!options?.lockMax) max += pad;
    if (Math.abs(max - min) < 1e-12) max = min + 1;
  }

  const safeTarget = Math.max(2, Math.round(targetCount));
  const range = niceNum(max - min, false);
  const step = niceNum(range / (safeTarget - 1), true);

  const axisMin = options?.lockMin ? min : cleanFloat(Math.floor(min / step) * step, step);
  const axisMax = options?.lockMax ? max : cleanFloat(Math.ceil(max / step) * step, step);

  const major: number[] = [];
  const startTick = Math.ceil((axisMin - step * 1e-9) / step) * step;
  for (let t = startTick; t <= axisMax + step * 1e-9; t += step) {
    const v = cleanFloat(t, step);
    if (v >= axisMin - step * 1e-7 && v <= axisMax + step * 1e-7) {
      major.push(v);
    }
    if (major.length > 40) break;
  }

  // 次刻度：按 step 的首位数字智能决定 2 等分或 4/5 等分
  const exp = Math.floor(Math.log10(step));
  const lead = Math.round(step / Math.pow(10, exp));
  const divs = options?.minorDivisions ?? (lead === 2 ? 4 : lead === 5 ? 5 : 2);
  const minorStep = step / divs;
  const minor: number[] = [];

  if (divs > 1) {
    const minorStart = Math.floor(axisMin / minorStep) * minorStep;
    for (let t = minorStart; t <= axisMax + minorStep * 1e-9; t += minorStep) {
      const v = cleanFloat(t, minorStep);
      if (v < axisMin - minorStep * 1e-7 || v > axisMax + minorStep * 1e-7) continue;
      const isMajor = major.some((m) => Math.abs(m - v) < minorStep * 1e-4);
      if (!isMajor) minor.push(v);
      if (minor.length > 160) break;
    }
  }

  return { min: axisMin, max: axisMax, step, major, minor };
}

/** 格式化科研刻度数字（去掉冗余零，极小/极大值用科学计数） */
export function formatTickValue(value: number, step: number): string {
  if (Math.abs(value) < 1e-12) return '0';
  const absV = Math.abs(value);
  if (absV >= 1e5 || (absV > 0 && absV < 1e-3)) {
    return value.toExponential(1).replace(/\.0e/, 'e');
  }
  const decimals = step < 1 ? Math.max(0, Math.min(4, Math.ceil(-Math.log10(step)))) : 0;
  const str = value.toFixed(decimals);
  return decimals > 0 ? str.replace(/\.?0+$/, '') : str;
}

/** 高斯消元求小方阵逆矩阵 */
function invertMatrix(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  const aug: number[][] = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > maxAbs) {
        maxAbs = Math.abs(aug[r][col]);
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-14) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }
    const pivot = aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = 0; j < 2 * n; j++) aug[r][j] -= factor * aug[col][j];
    }
  }

  return aug.map((row) => row.slice(n));
}

/**
 * 计算 Savitzky-Golay 卷积核系数
 * 通过 (A^T A)^-1 A^T 求解多项式最小二乘拟合
 */
export function computeSavitzkyGolayCoeffs(
  windowSize: number,
  polyOrder = 2,
  derivOrder = 0
): number[] {
  let win = Math.max(3, Math.round(windowSize));
  if (win % 2 === 0) win += 1;
  const order = Math.max(1, Math.min(polyOrder, win - 1));
  const half = (win - 1) / 2;
  const cols = order + 1;

  // 构建 Vandermonde 设计矩阵 A (win x cols)
  const A: number[][] = [];
  for (let i = -half; i <= half; i++) {
    const row: number[] = [];
    for (let p = 0; p < cols; p++) {
      row.push(Math.pow(i, p));
    }
    A.push(row);
  }

  // 计算 A^T * A (cols x cols)
  const ATA: number[][] = Array.from({ length: cols }, () => Array(cols).fill(0));
  for (let r = 0; r < cols; r++) {
    for (let c = 0; c < cols; c++) {
      let sum = 0;
      for (let k = 0; k < win; k++) sum += A[k][r] * A[k][c];
      ATA[r][c] = sum;
    }
  }

  const ATAInv = invertMatrix(ATA);
  if (!ATAInv) {
    // 极端退化情况回退均值平滑
    return Array(win).fill(1 / win);
  }

  // 取 derivOrder 对应的阶乘系数乘以第 derivOrder 行
  let factorial = 1;
  for (let k = 2; k <= derivOrder; k++) factorial *= k;

  const coeffs: number[] = [];
  for (let k = 0; k < win; k++) {
    let val = 0;
    for (let c = 0; c < cols; c++) {
      val += ATAInv[derivOrder][c] * A[k][c];
    }
    coeffs.push(val * factorial);
  }
  return coeffs;
}

/**
 * 对等间距序列执行 Savitzky-Golay 平滑（点对称线性外推，确保纯线性序列零边界失真）
 */
export function savitzkyGolayFilter(
  values: number[],
  windowSize: number,
  polyOrder = 2
): number[] {
  const n = values.length;
  if (n < 5) return [...values];

  let win = Math.max(5, Math.round(windowSize));
  if (win % 2 === 0) win += 1;
  if (win > n) {
    win = n % 2 === 0 ? n - 1 : n;
  }
  if (win < 5) return [...values];

  const order = Math.min(polyOrder, win - 2);
  const coeffs = computeSavitzkyGolayCoeffs(win, order, 0);
  const half = (win - 1) / 2;

  const sampleExtended = (idx: number): number => {
    if (idx < 0) {
      const m = Math.min(n - 1, -idx);
      return 2 * values[0] - values[m];
    }
    if (idx >= n) {
      const m = Math.max(0, 2 * n - 2 - idx);
      return 2 * values[n - 1] - values[m];
    }
    return values[idx];
  };

  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -half; k <= half; k++) {
      acc += coeffs[k + half] * sampleExtended(i + k);
    }
    out[i] = Number.isFinite(acc) ? acc : values[i];
  }
  return out;
}

/**
 * 一步 Savitzky-Golay 平滑一阶导数（点对称线性外推边界）
 * 相比先平滑再差分再平滑：纯线性 Q(V) 导数处处严格恒定无假峰，且二/三阶对峰形保真有真实差异。
 */
export function savitzkyGolayDerivative(
  values: number[],
  step: number,
  windowSize: number,
  polyOrder = 2
): number[] {
  const n = values.length;
  if (n < 3 || step <= 0) return new Array<number>(n).fill(0);

  let win = Math.max(5, Math.round(windowSize));
  if (win % 2 === 0) win += 1;
  if (win > n) {
    win = n % 2 === 0 ? n - 1 : n;
  }
  if (win < 5) {
    // 极端短序列回退标准差分
    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      if (i === 0) out[i] = (values[1] - values[0]) / step;
      else if (i === n - 1) out[i] = (values[n - 1] - values[n - 2]) / step;
      else out[i] = (values[i + 1] - values[i - 1]) / (2 * step);
    }
    return out;
  }

  const order = Math.max(1, Math.min(polyOrder, win - 1));
  const coeffs = computeSavitzkyGolayCoeffs(win, order, 1);
  const half = (win - 1) / 2;

  const sampleExtended = (idx: number): number => {
    if (idx < 0) {
      const m = Math.min(n - 1, -idx);
      return 2 * values[0] - values[m];
    }
    if (idx >= n) {
      const m = Math.max(0, 2 * n - 2 - idx);
      return 2 * values[n - 1] - values[m];
    }
    return values[idx];
  };

  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -half; k <= half; k++) {
      acc += coeffs[k + half] * sampleExtended(i + k);
    }
    const deriv = acc / step;
    out[i] = Number.isFinite(deriv) ? deriv : 0;
  }
  return out;
}

/**
 * 将可能存在重复 x、非单调抖动的散点按 x 升序聚合去重后做等步长线性插值重采样
 * 彻底避免 dQ/dV 计算时 dV=0 除零爆炸
 */
export function resampleMonotonic(
  x: number[],
  y: number[],
  step: number
): { x: number[]; y: number[] } {
  if (x.length < 2 || y.length < 2 || step <= 0) return { x: [], y: [] };

  const pairs: Point2D[] = [];
  const len = Math.min(x.length, y.length);
  for (let i = 0; i < len; i++) {
    if (Number.isFinite(x[i]) && Number.isFinite(y[i])) {
      pairs.push({ x: x[i], y: y[i] });
    }
  }
  if (pairs.length < 2) return { x: [], y: [] };

  pairs.sort((a, b) => a.x - b.x);

  // 以聚簇锚点 anchorX 合并极近/相同 x 的点（防止链式合并漂移整个电压平台）
  const eps = Math.max(1e-7, step * 1e-3);
  const ux: number[] = [];
  const uy: number[] = [];
  let anchorX = pairs[0].x;
  let sumX = pairs[0].x;
  let sumY = pairs[0].y;
  let count = 1;

  for (let i = 1; i < pairs.length; i++) {
    if (pairs[i].x - anchorX <= eps) {
      sumX += pairs[i].x;
      sumY += pairs[i].y;
      count += 1;
    } else {
      ux.push(sumX / count);
      uy.push(sumY / count);
      anchorX = pairs[i].x;
      sumX = pairs[i].x;
      sumY = pairs[i].y;
      count = 1;
    }
  }
  ux.push(sumX / count);
  uy.push(sumY / count);

  if (ux.length < 2) return { x: [], y: [] };

  const minX = ux[0];
  const maxX = ux[ux.length - 1];
  const totalSpan = maxX - minX;
  if (totalSpan < 1e-9) return { x: [], y: [] };
  const effectiveStep =
    totalSpan < step * 2 ? totalSpan / Math.max(8, ux.length - 1) : step;

  const gridX: number[] = [];
  const gridY: number[] = [];
  let seg = 0;

  for (let gx = minX; gx <= maxX + effectiveStep * 1e-7; gx += effectiveStep) {
    const cx = Math.min(gx, maxX);
    while (seg < ux.length - 2 && ux[seg + 1] < cx) seg++;
    const x0 = ux[seg];
    const x1 = ux[seg + 1];
    const t = x1 > x0 ? (cx - x0) / (x1 - x0) : 0;
    const cy = uy[seg] + t * (uy[seg + 1] - uy[seg]);
    gridX.push(cx);
    gridY.push(cy);
    if (gridX.length > 5000) break;
  }

  // 补齐末尾端点（避免截掉不足一个步长的尾部）
  if (gridX.length > 0 && maxX - gridX[gridX.length - 1] > effectiveStep * 0.25 && gridX.length <= 5000) {
    gridX.push(maxX);
    gridY.push(uy[uy.length - 1]);
  }

  return { x: gridX, y: gridY };
}

/**
 * Largest-Triangle-Three-Buckets (LTTB) 视觉保真降采样
 * 超大文件时显著减少 SVG path 节点数且保留峰谷特征
 */
export function lttbDownsample(points: Point2D[], threshold: number): Point2D[] {
  const n = points.length;
  if (threshold >= n || threshold <= 2) return points;

  const sampled: Point2D[] = [points[0]];
  const bucketSize = (n - 2) / (threshold - 2);
  let a = 0;

  for (let i = 0; i < threshold - 2; i++) {
    const avgStart = Math.floor((i + 1) * bucketSize) + 1;
    const avgEnd = Math.min(Math.floor((i + 2) * bucketSize) + 1, n);
    let avgX = 0;
    let avgY = 0;
    const avgLen = Math.max(1, avgEnd - avgStart);
    for (let j = avgStart; j < avgEnd; j++) {
      avgX += points[j].x;
      avgY += points[j].y;
    }
    avgX /= avgLen;
    avgY /= avgLen;

    const rangeStart = Math.floor(i * bucketSize) + 1;
    const rangeEnd = Math.min(Math.floor((i + 1) * bucketSize) + 1, n - 1);

    const pointA = points[a];
    let maxArea = -1;
    let nextA = rangeStart;
    for (let j = rangeStart; j < rangeEnd; j++) {
      const area = Math.abs(
        (pointA.x - avgX) * (points[j].y - pointA.y) -
          (pointA.x - points[j].x) * (avgY - pointA.y)
      );
      if (area > maxArea) {
        maxArea = area;
        nextA = j;
      }
    }
    sampled.push(points[nextA]);
    a = nextA;
  }

  sampled.push(points[n - 1]);
  return sampled;
}

export interface DetectedPeak {
  index: number;
  x: number;
  y: number;
  prominence: number;
}

/** 局部极值 + 显著度过滤寻峰 */
export function detectPeaks(
  x: number[],
  y: number[],
  polarity: 'positive' | 'negative',
  minProminenceFrac = 0.08
): DetectedPeak[] {
  const n = Math.min(x.length, y.length);
  if (n < 5) return [];

  const signed = polarity === 'positive' ? y : y.map((v) => -v);
  let globalMin = Infinity;
  let globalMax = -Infinity;
  for (let i = 0; i < n; i++) {
    if (signed[i] < globalMin) globalMin = signed[i];
    if (signed[i] > globalMax) globalMax = signed[i];
  }
  const span = globalMax - globalMin;
  // 平坦/常数导数序列（如纯线性 Q(V)）直接返回无峰，避免浮点微抖动产生假峰
  if (!Number.isFinite(span) || span <= 1e-6 * Math.max(1, Math.abs(globalMax))) {
    return [];
  }
  const threshold = span * minProminenceFrac;

  const peaks: DetectedPeak[] = [];
  for (let i = 2; i < n - 2; i++) {
    const v = signed[i];
    if (v <= 0) continue;
    if (v >= signed[i - 1] && v >= signed[i + 1] && v > signed[i - 2] && v > signed[i + 2]) {
      // 估算左右局部最低点计算简易显著度
      let leftMin = v;
      for (let l = i - 1; l >= Math.max(0, i - 30); l--) {
        if (signed[l] < leftMin) leftMin = signed[l];
        if (signed[l] > v) break;
      }
      let rightMin = v;
      for (let r = i + 1; r <= Math.min(n - 1, i + 30); r++) {
        if (signed[r] < rightMin) rightMin = signed[r];
        if (signed[r] > v) break;
      }
      const prominence = v - Math.max(leftMin, rightMin);
      if (prominence >= threshold) {
        peaks.push({ index: i, x: x[i], y: y[i], prominence });
      }
    }
  }

  peaks.sort((a, b) => Math.abs(b.y) - Math.abs(a.y));
  return peaks;
}
