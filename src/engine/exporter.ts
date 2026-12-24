import type {
  AxisConfig,
  CvDataset,
  CyclingDataset,
  DqDvCycleResult,
  EisDataset,
  GcdDataset,
  PlotStyleConfig,
  PlotType,
  RateDataset,
  SeriesStyle,
  SymmetricDataset,
} from '../types/electrochem';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 导出纯净可编辑矢量 SVG */
export function downloadSvg(svgString: string, filename: string): void {
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, filename.endsWith('.svg') ? filename : `${filename}.svg`);
}

/** 将 SVG 矢量字符串按物理毫米尺寸 × DPI 栅格化为 PNG Blob */
export async function renderSvgToPngBlob(
  svgString: string,
  widthMm: number,
  heightMm: number,
  dpi = 600
): Promise<Blob> {
  const rawW = (widthMm / 25.4) * dpi;
  const rawH = (heightMm / 25.4) * dpi;
  // 内存安全保护：单边上限 4800px
  const maxEdge = 4800;
  const scale = Math.min(1, maxEdge / Math.max(rawW, rawH));
  const targetW = Math.max(100, Math.round(rawW * scale));
  const targetH = Math.max(100, Math.round(rawH * scale));

  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('SVG 图像栅格化失败'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建 2D Canvas 上下文');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG 编码失败'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 导出按物理毫米尺寸 × 指定 DPI 渲染的超清 PNG（默认 600 DPI 期刊印刷级） */
export async function downloadHighResPng(
  svgString: string,
  widthMm: number,
  heightMm: number,
  dpi = 600,
  filename = 'voltplot-figure.png'
): Promise<void> {
  const pngBlob = await renderSvgToPngBlob(svgString, widthMm, heightMm, dpi);
  triggerDownload(pngBlob, filename.endsWith('.png') ? filename : `${filename}.png`);
}

/** 一键复制高清 PNG 到系统剪贴板（方便直接粘贴进 Word / PPT / 组会汇报） */
export async function copyHighResPngToClipboard(
  svgString: string,
  widthMm: number,
  heightMm: number,
  dpi = 300
): Promise<void> {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    throw new Error('当前浏览器环境不支持复制图片到剪贴板，请改用导出 PNG');
  }
  const pngBlob = await renderSvgToPngBlob(svgString, widthMm, heightMm, dpi);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
}

/** CSV 单元格安全转义：处理逗号/引号/换行，并对非数值公式前缀做防注入转义 */
export function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text) && !/^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** 导出清洗/计算后的规范数据表 CSV（含 dQ/dV 平滑导数结果，尊重显隐与改名） */
export function downloadProcessedCsv(
  plotType: PlotType,
  datasets: {
    cycling: CyclingDataset;
    gcd: GcdDataset;
    dqdvResults: DqDvCycleResult[];
    rate: RateDataset;
    cv: CvDataset;
    eis: EisDataset;
    symmetric: SymmetricDataset;
  },
  filename: string,
  options?: { seriesStyles?: SeriesStyle[]; selectedCycles?: number[] }
): void {
  const lines: string[] = [];
  const styleMap = new Map((options?.seriesStyles ?? []).map((s) => [s.id, s]));
  const selectedSet = options?.selectedCycles ? new Set(options.selectedCycles) : null;
  const row = (...cells: (string | number)[]) => cells.map(escapeCsvCell).join(',');

  if (plotType === 'cycling') {
    lines.push('Sample,Cycle,Charge_Cap_mAh_g,Discharge_Cap_mAh_g,CE_percent');
    for (const s of datasets.cycling.series) {
      const st = styleMap.get(s.id);
      if (st && !st.visible) continue;
      const name = st?.name ?? s.name;
      for (const p of s.points) {
        lines.push(
          row(
            name,
            p.cycle,
            Number.isFinite(p.chargeCap) ? p.chargeCap.toFixed(4) : '',
            Number.isFinite(p.dischargeCap) ? p.dischargeCap.toFixed(4) : '',
            Number.isFinite(p.ce) ? p.ce.toFixed(4) : ''
          )
        );
      }
    }
  } else if (plotType === 'gcd') {
    lines.push('Cycle,Branch,Capacity_mAh_g,Voltage_V');
    for (const c of datasets.gcd.cycles) {
      if (selectedSet && selectedSet.size > 0 && !selectedSet.has(c.cycle)) continue;
      const st = styleMap.get(`cyc-${c.cycle}`);
      if (st && !st.visible) continue;
      for (const p of c.charge) lines.push(row(c.cycle, 'Charge', p.x.toFixed(4), p.y.toFixed(5)));
      for (const p of c.discharge) lines.push(row(c.cycle, 'Discharge', p.x.toFixed(4), p.y.toFixed(5)));
    }
  } else if (plotType === 'dqdv') {
    lines.push('Cycle,Branch,Voltage_V,dQdV_mAh_g_V');
    for (const r of datasets.dqdvResults) {
      const st = styleMap.get(`cyc-${r.cycle}`);
      if (st && !st.visible) continue;
      for (const p of r.chargeCurve) lines.push(row(r.cycle, 'Charge', p.x.toFixed(5), p.y.toFixed(3)));
      for (const p of r.dischargeCurve) lines.push(row(r.cycle, 'Discharge', p.x.toFixed(5), p.y.toFixed(3)));
    }
  } else if (plotType === 'rate') {
    lines.push('Sample,Cycle,Rate,Discharge_Cap_mAh_g,Charge_Cap_mAh_g,CE_percent');
    for (const s of datasets.rate.series) {
      const st = styleMap.get(s.id);
      if (st && !st.visible) continue;
      const name = st?.name ?? s.name;
      for (const p of s.points) {
        lines.push(
          row(
            name,
            p.cycle,
            p.stageLabel,
            Number.isFinite(p.dischargeCap) ? p.dischargeCap.toFixed(4) : '',
            Number.isFinite(p.chargeCap) ? p.chargeCap.toFixed(4) : '',
            Number.isFinite(p.ce) ? p.ce.toFixed(4) : ''
          )
        );
      }
    }
  } else if (plotType === 'cv') {
    lines.push('Series,Voltage_V,Current_Density');
    for (const s of datasets.cv.series) {
      const st = styleMap.get(s.id);
      if (st && !st.visible) continue;
      const name = st?.name ?? s.name;
      for (const p of s.points) lines.push(row(name, p.x.toFixed(5), p.y.toFixed(6)));
    }
  } else if (plotType === 'symmetric') {
    lines.push('Series,Time_h,Voltage_V');
    for (const s of datasets.symmetric.series) {
      const st = styleMap.get(s.id);
      if (st && !st.visible) continue;
      const name = st?.name ?? s.name;
      for (const p of s.points) lines.push(row(name, p.timeH.toFixed(4), p.voltageV.toFixed(5)));
    }
  } else {
    lines.push('Sample,Freq_Hz,Z_Re_ohm,Minus_Z_Im_ohm');
    for (const s of datasets.eis.series) {
      const st = styleMap.get(s.id);
      if (st && !st.visible) continue;
      const name = st?.name ?? s.name;
      for (const p of s.points) {
        lines.push(
          row(
            name,
            p.freqHz ? p.freqHz.toExponential(4) : '',
            p.zRe.toFixed(4),
            p.zImNeg.toFixed(4)
          )
        );
      }
    }
  }

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

const VALID_FONTS = ['Arial', 'Helvetica', 'Times New Roman'] as const;

function isValidAxis(obj: unknown): obj is AxisConfig {
  if (!obj || typeof obj !== 'object') return false;
  const a = obj as Record<string, unknown>;
  const okBound = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));
  return typeof a.label === 'string' && okBound(a.min) && okBound(a.max);
}

/** 严格校验主题 JSON 对象，防止损坏结构引发渲染崩溃或未转义 SVG 属性注入 */
export function validateThemeObject(raw: unknown): PlotStyleConfig {
  if (!raw || typeof raw !== 'object') {
    throw new Error('无效的 VoltPlot 样式预设文件');
  }
  const p = raw as Record<string, unknown>;
  if (typeof p.widthMm !== 'number' || !Number.isFinite(p.widthMm) || p.widthMm < 40 || p.widthMm > 300) {
    throw new Error('样式预设中的 widthMm 无效（允许 40–300 mm）');
  }
  if (typeof p.heightMm !== 'number' || !Number.isFinite(p.heightMm) || p.heightMm < 30 || p.heightMm > 250) {
    throw new Error('样式预设中的 heightMm 无效（允许 30–250 mm）');
  }
  if (!VALID_FONTS.includes(p.fontFamily as (typeof VALID_FONTS)[number])) {
    throw new Error('样式预设中的 fontFamily 不在白名单（Arial / Helvetica / Times New Roman）');
  }
  if (!isValidAxis(p.xAxis) || !isValidAxis(p.yAxis) || !isValidAxis(p.y2Axis)) {
    throw new Error('样式预设中的坐标轴定义（xAxis/yAxis/y2Axis）缺失或格式非法');
  }
  if (
    !p.legendPos ||
    typeof p.legendPos !== 'object' ||
    typeof (p.legendPos as Record<string, unknown>).xFrac !== 'number' ||
    typeof (p.legendPos as Record<string, unknown>).yFrac !== 'number'
  ) {
    throw new Error('样式预设中的 legendPos 无效');
  }
  return p as unknown as PlotStyleConfig;
}

/** 导出整篇论文统一风格 JSON 预设 */
export function exportThemeJson(style: PlotStyleConfig, filename = 'voltplot-theme.json'): void {
  const blob = new Blob([JSON.stringify(style, null, 2)], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, filename);
}

/** 导入风格 JSON 预设 */
export async function importThemeJson(file: File): Promise<PlotStyleConfig> {
  const text = await file.text();
  const parsed: unknown = JSON.parse(text);
  return validateThemeObject(parsed);
}

/** 触发下载纯文本样例 CSV */
export function downloadTextFile(content: string, filename: string): void {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, filename);
}
