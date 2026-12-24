import type {
  AlgoConfig,
  CvBValueFit,
  CvDataset,
  CyclingDataset,
  DqDvCycleResult,
  EisDataset,
  GcdDataset,
  LineStyle,
  MarkerShape,
  PlotStyleConfig,
  PlotType,
  Point2D,
  RateDataset,
  RenderedSvgResult,
  SeriesStyle,
  SymmetricDataset,
} from '../types/electrochem';
import { computeCvBValue } from './electrochem';
import { formatTickValue, lttbDownsample, minMax, niceTicks, type NiceTickResult } from './math';

export const MM_TO_PX = 96 / 25.4;
export const PT_TO_PX = 96 / 72;

const ALLOWED_FONT_FAMILIES = new Set(['Arial', 'Helvetica', 'Times New Roman']);

export function escapeXml(str: string): string {
  return String(str)
    // 移除 XML 1.0 禁止的控制字符
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeColor(color: string): string {
  const trimmed = String(color ?? '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^(rgb|rgba|hsl|hsla)\([0-9.,%\s]+\)$/.test(trimmed)) return trimmed;
  return '#1F77B4';
}

/**
 * 学术上下标富文本解析器：
 * - 上标支持 `^-1`, `^+`, `^2+`, `^{...}`
 * - 下标默认支持 `_{...}`、纯数字 `_\d+`（保证 `H_2O` → `H₂O`）与少量固定化学角标（`_ct/_s/_ox/_red/_dis/_chg`）
 * - 图例文件名传 `allowBareSubscript = false`，避免 `NCM_811_sample` 的下划线被误排成下标
 */
export function renderRichSpans(raw: string, allowBareSubscript = true): string {
  if (!raw) return '';
  const regex = allowBareSubscript
    ? /(\^\{[^}]+\}|\^[+-]?\d+[+-]?|\^[+-]|_\{[^}]+\}|_\d+|_(?:ct|s|ox|red|dis|chg)(?![a-zA-Z0-9]))/g
    : /(\^\{[^}]+\}|\^[+-]?\d+[+-]?|\^[+-]|_\{[^}]+\})/g;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      result += escapeXml(raw.slice(lastIndex, match.index));
    }
    const token = match[0];
    const isSup = token.startsWith('^');
    const content = token.startsWith('^{') || token.startsWith('_{')
      ? token.slice(2, -1)
      : token.slice(1);
    const shift = isSup ? 'super' : 'sub';
    result += `<tspan baseline-shift="${shift}" font-size="72%">${escapeXml(content)}</tspan>`;
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    result += escapeXml(raw.slice(lastIndex));
  }
  return result;
}

/** 估算富文本近似像素宽度（用于图例框自适应排版） */
function estimateTextWidthPx(text: string, fontSizePx: number): number {
  const plain = text.replace(/[\^_]\{([^}]+)\}/g, '$1').replace(/[\^_]([a-zA-Z0-9+-]+)/g, '$1');
  let units = 0;
  for (const ch of plain) {
    units += ch.charCodeAt(0) > 255 ? 1.0 : 0.56;
  }
  return units * fontSizePx;
}

function getStrokeDash(style: LineStyle, strokeWidthPx: number): string {
  const w = Math.max(0.8, strokeWidthPx);
  if (style === 'dashed') return `${(w * 3.8).toFixed(2)},${(w * 2.2).toFixed(2)}`;
  if (style === 'dotted') return `${(w * 1.1).toFixed(2)},${(w * 1.9).toFixed(2)}`;
  if (style === 'dashdot') {
    return `${(w * 4.2).toFixed(2)},${(w * 1.8).toFixed(2)},${(w * 1.1).toFixed(2)},${(w * 1.8).toFixed(2)}`;
  }
  return '';
}

function buildLinePath(pts: Point2D[], mapX: (x: number) => number, mapY: (y: number) => number): string {
  if (pts.length === 0) return '';
  const parts: string[] = new Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    const cmd = i === 0 ? 'M' : 'L';
    parts[i] = `${cmd}${mapX(pts[i].x).toFixed(2)},${mapY(pts[i].y).toFixed(2)}`;
  }
  return parts.join('');
}

function renderMarker(
  shape: MarkerShape,
  cx: number,
  cy: number,
  r: number,
  color: string,
  strokeW: number
): string {
  if (shape === 'none' || r <= 0) return '';
  const x = cx.toFixed(2);
  const y = cy.toFixed(2);
  const rf = r.toFixed(2);
  const sw = Math.max(0.6, strokeW * 0.72).toFixed(2);

  if (shape === 'circle') {
    return `<circle cx="${x}" cy="${y}" r="${rf}" fill="${color}" stroke="${color}" stroke-width="${(Number(sw) * 0.4).toFixed(2)}" />`;
  }
  if (shape === 'circle-open') {
    return `<circle cx="${x}" cy="${y}" r="${rf}" fill="#FFFFFF" stroke="${color}" stroke-width="${sw}" />`;
  }
  if (shape === 'square') {
    const s = (r * 1.72).toFixed(2);
    return `<rect x="${(cx - r * 0.86).toFixed(2)}" y="${(cy - r * 0.86).toFixed(2)}" width="${s}" height="${s}" fill="${color}" stroke="${color}" stroke-width="${(Number(sw) * 0.4).toFixed(2)}" />`;
  }
  if (shape === 'square-open') {
    const s = (r * 1.72).toFixed(2);
    return `<rect x="${(cx - r * 0.86).toFixed(2)}" y="${(cy - r * 0.86).toFixed(2)}" width="${s}" height="${s}" fill="#FFFFFF" stroke="${color}" stroke-width="${sw}" />`;
  }
  if (shape === 'triangle') {
    const h = r * 1.15;
    const p1 = `${cx.toFixed(2)},${(cy - h).toFixed(2)}`;
    const p2 = `${(cx - r * 1.05).toFixed(2)},${(cy + h * 0.82).toFixed(2)}`;
    const p3 = `${(cx + r * 1.05).toFixed(2)},${(cy + h * 0.82).toFixed(2)}`;
    return `<polygon points="${p1} ${p2} ${p3}" fill="${color}" />`;
  }
  if (shape === 'diamond') {
    const d = r * 1.18;
    const pts = `${cx.toFixed(2)},${(cy - d).toFixed(2)} ${(cx + d).toFixed(2)},${cy.toFixed(2)} ${cx.toFixed(2)},${(cy + d).toFixed(2)} ${(cx - d).toFixed(2)},${cy.toFixed(2)}`;
    return `<polygon points="${pts}" fill="${color}" />`;
  }
  return '';
}

interface LegendItem {
  label: string;
  color: string;
  lineStyle: LineStyle;
  lineWidthPx: number;
  marker: MarkerShape;
  markerSizePx: number;
  showLine: boolean;
}

function renderLegend(
  items: LegendItem[],
  plotRect: { x: number; y: number; width: number; height: number },
  style: PlotStyleConfig,
  fontFamily: string
): { markup: string; rect: { x: number; y: number; width: number; height: number } | null } {
  if (!style.showLegend || items.length === 0) {
    return { markup: '', rect: null };
  }
  const fontSizePx = style.legendSizePt * PT_TO_PX;
  const lineH = fontSizePx * 1.48;
  const swatchW = fontSizePx * 1.85;
  const gap = fontSizePx * 0.55;
  const padX = fontSizePx * 0.6;
  const padY = fontSizePx * 0.42;

  const maxTextW = Math.max(...items.map((it) => estimateTextWidthPx(it.label, fontSizePx)));
  const boxW = padX * 2 + swatchW + gap + maxTextW;
  const boxH = padY * 2 + items.length * lineH - (lineH - fontSizePx) * 0.35;

  const rawX = plotRect.x + style.legendPos.xFrac * plotRect.width;
  const rawY = plotRect.y + style.legendPos.yFrac * plotRect.height;
  const x = Math.max(plotRect.x + 1, Math.min(plotRect.x + plotRect.width - boxW - 1, rawX));
  const y = Math.max(plotRect.y + 1, Math.min(plotRect.y + plotRect.height - boxH - 1, rawY));

  const parts: string[] = [];
  parts.push(
    `<g data-role="legend" style="cursor: move;">`
  );
  if (style.legendFrame) {
    parts.push(
      `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${boxW.toFixed(2)}" height="${boxH.toFixed(2)}" fill="rgba(255,255,255,0.92)" stroke="#CBD5E1" stroke-width="${(style.frameLineWidthPt * PT_TO_PX * 0.7).toFixed(2)}" rx="1.5" />`
    );
  } else {
    // 隐形拖拽热区
    parts.push(
      `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${boxW.toFixed(2)}" height="${boxH.toFixed(2)}" fill="transparent" />`
    );
  }

  items.forEach((it, idx) => {
    const cy = y + padY + idx * lineH + fontSizePx * 0.45;
    const sx1 = x + padX;
    const sx2 = sx1 + swatchW;
    const smx = (sx1 + sx2) / 2;

    if (it.showLine) {
      const dash = getStrokeDash(it.lineStyle, it.lineWidthPx);
      parts.push(
        `<line x1="${sx1.toFixed(2)}" y1="${cy.toFixed(2)}" x2="${sx2.toFixed(2)}" y2="${cy.toFixed(2)}" stroke="${it.color}" stroke-width="${it.lineWidthPx.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
      );
    }
    if (it.marker !== 'none') {
      parts.push(renderMarker(it.marker, smx, cy, it.markerSizePx * 0.92, it.color, it.lineWidthPx));
    }

    parts.push(
      `<text x="${(sx2 + gap).toFixed(2)}" y="${(cy + fontSizePx * 0.34).toFixed(2)}" font-family="${fontFamily}" font-size="${fontSizePx.toFixed(2)}" fill="#111827">${renderRichSpans(it.label, false)}</text>`
    );
  });

  parts.push('</g>');
  return {
    markup: parts.join(''),
    rect: { x, y, width: boxW, height: boxH },
  };
}

/** 绘制学术标准坐标框、朝内/朝外主次刻度及可选网格线 */
function renderAxisFrameAndTicks(
  plotRect: { x: number; y: number; width: number; height: number },
  canvasWidthPx: number,
  xTicks: NiceTickResult,
  yTicks: NiceTickResult,
  y2Ticks: NiceTickResult | null,
  style: PlotStyleConfig,
  fontFamily: string
): string {
  const { x: px, y: py, width: pw, height: ph } = plotRect;
  const fw = style.frameLineWidthPt * PT_TO_PX;
  const tickFontSize = style.tickLabelSizePt * PT_TO_PX;
  const majorLen = Math.max(3.2, style.tickLabelSizePt * 0.56 * PT_TO_PX * 0.78);
  const minorLen = majorLen * 0.55;
  const dir = style.tickDirection === 'in' ? 1 : -1;

  const mapX = (v: number) => px + ((v - xTicks.min) / (xTicks.max - xTicks.min)) * pw;
  const mapY = (v: number) => py + ph - ((v - yTicks.min) / (yTicks.max - yTicks.min)) * ph;

  const parts: string[] = [];

  // 可选极浅虚线网格
  if (style.showGrid) {
    parts.push('<g id="grid" stroke="#E2E8F0" stroke-width="0.6" stroke-dasharray="2.5,2.5">');
    for (const tx of xTicks.major) {
      const gx = mapX(tx);
      if (gx > px + 0.5 && gx < px + pw - 0.5) {
        parts.push(`<line x1="${gx.toFixed(2)}" y1="${py.toFixed(2)}" x2="${gx.toFixed(2)}" y2="${(py + ph).toFixed(2)}" />`);
      }
    }
    for (const ty of yTicks.major) {
      const gy = mapY(ty);
      if (gy > py + 0.5 && gy < py + ph - 0.5) {
        parts.push(`<line x1="${px.toFixed(2)}" y1="${gy.toFixed(2)}" x2="${(px + pw).toFixed(2)}" y2="${gy.toFixed(2)}" />`);
      }
    }
    parts.push('</g>');
  }

  // 主坐标框
  parts.push(`<g id="axes-frame" stroke="#111827" stroke-width="${fw.toFixed(2)}" stroke-linecap="square" fill="none">`);
  if (style.boxStyle === 'full') {
    parts.push(`<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" />`);
  } else {
    parts.push(`<path d="M${px.toFixed(2)},${py.toFixed(2)} L${px.toFixed(2)},${(py + ph).toFixed(2)} L${(px + pw).toFixed(2)},${(py + ph).toFixed(2)}" />`);
    // 半框模式但开启双 Y 轴时补绘右 Y2 轴线
    if (y2Ticks) {
      parts.push(`<line x1="${(px + pw).toFixed(2)}" y1="${py.toFixed(2)}" x2="${(px + pw).toFixed(2)}" y2="${(py + ph).toFixed(2)}" />`);
    }
  }

  // X 轴主刻度（底部 + 闭合框顶部）
  for (const tx of xTicks.major) {
    const gx = mapX(tx);
    parts.push(`<line x1="${gx.toFixed(2)}" y1="${(py + ph).toFixed(2)}" x2="${gx.toFixed(2)}" y2="${(py + ph - dir * majorLen).toFixed(2)}" />`);
    if (style.boxStyle === 'full') {
      parts.push(`<line x1="${gx.toFixed(2)}" y1="${py.toFixed(2)}" x2="${gx.toFixed(2)}" y2="${(py + dir * majorLen).toFixed(2)}" />`);
    }
  }
  // X 轴次刻度
  if (style.showMinorTicks) {
    parts.push(`<g stroke-width="${(fw * 0.78).toFixed(2)}">`);
    for (const tx of xTicks.minor) {
      const gx = mapX(tx);
      parts.push(`<line x1="${gx.toFixed(2)}" y1="${(py + ph).toFixed(2)}" x2="${gx.toFixed(2)}" y2="${(py + ph - dir * minorLen).toFixed(2)}" />`);
      if (style.boxStyle === 'full') {
        parts.push(`<line x1="${gx.toFixed(2)}" y1="${py.toFixed(2)}" x2="${gx.toFixed(2)}" y2="${(py + dir * minorLen).toFixed(2)}" />`);
      }
    }
    parts.push('</g>');
  }

  // 左 Y 轴主刻度
  for (const ty of yTicks.major) {
    const gy = mapY(ty);
    parts.push(`<line x1="${px.toFixed(2)}" y1="${gy.toFixed(2)}" x2="${(px + dir * majorLen).toFixed(2)}" y2="${gy.toFixed(2)}" />`);
    if (style.boxStyle === 'full' && !y2Ticks) {
      parts.push(`<line x1="${(px + pw).toFixed(2)}" y1="${gy.toFixed(2)}" x2="${(px + pw - dir * majorLen).toFixed(2)}" y2="${gy.toFixed(2)}" />`);
    }
  }
  if (style.showMinorTicks) {
    parts.push(`<g stroke-width="${(fw * 0.78).toFixed(2)}">`);
    for (const ty of yTicks.minor) {
      const gy = mapY(ty);
      parts.push(`<line x1="${px.toFixed(2)}" y1="${gy.toFixed(2)}" x2="${(px + dir * minorLen).toFixed(2)}" y2="${gy.toFixed(2)}" />`);
      if (style.boxStyle === 'full' && !y2Ticks) {
        parts.push(`<line x1="${(px + pw).toFixed(2)}" y1="${gy.toFixed(2)}" x2="${(px + pw - dir * minorLen).toFixed(2)}" y2="${gy.toFixed(2)}" />`);
      }
    }
    parts.push('</g>');
  }

  // 右 Y 轴（双轴模式）主/次刻度
  if (y2Ticks) {
    const mapY2 = (v: number) => py + ph - ((v - y2Ticks.min) / (y2Ticks.max - y2Ticks.min)) * ph;
    for (const ty of y2Ticks.major) {
      const gy = mapY2(ty);
      parts.push(`<line x1="${(px + pw).toFixed(2)}" y1="${gy.toFixed(2)}" x2="${(px + pw - dir * majorLen).toFixed(2)}" y2="${gy.toFixed(2)}" />`);
    }
    if (style.showMinorTicks) {
      parts.push(`<g stroke-width="${(fw * 0.78).toFixed(2)}">`);
      for (const ty of y2Ticks.minor) {
        const gy = mapY2(ty);
        parts.push(`<line x1="${(px + pw).toFixed(2)}" y1="${gy.toFixed(2)}" x2="${(px + pw - dir * minorLen).toFixed(2)}" y2="${gy.toFixed(2)}" />`);
      }
      parts.push('</g>');
    }
  }
  parts.push('</g>');

  // 刻度文字标签
  const outOffset = style.tickDirection === 'out' ? majorLen : 0;
  const xLabelY = py + ph + outOffset + tickFontSize * 1.18;
  const yLabelX = px - outOffset - tickFontSize * 0.45;
  const y2LabelX = px + pw + outOffset + tickFontSize * 0.45;

  parts.push(`<g id="tick-labels" font-family="${fontFamily}" font-size="${tickFontSize.toFixed(2)}" fill="#111827">`);
  for (const tx of xTicks.major) {
    parts.push(
      `<text x="${mapX(tx).toFixed(2)}" y="${xLabelY.toFixed(2)}" text-anchor="middle">${escapeXml(formatTickValue(tx, xTicks.step))}</text>`
    );
  }
  for (const ty of yTicks.major) {
    parts.push(
      `<text x="${yLabelX.toFixed(2)}" y="${(mapY(ty) + tickFontSize * 0.34).toFixed(2)}" text-anchor="end">${escapeXml(formatTickValue(ty, yTicks.step))}</text>`
    );
  }
  if (y2Ticks) {
    const mapY2 = (v: number) => py + ph - ((v - y2Ticks.min) / (y2Ticks.max - y2Ticks.min)) * ph;
    for (const ty of y2Ticks.major) {
      parts.push(
        `<text x="${y2LabelX.toFixed(2)}" y="${(mapY2(ty) + tickFontSize * 0.34).toFixed(2)}" text-anchor="start">${escapeXml(formatTickValue(ty, y2Ticks.step))}</text>`
      );
    }
  }
  parts.push('</g>');

  // 坐标轴标题
  const axisFontSize = style.axisLabelSizePt * PT_TO_PX;
  const xTitleY = py + ph + outOffset + tickFontSize * 1.25 + axisFontSize * 1.32;
  const yTitleX = px - outOffset - tickFontSize * 2.75 - axisFontSize * 0.65;
  const y2TitleX = px + pw + outOffset + tickFontSize * 2.8 + axisFontSize * 0.8;

  parts.push(`<g id="axis-titles" font-family="${fontFamily}" font-size="${axisFontSize.toFixed(2)}" fill="#0F172A">`);
  if (style.xAxis.label) {
    parts.push(
      `<text x="${(px + pw / 2).toFixed(2)}" y="${xTitleY.toFixed(2)}" text-anchor="middle">${renderRichSpans(style.xAxis.label)}</text>`
    );
  }
  if (style.yAxis.label) {
    const cy = py + ph / 2;
    parts.push(
      `<text x="${Math.max(axisFontSize * 0.95, yTitleX).toFixed(2)}" y="${cy.toFixed(2)}" text-anchor="middle" transform="rotate(-90 ${Math.max(axisFontSize * 0.95, yTitleX).toFixed(2)} ${cy.toFixed(2)})">${renderRichSpans(style.yAxis.label)}</text>`
    );
  }
  if (y2Ticks && style.y2Axis.label) {
    const cy = py + ph / 2;
    const tx = Math.min(canvasWidthPx - axisFontSize * 0.65, y2TitleX);
    parts.push(
      `<text x="${tx.toFixed(2)}" y="${cy.toFixed(2)}" text-anchor="middle" transform="rotate(90 ${tx.toFixed(2)} ${cy.toFixed(2)})">${renderRichSpans(style.y2Axis.label)}</text>`
    );
  }
  parts.push('</g>');

  return parts.join('');
}

function getBounds(
  values: number[],
  axisMin: number | null,
  axisMax: number | null,
  padFrac = 0.06
): [number, number] {
  let [min, max] = values.length ? minMax(values) : [0, 1];
  if (!Number.isFinite(min)) min = 0;
  if (!Number.isFinite(max)) max = 1;
  if (Math.abs(max - min) < 1e-12) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const finalMin = axisMin !== null ? axisMin : min - span * padFrac;
  const finalMax = axisMax !== null ? axisMax : max + span * padFrac;
  return [finalMin, finalMax];
}

export interface RenderPlotParams {
  plotType: PlotType;
  cycling: CyclingDataset;
  gcd: GcdDataset;
  dqdvResults: DqDvCycleResult[];
  rate: RateDataset;
  cv: CvDataset;
  eis: EisDataset;
  symmetric: SymmetricDataset;
  cvBValue?: { ox: CvBValueFit | null; red: CvBValueFit | null };
  style: PlotStyleConfig;
  algo: AlgoConfig;
  seriesStyles: SeriesStyle[];
}

/** 出版级原生 SVG 渲染引擎主入口 */
export function renderPlotSvg(params: RenderPlotParams): RenderedSvgResult {
  const { plotType, style, algo, seriesStyles } = params;
  const wPx = style.widthMm * MM_TO_PX;
  const hPx = style.heightMm * MM_TO_PX;
  const safeFont = ALLOWED_FONT_FAMILIES.has(style.fontFamily) ? style.fontFamily : 'Arial';
  const fontFamily =
    safeFont === 'Times New Roman'
      ? "'Times New Roman', Times, serif"
      : `${safeFont}, 'Liberation Sans', sans-serif`;

  const hasDualY = plotType === 'cycling' && algo.cyclingShowCE;
  const tickPx = style.tickLabelSizePt * PT_TO_PX;
  const axisPx = style.axisLabelSizePt * PT_TO_PX;
  const outPad = style.tickDirection === 'out' ? 5 : 0;

  // 动态边距确保轴标题与刻度数字在任意期刊尺寸下均不重叠
  const marginLeft = Math.max(36, tickPx * 3.1 + axisPx * 1.65 + outPad);
  const marginRight = hasDualY
    ? Math.max(40, tickPx * 3.1 + axisPx * 1.65 + outPad)
    : Math.max(12, tickPx * 1.3);
  const panelTagText = style.panelTag?.trim() ?? '';
  const panelTagPx = style.axisLabelSizePt * 1.25 * PT_TO_PX;
  const baseTop =
    plotType === 'rate' && algo.rateShowLabels
      ? Math.max(18, tickPx * 1.9)
      : Math.max(10, tickPx * 1.15);
  const marginTop = panelTagText ? Math.max(baseTop, panelTagPx + 6) : baseTop;
  const xTickTarget = Math.max(3, Math.min(10, Math.round(style.xTickCount || 5)));
  const yTickTarget = Math.max(3, Math.min(10, Math.round(style.yTickCount || 5)));
  const marginBottom = Math.max(30, tickPx * 1.55 + axisPx * 1.85 + outPad);

  const plotRect = {
    x: marginLeft,
    y: marginTop,
    width: Math.max(60, wPx - marginLeft - marginRight),
    height: Math.max(50, hPx - marginTop - marginBottom),
  };

  const getStyle = (id: string, fallbackColor = '#1F77B4'): SeriesStyle => {
    return (
      seriesStyles.find((s) => s.id === id) ?? {
        id,
        name: id,
        visible: true,
        color: fallbackColor,
        lineStyle: 'solid',
        lineWidthPt: style.defaultLineWidthPt,
        marker: 'circle',
        markerSizePt: style.defaultMarkerSizePt,
        markerEvery: 1,
      }
    );
  };

  let xTicks: NiceTickResult = niceTicks(0, 100, 5);
  let yTicks: NiceTickResult = niceTicks(0, 100, 5);
  let y2Ticks: NiceTickResult | null = null;
  let dataMarkup = '';
  let extraOverlayMarkup = '';
  const legendItems: LegendItem[] = [];
  let warning: string | undefined;

  const clipId = `vp-clip-${plotType}`;

  if (plotType === 'cycling') {
    const activeSeries = params.cycling.series.filter((s) => getStyle(s.id).visible);
    const xVals: number[] = [];
    const yVals: number[] = [];
    const ceVals: number[] = [];
    for (const s of activeSeries) {
      for (const p of s.points) {
        xVals.push(p.cycle);
        if (algo.cyclingShowDischarge) yVals.push(p.dischargeCap);
        if (algo.cyclingShowCharge) yVals.push(p.chargeCap);
        if (algo.cyclingShowCE) ceVals.push(p.ce);
      }
    }
    const [x0, x1] = getBounds(xVals, style.xAxis.min, style.xAxis.max, 0.03);
    const [y0, y1] = getBounds(
      yVals.length ? yVals : [0, 200],
      style.yAxis.min,
      style.yAxis.max,
      0.08
    );
    xTicks = niceTicks(x0, x1, xTickTarget, {
      lockMin: style.xAxis.min !== null,
      lockMax: style.xAxis.max !== null,
    });
    yTicks = niceTicks(y0, y1, yTickTarget, {
      lockMin: style.yAxis.min !== null,
      lockMax: style.yAxis.max !== null,
    });

    if (algo.cyclingShowCE) {
      const [ce0, ce1] = getBounds(
        ceVals.length ? ceVals : [0, 100],
        style.y2Axis.min,
        style.y2Axis.max,
        0.05
      );
      y2Ticks = niceTicks(ce0, ce1, 5, {
        lockMin: style.y2Axis.min !== null,
        lockMax: style.y2Axis.max !== null,
      });
    }

    const mapX = (v: number) => plotRect.x + ((v - xTicks.min) / (xTicks.max - xTicks.min)) * plotRect.width;
    const mapY = (v: number) => plotRect.y + plotRect.height - ((v - yTicks.min) / (yTicks.max - yTicks.min)) * plotRect.height;
    const mapY2 = (v: number) =>
      y2Ticks ? plotRect.y + plotRect.height - ((v - y2Ticks.min) / (y2Ticks.max - y2Ticks.min)) * plotRect.height : 0;

    const layers: string[] = [];
    for (const s of activeSeries) {
      const st = getStyle(s.id);
      const sw = st.lineWidthPt * PT_TO_PX;
      const ms = st.markerSizePt * PT_TO_PX;
      const dash = getStrokeDash(st.lineStyle, sw);
      const step = Math.max(1, Math.round(st.markerEvery || Math.ceil(s.points.length / 26)));

      // 先画库伦效率（右 Y 轴，空心标记，跳过缺失 NaN 点）
      if (algo.cyclingShowCE && y2Ticks) {
        const validCePoints = s.points.filter((p) => Number.isFinite(p.ce));
        if (validCePoints.length > 0) {
          const cePts = lttbDownsample(
            validCePoints.map((p) => ({ x: p.cycle, y: p.ce })),
            600
          );
          layers.push(
            `<path d="${buildLinePath(cePts, mapX, mapY2)}" fill="none" stroke="${sanitizeColor(st.color)}" stroke-width="${(sw * 0.72).toFixed(2)}" stroke-opacity="0.72" />`
          );
          for (let i = 0; i < validCePoints.length; i += step) {
            const p = validCePoints[i];
            layers.push(renderMarker('circle-open', mapX(p.cycle), mapY2(p.ce), ms * 0.85, sanitizeColor(st.color), sw * 0.85));
          }
        }
      }

      // 放电容量（实心）
      if (algo.cyclingShowDischarge) {
        const pts = lttbDownsample(
          s.points.map((p) => ({ x: p.cycle, y: p.dischargeCap })),
          600
        );
        layers.push(
          `<path d="${buildLinePath(pts, mapX, mapY)}" fill="none" stroke="${st.color}" stroke-width="${sw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
        );
        if (st.marker !== 'none') {
          for (let i = 0; i < s.points.length; i += step) {
            const p = s.points[i];
            layers.push(renderMarker(st.marker, mapX(p.cycle), mapY(p.dischargeCap), ms, st.color, sw));
          }
        }
        legendItems.push({
          label: algo.cyclingShowCharge ? `${st.name} (Dis.)` : st.name,
          color: st.color,
          lineStyle: st.lineStyle,
          lineWidthPx: sw,
          marker: st.marker,
          markerSizePx: ms,
          showLine: true,
        });
      }

      // 充电容量（可选，空心虚线）
      if (algo.cyclingShowCharge) {
        const pts = lttbDownsample(
          s.points.map((p) => ({ x: p.cycle, y: p.chargeCap })),
          600
        );
        layers.push(
          `<path d="${buildLinePath(pts, mapX, mapY)}" fill="none" stroke="${st.color}" stroke-width="${(sw * 0.85).toFixed(2)}" stroke-dasharray="3.2,2.0" />`
        );
        if (st.marker !== 'none') {
          for (let i = 0; i < s.points.length; i += step) {
            const p = s.points[i];
            layers.push(renderMarker('square-open', mapX(p.cycle), mapY(p.chargeCap), ms * 0.85, st.color, sw * 0.8));
          }
        }
        legendItems.push({
          label: `${st.name} (Chg.)`,
          color: st.color,
          lineStyle: 'dashed',
          lineWidthPx: sw * 0.85,
          marker: 'square-open',
          markerSizePx: ms * 0.85,
          showLine: true,
        });
      }
    }
    dataMarkup = layers.join('');
  } else if (plotType === 'gcd') {
    const selected = new Set(algo.selectedCycles);
    const activeCycles = params.gcd.cycles.filter(
      (c) => (selected.size === 0 || selected.has(c.cycle)) && getStyle(`cyc-${c.cycle}`).visible
    );
    const xVals: number[] = [];
    const yVals: number[] = [];
    for (const c of activeCycles) {
      for (const p of [...c.charge, ...c.discharge]) {
        xVals.push(p.x);
        yVals.push(p.y);
      }
    }
    const [x0, x1] = getBounds(xVals.length ? xVals : [0, 200], style.xAxis.min, style.xAxis.max, 0.04);
    const [y0, y1] = getBounds(yVals.length ? yVals : [2.8, 4.4], style.yAxis.min, style.yAxis.max, 0.06);
    xTicks = niceTicks(x0, x1, xTickTarget, { lockMin: style.xAxis.min !== null, lockMax: style.xAxis.max !== null });
    yTicks = niceTicks(y0, y1, yTickTarget, { lockMin: style.yAxis.min !== null, lockMax: style.yAxis.max !== null });

    const mapX = (v: number) => plotRect.x + ((v - xTicks.min) / (xTicks.max - xTicks.min)) * plotRect.width;
    const mapY = (v: number) => plotRect.y + plotRect.height - ((v - yTicks.min) / (yTicks.max - yTicks.min)) * plotRect.height;

    const layers: string[] = [];
    for (const c of activeCycles) {
      const st = getStyle(`cyc-${c.cycle}`);
      const sw = st.lineWidthPt * PT_TO_PX;
      const dash = getStrokeDash(st.lineStyle, sw);
      const chgPts = lttbDownsample(c.charge, 500);
      const disPts = lttbDownsample(c.discharge, 500);

      // 充电支路与放电支路各自独立 path，杜绝末端连斜线
      if (chgPts.length > 1) {
        layers.push(
          `<path d="${buildLinePath(chgPts, mapX, mapY)}" fill="none" stroke="${st.color}" stroke-width="${sw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
        );
      }
      if (disPts.length > 1) {
        layers.push(
          `<path d="${buildLinePath(disPts, mapX, mapY)}" fill="none" stroke="${st.color}" stroke-width="${sw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
        );
      }
      legendItems.push({
        label: st.name || `${c.cycle}th`,
        color: st.color,
        lineStyle: st.lineStyle,
        lineWidthPx: sw,
        marker: 'none',
        markerSizePx: 0,
        showLine: true,
      });
    }
    dataMarkup = layers.join('');
  } else if (plotType === 'dqdv') {
    const active = params.dqdvResults.filter((r) => getStyle(`cyc-${r.cycle}`).visible);
    const xVals: number[] = [];
    const yVals: number[] = [0];
    for (const r of active) {
      for (const p of [...r.chargeCurve, ...r.dischargeCurve]) {
        xVals.push(p.x);
        yVals.push(p.y);
      }
    }
    const [x0, x1] = getBounds(xVals.length ? xVals : [2.8, 4.4], style.xAxis.min, style.xAxis.max, 0.03);
    const [y0, y1] = getBounds(yVals.length ? yVals : [-600, 600], style.yAxis.min, style.yAxis.max, 0.14);
    xTicks = niceTicks(x0, x1, xTickTarget, { lockMin: style.xAxis.min !== null, lockMax: style.xAxis.max !== null });
    yTicks = niceTicks(y0, y1, yTickTarget, { lockMin: style.yAxis.min !== null, lockMax: style.yAxis.max !== null });

    const mapX = (v: number) => plotRect.x + ((v - xTicks.min) / (xTicks.max - xTicks.min)) * plotRect.width;
    const mapY = (v: number) => plotRect.y + plotRect.height - ((v - yTicks.min) / (yTicks.max - yTicks.min)) * plotRect.height;

    const layers: string[] = [];
    // y = 0 零参考虚线
    if (yTicks.min < 0 && yTicks.max > 0) {
      const yZero = mapY(0);
      layers.push(
        `<line x1="${plotRect.x.toFixed(2)}" y1="${yZero.toFixed(2)}" x2="${(plotRect.x + plotRect.width).toFixed(2)}" y2="${yZero.toFixed(2)}" stroke="#94A3B8" stroke-width="0.7" stroke-dasharray="3,2.5" />`
      );
    }

    for (const r of active) {
      const st = getStyle(`cyc-${r.cycle}`);
      const sw = st.lineWidthPt * PT_TO_PX;
      const dash = getStrokeDash(st.lineStyle, sw);
      if (r.chargeCurve.length > 1) {
        layers.push(
          `<path d="${buildLinePath(r.chargeCurve, mapX, mapY)}" fill="none" stroke="${st.color}" stroke-width="${sw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
        );
      }
      if (r.dischargeCurve.length > 1) {
        layers.push(
          `<path d="${buildLinePath(r.dischargeCurve, mapX, mapY)}" fill="none" stroke="${st.color}" stroke-width="${sw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
        );
      }
      legendItems.push({
        label: st.name || `${r.cycle}th`,
        color: st.color,
        lineStyle: st.lineStyle,
        lineWidthPx: sw,
        marker: 'none',
        markerSizePx: 0,
        showLine: true,
      });
    }

    // 标注首条可见曲线的主氧化/还原峰位
    if (algo.dqdvShowPeaks && active.length > 0) {
      const lead = active[0];
      const leadStyle = getStyle(`cyc-${lead.cycle}`);
      const annSize = Math.max(6.2, style.legendSizePt * 0.92) * PT_TO_PX;
      if (lead.oxPeak) {
        const pxPeak = mapX(lead.oxPeak.voltage);
        const pyPeak = mapY(lead.oxPeak.intensity);
        layers.push(
          `<line x1="${pxPeak.toFixed(2)}" y1="${pyPeak.toFixed(2)}" x2="${pxPeak.toFixed(2)}" y2="${mapY(0).toFixed(2)}" stroke="${leadStyle.color}" stroke-width="0.65" stroke-dasharray="2,2" stroke-opacity="0.65" />`
        );
        layers.push(
          `<circle cx="${pxPeak.toFixed(2)}" cy="${pyPeak.toFixed(2)}" r="2.2" fill="${leadStyle.color}" />`
        );
        layers.push(
          `<text x="${pxPeak.toFixed(2)}" y="${Math.max(plotRect.y + annSize, pyPeak - 4).toFixed(2)}" text-anchor="middle" font-family="${fontFamily}" font-size="${annSize.toFixed(2)}" font-weight="600" fill="${leadStyle.color}">${lead.oxPeak.voltage.toFixed(2)} V</text>`
        );
      }
      if (lead.redPeak) {
        const pxPeak = mapX(lead.redPeak.voltage);
        const pyPeak = mapY(lead.redPeak.intensity);
        layers.push(
          `<line x1="${pxPeak.toFixed(2)}" y1="${pyPeak.toFixed(2)}" x2="${pxPeak.toFixed(2)}" y2="${mapY(0).toFixed(2)}" stroke="${leadStyle.color}" stroke-width="0.65" stroke-dasharray="2,2" stroke-opacity="0.65" />`
        );
        layers.push(
          `<circle cx="${pxPeak.toFixed(2)}" cy="${pyPeak.toFixed(2)}" r="2.2" fill="#FFFFFF" stroke="${leadStyle.color}" stroke-width="1.0" />`
        );
        layers.push(
          `<text x="${pxPeak.toFixed(2)}" y="${Math.min(plotRect.y + plotRect.height - 3, pyPeak + annSize + 2).toFixed(2)}" text-anchor="middle" font-family="${fontFamily}" font-size="${annSize.toFixed(2)}" font-weight="600" fill="${leadStyle.color}">${lead.redPeak.voltage.toFixed(2)} V</text>`
        );
      }
    }
    dataMarkup = layers.join('');
  } else if (plotType === 'rate') {
    const activeSeries = params.rate.series.filter((s) => getStyle(s.id).visible);
    const xVals: number[] = [];
    const yVals: number[] = [];
    for (const s of activeSeries) {
      for (const p of s.points) {
        xVals.push(p.cycle);
        yVals.push(p.dischargeCap);
      }
    }
    const [x0, x1] = getBounds(xVals.length ? xVals : [0, 35], style.xAxis.min, style.xAxis.max, 0.03);
    const [y0, y1] = getBounds(yVals.length ? yVals : [0, 220], style.yAxis.min, style.yAxis.max, 0.12);
    xTicks = niceTicks(x0, x1, xTickTarget, { lockMin: style.xAxis.min !== null, lockMax: style.xAxis.max !== null });
    yTicks = niceTicks(y0, y1, yTickTarget, { lockMin: style.yAxis.min !== null, lockMax: style.yAxis.max !== null });

    const mapX = (v: number) => plotRect.x + ((v - xTicks.min) / (xTicks.max - xTicks.min)) * plotRect.width;
    const mapY = (v: number) => plotRect.y + plotRect.height - ((v - yTicks.min) / (yTicks.max - yTicks.min)) * plotRect.height;

    const layers: string[] = [];
    // 倍率阶梯分隔虚线
    if (algo.rateShowDividers) {
      for (let i = 1; i < params.rate.stages.length; i++) {
        const prevEnd = params.rate.stages[i - 1].endCycle;
        const curStart = params.rate.stages[i].startCycle;
        const midX = mapX((prevEnd + curStart) / 2);
        layers.push(
          `<line x1="${midX.toFixed(2)}" y1="${plotRect.y.toFixed(2)}" x2="${midX.toFixed(2)}" y2="${(plotRect.y + plotRect.height).toFixed(2)}" stroke="#CBD5E1" stroke-width="0.7" stroke-dasharray="2.5,2.5" />`
        );
      }
    }

    // 阶梯顶部文字标注（绘制在绘图框上方不遮挡曲线）
    if (algo.rateShowLabels) {
      const lblSize = Math.max(5.8, style.tickLabelSizePt * 0.88) * PT_TO_PX;
      const overlay: string[] = [];
      for (const stage of params.rate.stages) {
        const cx = mapX((stage.startCycle + stage.endCycle) / 2);
        overlay.push(
          `<text x="${cx.toFixed(2)}" y="${(plotRect.y - 4.5).toFixed(2)}" text-anchor="middle" font-family="${fontFamily}" font-size="${lblSize.toFixed(2)}" fill="#334155">${escapeXml(stage.label)}</text>`
        );
      }
      extraOverlayMarkup = overlay.join('');
    }

    for (const s of activeSeries) {
      const st = getStyle(s.id);
      const sw = st.lineWidthPt * PT_TO_PX;
      const ms = st.markerSizePt * PT_TO_PX;
      const dash = getStrokeDash(st.lineStyle, sw);
      // 每个倍率阶梯内单独连线（支持线型虚实切换）
      for (const stage of params.rate.stages) {
        const seg = s.points
          .filter((p) => p.cycle >= stage.startCycle && p.cycle <= stage.endCycle)
          .map((p) => ({ x: p.cycle, y: p.dischargeCap }));
        if (seg.length > 1) {
          layers.push(
            `<path d="${buildLinePath(seg, mapX, mapY)}" fill="none" stroke="${sanitizeColor(st.color)}" stroke-width="${sw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
          );
        }
      }
      if (st.marker !== 'none') {
        for (const p of s.points) {
          layers.push(renderMarker(st.marker, mapX(p.cycle), mapY(p.dischargeCap), ms, st.color, sw));
        }
      }
      legendItems.push({
        label: st.name,
        color: st.color,
        lineStyle: st.lineStyle,
        lineWidthPx: sw,
        marker: st.marker,
        markerSizePx: ms,
        showLine: true,
      });
    }
    dataMarkup = layers.join('');
  } else if (plotType === 'cv') {
    const activeSeries = params.cv.series.filter((s) => getStyle(s.id).visible);
    const xVals: number[] = [];
    const yVals: number[] = [];
    for (const s of activeSeries) {
      for (const p of s.points) {
        xVals.push(p.x);
        yVals.push(p.y);
      }
    }
    const [x0, x1] = getBounds(xVals.length ? xVals : [2.8, 4.4], style.xAxis.min, style.xAxis.max, 0.03);
    const [y0, y1] = getBounds(yVals.length ? yVals : [-2, 2], style.yAxis.min, style.yAxis.max, 0.1);
    xTicks = niceTicks(x0, x1, xTickTarget, { lockMin: style.xAxis.min !== null, lockMax: style.xAxis.max !== null });
    yTicks = niceTicks(y0, y1, yTickTarget, { lockMin: style.yAxis.min !== null, lockMax: style.yAxis.max !== null });

    const mapX = (v: number) => plotRect.x + ((v - xTicks.min) / (xTicks.max - xTicks.min)) * plotRect.width;
    const mapY = (v: number) => plotRect.y + plotRect.height - ((v - yTicks.min) / (yTicks.max - yTicks.min)) * plotRect.height;

    const layers: string[] = [];
    if (algo.cvShowZeroLine && yTicks.min < 0 && yTicks.max > 0) {
      const yZero = mapY(0);
      layers.push(
        `<line x1="${plotRect.x.toFixed(2)}" y1="${yZero.toFixed(2)}" x2="${(plotRect.x + plotRect.width).toFixed(2)}" y2="${yZero.toFixed(2)}" stroke="#94A3B8" stroke-width="0.65" stroke-dasharray="3,2.5" />`
      );
    }

    for (const s of activeSeries) {
      const st = getStyle(s.id);
      const sw = st.lineWidthPt * PT_TO_PX;
      const dash = getStrokeDash(st.lineStyle, sw);
      const pts = lttbDownsample(s.points, 600);
      layers.push(
        `<path d="${buildLinePath(pts, mapX, mapY)}" fill="none" stroke="${st.color}" stroke-width="${sw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
      );
      legendItems.push({
        label: st.name,
        color: st.color,
        lineStyle: st.lineStyle,
        lineWidthPx: sw,
        marker: 'none',
        markerSizePx: 0,
        showLine: true,
      });
    }

    // 扫描方向小箭头指示（根据真实屏幕位移向量计算角度，反向起扫也能正确指向）
    if (algo.cvShowScanArrow && activeSeries.length > 0) {
      const lead = activeSeries[activeSeries.length - 1];
      const quarterIdx = Math.floor(lead.points.length * 0.22);
      const a1 = lead.points[Math.max(0, quarterIdx - 3)];
      const a2 = lead.points[Math.min(lead.points.length - 1, quarterIdx + 3)];
      if (a1 && a2) {
        const x1 = mapX(a1.x);
        const y1 = mapY(a1.y);
        const x2 = mapX(a2.x);
        const y2 = mapY(a2.y);
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len > 1e-3) {
          const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
          const ox = -dy / len;
          const oy = dx / len;
          const cx = (x1 + x2) / 2 + ox * 6;
          const cy = (y1 + y2) / 2 + oy * 6;
          layers.push(
            `<g transform="translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${angleDeg.toFixed(1)})" stroke="#334155" stroke-width="0.9" fill="#334155"><line x1="-8" y1="0" x2="6" y2="0" /><polygon points="8,0 3,-2.2 3,2.2" /></g>`
          );
        }
      }
    }
    dataMarkup = layers.join('');

    // CV 多扫速动力学 b 值拟合插图（置于左下空白区，避开高电位氧化还原主峰）
    if (algo.cvShowBValueInset && activeSeries.length >= 3 && plotRect.width > 120 && plotRect.height > 90) {
      const bFit = params.cvBValue ?? computeCvBValue(params.cv, seriesStyles);
      const fits = [bFit.ox, bFit.red].filter((f): f is CvBValueFit => f !== null);
      if (fits.length > 0) {
        const allPts = fits.flatMap((f) => f.points);
        const [lvMin, lvMax] = minMax(allPts.map((p) => p.logV));
        const [liMin, liMax] = minMax(allPts.map((p) => p.logI));
        const lxSpan = Math.max(0.15, lvMax - lvMin);
        const lySpan = Math.max(0.15, liMax - liMin);
        const xMinI = lvMin - lxSpan * 0.16;
        const xMaxI = lvMax + lxSpan * 0.16;
        const yMinI = liMin - lySpan * 0.18;
        const yMaxI = liMax + lySpan * 0.34;

        const iw = plotRect.width * 0.32;
        const ih = plotRect.height * 0.31;
        const ix = plotRect.x + Math.max(10, tickPx * 1.4);
        const iy = plotRect.y + plotRect.height - ih - Math.max(11, tickPx * 1.5);
        const iMapX = (v: number) => ix + ((v - xMinI) / (xMaxI - xMinI)) * iw;
        const iMapY = (v: number) => iy + ih - ((v - yMinI) / (yMaxI - yMinI)) * ih;
        const iFont = Math.max(4.6, style.tickLabelSizePt * 0.64) * PT_TO_PX;

        const parts: string[] = [];
        parts.push(`<g id="cv-bvalue-inset">`);
        parts.push(
          `<rect x="${ix.toFixed(2)}" y="${iy.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" fill="#FFFFFF" fill-opacity="0.96" stroke="#334155" stroke-width="0.65" />`
        );
        parts.push(
          `<clipPath id="cv-bval-clip"><rect x="${ix.toFixed(2)}" y="${iy.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" /></clipPath>`
        );
        parts.push(`<g clip-path="url(#cv-bval-clip)">`);
        fits.forEach((f, idx) => {
          const col = idx === 0 ? '#DC2626' : '#2563EB';
          const dash = f.polarity === 'red' ? '2.5,1.8' : '';
          const lx1 = lvMin - lxSpan * 0.08;
          const lx2 = lvMax + lxSpan * 0.08;
          parts.push(
            `<line x1="${iMapX(lx1).toFixed(2)}" y1="${iMapY(f.b * lx1 + f.intercept).toFixed(2)}" x2="${iMapX(lx2).toFixed(2)}" y2="${iMapY(f.b * lx2 + f.intercept).toFixed(2)}" stroke="${col}" stroke-width="0.9"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
          );
          for (const pt of f.points) {
            parts.push(
              renderMarker(f.polarity === 'ox' ? 'circle' : 'square', iMapX(pt.logV), iMapY(pt.logI), 1.5, col, 0.7)
            );
          }
        });
        parts.push('</g>');

        // 左上 b 值文本标签（使用真实下标渲染）
        let labelY = iy + iFont * 1.15;
        if (bFit.ox) {
          parts.push(
            `<text x="${(ix + 3.5).toFixed(2)}" y="${labelY.toFixed(2)}" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" font-weight="600" fill="#DC2626">b<tspan baseline-shift="sub" font-size="72%">ox</tspan> = ${bFit.ox.b.toFixed(2)} (R<tspan baseline-shift="super" font-size="72%">2</tspan>=${bFit.ox.r2.toFixed(2)})</text>`
          );
          labelY += iFont * 1.2;
        }
        if (bFit.red) {
          parts.push(
            `<text x="${(ix + 3.5).toFixed(2)}" y="${labelY.toFixed(2)}" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" font-weight="600" fill="#2563EB">b<tspan baseline-shift="sub" font-size="72%">red</tspan> = ${bFit.red.b.toFixed(2)} (R<tspan baseline-shift="super" font-size="72%">2</tspan>=${bFit.red.r2.toFixed(2)})</text>`
          );
        }
        // 简明轴标
        parts.push(
          `<text x="${(ix + iw / 2).toFixed(2)}" y="${(iy + ih + iFont * 1.05).toFixed(2)}" text-anchor="middle" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" fill="#475569">log(v / mV s⁻¹)</text>`
        );
        parts.push(
          `<text x="${(ix - iFont * 0.45).toFixed(2)}" y="${(iy + ih / 2).toFixed(2)}" text-anchor="middle" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" fill="#475569" transform="rotate(-90 ${(ix - iFont * 0.45).toFixed(2)} ${(iy + ih / 2).toFixed(2)})">log(|i|)</text>`
        );
        parts.push('</g>');
        extraOverlayMarkup = parts.join('');
      }
    }
  } else if (plotType === 'symmetric') {
    const activeSeries = params.symmetric.series.filter((s) => getStyle(s.id).visible);
    const xVals: number[] = [];
    const yVals: number[] = [];
    for (const s of activeSeries) {
      for (const p of s.points) {
        xVals.push(p.timeH);
        yVals.push(p.voltageV);
      }
    }
    const [rawX0, rawX1] = getBounds(xVals.length ? xVals : [0, 1000], style.xAxis.min, style.xAxis.max, 0.01);
    const [dataYMin, dataYMax] = yVals.length ? minMax(yVals) : [-0.1, 0.1];
    const absYMax = Math.max(0.02, Math.abs(dataYMin), Math.abs(dataYMax));
    const autoYMin = style.yAxis.min !== null ? style.yAxis.min : algo.symShowInsets ? -absYMax * 1.65 : -absYMax * 1.18;
    // 开启双放大插图时，在主图顶部预留清晰净空，确保方波曲线不与插图打架
    const autoYMax =
      style.yAxis.max !== null
        ? style.yAxis.max
        : algo.symShowInsets
          ? absYMax * 2.15
          : absYMax * 1.18;

    xTicks = niceTicks(rawX0, rawX1, xTickTarget, {
      lockMin: style.xAxis.min !== null,
      lockMax: style.xAxis.max !== null || (xVals.length > 0 && rawX1 <= 1020),
    });
    yTicks = niceTicks(autoYMin, autoYMax, yTickTarget, {
      lockMin: style.yAxis.min !== null,
      lockMax: style.yAxis.max !== null,
    });

    const mapX = (v: number) => plotRect.x + ((v - xTicks.min) / (xTicks.max - xTicks.min)) * plotRect.width;
    const mapY = (v: number) => plotRect.y + plotRect.height - ((v - yTicks.min) / (yTicks.max - yTicks.min)) * plotRect.height;

    const layers: string[] = [];

    // 保留对称电池高频方波上下包络的 min-max 桶降采样
    const downsampleEnvelope = (pts: { timeH: number; voltageV: number }[], maxBuckets = 900): Point2D[] => {
      if (pts.length <= maxBuckets * 2) return pts.map((p) => ({ x: p.timeH, y: p.voltageV }));
      const bucketSize = pts.length / maxBuckets;
      const out: Point2D[] = [];
      for (let b = 0; b < maxBuckets; b++) {
        const s0 = Math.floor(b * bucketSize);
        const s1 = Math.min(pts.length, Math.floor((b + 1) * bucketSize));
        if (s1 <= s0) continue;
        let minP = pts[s0];
        let maxP = pts[s0];
        for (let i = s0 + 1; i < s1; i++) {
          if (pts[i].voltageV < minP.voltageV) minP = pts[i];
          if (pts[i].voltageV > maxP.voltageV) maxP = pts[i];
        }
        if (minP.timeH <= maxP.timeH) {
          out.push({ x: minP.timeH, y: minP.voltageV });
          if (maxP !== minP) out.push({ x: maxP.timeH, y: maxP.voltageV });
        } else {
          out.push({ x: maxP.timeH, y: maxP.voltageV });
          out.push({ x: minP.timeH, y: minP.voltageV });
        }
      }
      return out;
    };

    const spanH = Math.max(1, Math.min(200, algo.symInsetSpanH || 10));
    const insetWindows = algo.symShowInsets
      ? [
          { id: 'sym-inset-1', start: algo.symInset1StartH, end: algo.symInset1StartH + spanH, color: '#3B82F6' },
          { id: 'sym-inset-2', start: algo.symInset2StartH, end: algo.symInset2StartH + spanH, color: '#10B981' },
        ]
      : [];

    // 主图高亮放大时窗框
    for (const win of insetWindows) {
      const wx1 = mapX(win.start);
      const wx2 = mapX(win.end);
      const wyTop = mapY(absYMax * 1.12);
      const wyBot = mapY(-absYMax * 1.12);
      if (wx2 > plotRect.x && wx1 < plotRect.x + plotRect.width) {
        layers.push(
          `<rect x="${Math.max(plotRect.x, wx1).toFixed(2)}" y="${wyTop.toFixed(2)}" width="${Math.max(2, Math.min(plotRect.x + plotRect.width, wx2) - Math.max(plotRect.x, wx1)).toFixed(2)}" height="${Math.max(4, wyBot - wyTop).toFixed(2)}" fill="${win.color}" fill-opacity="0.10" stroke="${win.color}" stroke-width="0.6" stroke-dasharray="2.5,2" />`
        );
      }
    }

    if (algo.symShowZeroLine && yTicks.min < 0 && yTicks.max > 0) {
      const yZero = mapY(0);
      layers.push(
        `<line x1="${plotRect.x.toFixed(2)}" y1="${yZero.toFixed(2)}" x2="${(plotRect.x + plotRect.width).toFixed(2)}" y2="${yZero.toFixed(2)}" stroke="#94A3B8" stroke-width="0.6" stroke-dasharray="3,2.5" />`
      );
    }

    for (const s of activeSeries) {
      const st = getStyle(s.id);
      const sw = Math.max(0.55, st.lineWidthPt * PT_TO_PX * 0.68);
      const dash = getStrokeDash(st.lineStyle, sw);
      const envPts = downsampleEnvelope(s.points, 750);
      layers.push(
        `<path d="${buildLinePath(envPts, mapX, mapY)}" fill="none" stroke="${sanitizeColor(st.color)}" stroke-width="${sw.toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linejoin="round" />`
      );
      legendItems.push({
        label: st.name,
        color: st.color,
        lineStyle: st.lineStyle,
        lineWidthPx: st.lineWidthPt * PT_TO_PX,
        marker: 'none',
        markerSizePx: 0,
        showLine: true,
      });
    }
    dataMarkup = layers.join('');

    // 顶部并排双局部放大插图（使用原始未降采样点集，波形清晰锐利）
    if (insetWindows.length > 0 && activeSeries.length > 0 && plotRect.width > 140 && plotRect.height > 90) {
      const gap = 10;
      const sidePad = 8;
      const iw = (plotRect.width - sidePad * 2 - gap) / 2;
      const ih = plotRect.height * 0.30;
      const iy = plotRect.y + 12;
      const iFont = Math.max(4.6, style.tickLabelSizePt * 0.64) * PT_TO_PX;
      const insetParts: string[] = [];

      insetWindows.forEach((win, wIdx) => {
        const ix = plotRect.x + sidePad + wIdx * (iw + gap);
        const winYVals: number[] = [];
        for (const s of activeSeries) {
          for (const p of s.points) {
            if (p.timeH >= win.start && p.timeH <= win.end) {
              winYVals.push(p.voltageV);
            }
          }
        }
        const localAbs = winYVals.length ? Math.max(0.015, ...winYVals.map(Math.abs)) : absYMax;
        const itx = niceTicks(win.start, win.end, 3, { lockMin: true, lockMax: true, minorDivisions: 2 });
        const ity = niceTicks(-localAbs * 1.18, localAbs * 1.18, 3, { minorDivisions: 2 });
        const iMapX = (v: number) => ix + ((v - itx.min) / Math.max(1e-6, itx.max - itx.min)) * iw;
        const iMapY = (v: number) => iy + ih - ((v - ity.min) / Math.max(1e-6, ity.max - ity.min)) * ih;

        insetParts.push(`<g id="${win.id}">`);
        insetParts.push(
          `<rect x="${ix.toFixed(2)}" y="${iy.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" fill="#FFFFFF" stroke="${win.color}" stroke-width="0.75" />`
        );
        insetParts.push(
          `<clipPath id="${win.id}-clip"><rect x="${ix.toFixed(2)}" y="${iy.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" /></clipPath>`
        );
        insetParts.push(`<g clip-path="url(#${win.id}-clip)">`);
        if (ity.min < 0 && ity.max > 0) {
          insetParts.push(
            `<line x1="${ix.toFixed(2)}" y1="${iMapY(0).toFixed(2)}" x2="${(ix + iw).toFixed(2)}" y2="${iMapY(0).toFixed(2)}" stroke="#CBD5E1" stroke-width="0.5" stroke-dasharray="2,2" />`
          );
        }
        for (const s of activeSeries) {
          const st = getStyle(s.id);
          const slicePts = s.points
            .filter((p) => p.timeH >= win.start - 0.5 && p.timeH <= win.end + 0.5)
            .map((p) => ({ x: p.timeH, y: p.voltageV }));
          if (slicePts.length > 1) {
            const dash = getStrokeDash(st.lineStyle, 0.9);
            insetParts.push(
              `<path d="${buildLinePath(slicePts, iMapX, iMapY)}" fill="none" stroke="${sanitizeColor(st.color)}" stroke-width="0.9"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
            );
          }
        }
        insetParts.push('</g>');
        insetParts.push(
          `<text x="${(ix + 4).toFixed(2)}" y="${(iy - 2.2).toFixed(2)}" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" font-weight="600" fill="${win.color}">${win.start}–${win.end} h</text>`
        );
        insetParts.push(
          `<text x="${ix.toFixed(2)}" y="${(iy + ih + iFont * 1.05).toFixed(2)}" text-anchor="start" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" fill="#475569">${win.start}</text>`
        );
        insetParts.push(
          `<text x="${(ix + iw).toFixed(2)}" y="${(iy + ih + iFont * 1.05).toFixed(2)}" text-anchor="end" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" fill="#475569">${win.end} h</text>`
        );
        insetParts.push('</g>');
      });

      extraOverlayMarkup = insetParts.join('');
    }
  } else if (plotType === 'eis') {
    const activeSeries = params.eis.series.filter((s) => getStyle(s.id).visible);
    const xVals: number[] = [];
    const yVals: number[] = [];
    for (const s of activeSeries) {
      for (const p of s.points) {
        xVals.push(p.zRe);
        yVals.push(p.zImNeg);
      }
    }
    const [dataXMin, dataXMax] = xVals.length ? minMax(xVals) : [0, 100];
    const [dataYMin, dataYMax] = yVals.length ? minMax(yVals) : [0, 100];
    const rawXMin = style.xAxis.min !== null ? style.xAxis.min : Math.min(0, dataXMin);
    const rawYMin = style.yAxis.min !== null ? style.yAxis.min : Math.min(0, dataYMin);
    const rawXMax = style.xAxis.max !== null ? style.xAxis.max : Math.max(1, dataXMax) * 1.06;
    const rawYMax = style.yAxis.max !== null ? style.yAxis.max : Math.max(1, dataYMax) * 1.06;

    if (algo.eisLockEqualAspect) {
      // 严格 1:1 物理比例尺锁定：单位 Ω 在 X/Y 轴对应完全相同的像素长度
      const prelimX = niceTicks(rawXMin, rawXMax, xTickTarget, { lockMin: style.xAxis.min !== null });
      const prelimY = niceTicks(rawYMin, rawYMax, yTickTarget, { lockMin: style.yAxis.min !== null });
      const spanX = prelimX.max - prelimX.min;
      const spanY = prelimY.max - prelimY.min;
      const pxPerOhmX = plotRect.width / spanX;
      const pxPerOhmY = plotRect.height / spanY;

      if (pxPerOhmX > pxPerOhmY) {
        // Y 轴是瓶颈，按比例扩展 X 轴跨度
        const targetSpanX = plotRect.width / pxPerOhmY;
        const lockedXMax = prelimX.min + targetSpanX;
        const step = prelimY.step;
        xTicks = niceTicks(prelimX.min, lockedXMax, Math.max(3, Math.round(targetSpanX / step)), {
          lockMin: true,
          lockMax: true,
        });
        yTicks = prelimY;
        // 微调使 X/Y 像素/Ω 严格相等（防止 niceTicks 取整微差）
        const truePxPerOhm = Math.min(
          plotRect.width / (xTicks.max - xTicks.min),
          plotRect.height / (yTicks.max - yTicks.min)
        );
        xTicks = {
          ...xTicks,
          max: xTicks.min + plotRect.width / truePxPerOhm,
        };
        yTicks = {
          ...yTicks,
          max: yTicks.min + plotRect.height / truePxPerOhm,
        };
      } else {
        const targetSpanY = plotRect.height / pxPerOhmX;
        const lockedYMax = prelimY.min + targetSpanY;
        const step = prelimX.step;
        yTicks = niceTicks(prelimY.min, lockedYMax, Math.max(3, Math.round(targetSpanY / step)), {
          lockMin: true,
          lockMax: true,
        });
        xTicks = prelimX;
        const truePxPerOhm = Math.min(
          plotRect.width / (xTicks.max - xTicks.min),
          plotRect.height / (yTicks.max - yTicks.min)
        );
        xTicks = {
          ...xTicks,
          max: xTicks.min + plotRect.width / truePxPerOhm,
        };
        yTicks = {
          ...yTicks,
          max: yTicks.min + plotRect.height / truePxPerOhm,
        };
      }
      // 过滤越界刻度
      xTicks.major = xTicks.major.filter((v) => v >= xTicks.min - 1e-6 && v <= xTicks.max + 1e-6);
      xTicks.minor = xTicks.minor.filter((v) => v >= xTicks.min - 1e-6 && v <= xTicks.max + 1e-6);
      yTicks.major = yTicks.major.filter((v) => v >= yTicks.min - 1e-6 && v <= yTicks.max + 1e-6);
      yTicks.minor = yTicks.minor.filter((v) => v >= yTicks.min - 1e-6 && v <= yTicks.max + 1e-6);
    } else {
      xTicks = niceTicks(rawXMin, rawXMax, xTickTarget, {
        lockMin: style.xAxis.min !== null,
        lockMax: style.xAxis.max !== null,
      });
      yTicks = niceTicks(rawYMin, rawYMax, yTickTarget, {
        lockMin: style.yAxis.min !== null,
        lockMax: style.yAxis.max !== null,
      });
      warning = 'EIS 未锁定 1:1 比例尺，半圆可能呈现椭圆畸变';
    }

    const mapX = (v: number) => plotRect.x + ((v - xTicks.min) / (xTicks.max - xTicks.min)) * plotRect.width;
    const mapY = (v: number) => plotRect.y + plotRect.height - ((v - yTicks.min) / (yTicks.max - yTicks.min)) * plotRect.height;

    const layers: string[] = [];
    for (const s of activeSeries) {
      const st = getStyle(s.id);
      const sw = st.lineWidthPt * PT_TO_PX;
      const ms = st.markerSizePt * PT_TO_PX;
      const dash = getStrokeDash(st.lineStyle, sw * 0.85);
      const pts = s.points.map((p) => ({ x: p.zRe, y: p.zImNeg }));
      layers.push(
        `<path d="${buildLinePath(pts, mapX, mapY)}" fill="none" stroke="${sanitizeColor(st.color)}" stroke-width="${(sw * 0.85).toFixed(2)}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
      );
      if (st.marker !== 'none') {
        const every = Math.max(1, Math.round(st.markerEvery || 2));
        for (let i = 0; i < pts.length; i += every) {
          layers.push(renderMarker(st.marker, mapX(pts[i].x), mapY(pts[i].y), ms * 0.88, st.color, sw * 0.85));
        }
      }
      legendItems.push({
        label: st.name,
        color: st.color,
        lineStyle: st.lineStyle,
        lineWidthPx: sw * 0.85,
        marker: st.marker,
        markerSizePx: ms * 0.88,
        showLine: true,
      });
    }
    dataMarkup = layers.join('');

    // 高频半圆局部放大插图（Inset）
    if (algo.eisShowInset && activeSeries.length > 0 && plotRect.width > 120 && plotRect.height > 90) {
      const allSortedX = activeSeries.flatMap((s) => s.points.map((p) => p.zRe)).sort((a, b) => a - b);
      const hfLimit = Math.min(xTicks.max * 0.42, allSortedX[Math.floor(allSortedX.length * 0.55)] ?? 45);
      const insetXMax = Math.max(25, Math.ceil(hfLimit / 10) * 10);
      // 依据插图区间内真实最大 -Z'' 留出顶部 38% 净空，防止标题与半圆顶端碰撞
      const hfYValues = activeSeries.flatMap((s) =>
        s.points.filter((p) => p.zRe <= insetXMax * 1.05).map((p) => p.zImNeg)
      );
      const [, maxHfYRaw] = hfYValues.length ? minMax(hfYValues) : [0, insetXMax * 0.45];
      const maxHfY = Math.max(0, maxHfYRaw);
      const insetYMax = Math.max(insetXMax * 0.55, Math.ceil((maxHfY * 1.42) / 5) * 5);
      const iw = plotRect.width * 0.42;
      const ih = plotRect.height * 0.36;
      const ix = plotRect.x + plotRect.width - iw - 8;
      const iy = plotRect.y + 16;

      const itx = niceTicks(0, insetXMax, 3, { lockMin: true, lockMax: true, minorDivisions: 2 });
      const ity = niceTicks(0, insetYMax, 3, { lockMin: true, lockMax: true, minorDivisions: 2 });
      const iMapX = (v: number) => ix + (v / itx.max) * iw;
      const iMapY = (v: number) => iy + ih - (v / ity.max) * ih;
      const iFont = Math.max(5.2, style.tickLabelSizePt * 0.72) * PT_TO_PX;

      const insetParts: string[] = [];
      insetParts.push(`<g id="eis-inset">`);
      insetParts.push(
        `<rect x="${ix.toFixed(2)}" y="${iy.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" fill="#FFFFFF" stroke="#334155" stroke-width="0.7" />`
      );
      insetParts.push(
        `<clipPath id="eis-inset-clip"><rect x="${ix.toFixed(2)}" y="${iy.toFixed(2)}" width="${iw.toFixed(2)}" height="${ih.toFixed(2)}" /></clipPath>`
      );
      insetParts.push(`<g clip-path="url(#eis-inset-clip)">`);
      for (const s of activeSeries) {
        const st = getStyle(s.id);
        const hfPts = s.points
          .filter((p) => p.zRe <= itx.max * 1.15)
          .map((p) => ({ x: p.zRe, y: p.zImNeg }));
        if (hfPts.length > 1) {
          const insetDash = getStrokeDash(st.lineStyle, 0.95);
          insetParts.push(
            `<path d="${buildLinePath(hfPts, iMapX, iMapY)}" fill="none" stroke="${sanitizeColor(st.color)}" stroke-width="0.95"${insetDash ? ` stroke-dasharray="${insetDash}"` : ''} />`
          );
          for (let i = 0; i < hfPts.length; i += 2) {
            insetParts.push(renderMarker(st.marker, iMapX(hfPts[i].x), iMapY(hfPts[i].y), 1.45, sanitizeColor(st.color), 0.7));
          }
        }
      }
      insetParts.push('</g>');
      // 插图简易刻度标签
      for (const tx of itx.major) {
        insetParts.push(
          `<text x="${iMapX(tx).toFixed(2)}" y="${(iy + ih + iFont * 1.05).toFixed(2)}" text-anchor="middle" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" fill="#475569">${formatTickValue(tx, itx.step)}</text>`
        );
      }
      insetParts.push(
        `<text x="${(ix + 4).toFixed(2)}" y="${(iy - 2.4).toFixed(2)}" text-anchor="start" font-family="${fontFamily}" font-size="${iFont.toFixed(2)}" font-weight="600" fill="#475569">High-freq. zoom</text>`
      );
      insetParts.push('</g>');
      extraOverlayMarkup = insetParts.join('');
    }
  }

  const axisMarkup = renderAxisFrameAndTicks(plotRect, wPx, xTicks, yTicks, y2Ticks, style, fontFamily);
  const { markup: legendMarkup, rect: legendRect } = renderLegend(
    legendItems,
    plotRect,
    style,
    fontFamily
  );

  const panelTagMarkup = panelTagText
    ? `<text id="panel-tag" x="${Math.max(4, axisPx * 0.45).toFixed(2)}" y="${Math.max(panelTagPx * 0.96, 10).toFixed(2)}" font-family="${fontFamily}" font-size="${panelTagPx.toFixed(2)}" font-weight="700" fill="#0F172A">${escapeXml(panelTagText)}</text>`
    : '';

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${style.widthMm}mm" height="${style.heightMm}mm" viewBox="0 0 ${wPx.toFixed(2)} ${hPx.toFixed(2)}">`,
    `<rect x="0" y="0" width="${wPx.toFixed(2)}" height="${hPx.toFixed(2)}" fill="#FFFFFF" />`,
    `<defs><clipPath id="${clipId}"><rect x="${plotRect.x.toFixed(2)}" y="${plotRect.y.toFixed(2)}" width="${plotRect.width.toFixed(2)}" height="${plotRect.height.toFixed(2)}" /></clipPath></defs>`,
    axisMarkup,
    `<g id="data-layer" clip-path="url(#${clipId})">${dataMarkup}</g>`,
    extraOverlayMarkup,
    legendMarkup,
    panelTagMarkup,
    `</svg>`,
  ].join('\n');

  return {
    svg,
    widthPx: wPx,
    heightPx: hPx,
    plotRect,
    legendRect,
    warning,
  };
}
