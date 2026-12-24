import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ClipboardCopy, Copy, HelpCircle, Move, ZoomIn, ZoomOut, Maximize2 } from 'lucide-react';
import { JOURNAL_PRESETS, PLOT_TABS } from '../data/presets';
import type {
  MetricsSummary,
  PlotStyleConfig,
  PlotType,
  RenderedSvgResult,
  UiLang,
} from '../types/electrochem';

interface PlotCanvasProps {
  plotType: PlotType;
  rendered: RenderedSvgResult;
  style: PlotStyleConfig;
  metrics: MetricsSummary;
  lang: UiLang;
  onMoveLegend: (pos: { xFrac: number; yFrac: number }) => void;
  onCopyPng: () => Promise<boolean>;
}

type ZoomMode = 'fit' | number;

export function PlotCanvas({
  plotType,
  rendered,
  style,
  metrics,
  lang,
  onMoveLegend,
  onCopyPng,
}: PlotCanvasProps) {
  const [zoom, setZoom] = useState<ZoomMode>('fit');
  const [copied, setCopied] = useState(false);
  const [pngCopied, setPngCopied] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const activeTabInfo = PLOT_TABS.find((t) => t.id === plotType);
  const svgContainerRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    offsetX: number;
    offsetY: number;
    svgRect: DOMRect;
  } | null>(null);

  const presetLabel =
    style.presetId === 'custom'
      ? lang === 'zh'
        ? '自定义尺寸'
        : 'Custom'
      : JOURNAL_PRESETS.find((p) => p.id === style.presetId)?.name ?? style.presetId;

  // 计算画布展示宽度（适应模式下放大至舒适的科研预览尺寸）
  const baseScale = zoom === 'fit' ? 2.05 : zoom;
  const displayW = Math.round(rendered.widthPx * baseScale);

  // 直接绑定指针拖拽图例事件
  useEffect(() => {
    const container = svgContainerRef.current;
    if (!container) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      const legendGroup = target?.closest('[data-role="legend"]');
      if (!legendGroup || !rendered.legendRect) return;

      const svgEl = container.querySelector('svg');
      if (!svgEl) return;
      const svgRect = svgEl.getBoundingClientRect();
      const scaleX = rendered.widthPx / svgRect.width;
      const scaleY = rendered.heightPx / svgRect.height;
      const pointerSvgX = (e.clientX - svgRect.left) * scaleX;
      const pointerSvgY = (e.clientY - svgRect.top) * scaleY;

      dragStateRef.current = {
        active: true,
        offsetX: pointerSvgX - rendered.legendRect.x,
        offsetY: pointerSvgY - rendered.legendRect.y,
        svgRect,
      };
      e.preventDefault();
    };

    const handlePointerMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (!st || !st.active) return;

      const scaleX = rendered.widthPx / st.svgRect.width;
      const scaleY = rendered.heightPx / st.svgRect.height;
      const pointerSvgX = (e.clientX - st.svgRect.left) * scaleX;
      const pointerSvgY = (e.clientY - st.svgRect.top) * scaleY;

      const newX = pointerSvgX - st.offsetX;
      const newY = pointerSvgY - st.offsetY;
      const xFrac = Math.max(
        0,
        Math.min(0.95, (newX - rendered.plotRect.x) / rendered.plotRect.width)
      );
      const yFrac = Math.max(
        0,
        Math.min(0.95, (newY - rendered.plotRect.y) / rendered.plotRect.height)
      );
      onMoveLegend({ xFrac, yFrac });
    };

    const handlePointerUp = () => {
      if (dragStateRef.current) dragStateRef.current.active = false;
    };

    container.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      container.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [rendered.legendRect, rendered.plotRect, rendered.widthPx, rendered.heightPx, onMoveLegend]);

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(metrics.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // 忽略无剪贴板权限时的报错
    }
  };

  return (
    <main className="flex-1 min-w-0 flex flex-col overflow-hidden bg-slate-100">
      {/* 顶部纸张状态条 */}
      <div className="h-9 shrink-0 px-3 border-b border-slate-200/80 bg-white/80 backdrop-blur-xs flex items-center justify-between gap-2 text-[11px] text-slate-600 overflow-hidden">
        <div className="flex items-center gap-2 min-w-0 whitespace-nowrap overflow-hidden">
          <span className="font-semibold text-slate-800 shrink-0">{presetLabel}</span>
          <span className="text-slate-300 shrink-0">|</span>
          <span className="font-mono text-[11px] shrink-0">
            {style.widthMm} × {style.heightMm} mm
          </span>
          <span className="text-slate-300 hidden xl:inline shrink-0">|</span>
          <span className="hidden xl:inline-flex items-center gap-1 text-slate-500 truncate">
            <Move className="w-3 h-3 shrink-0" />
            {lang === 'zh' ? '画布上可直接拖动图例' : 'Drag legend directly on canvas'}
          </span>
        </div>

        {/* 缩放控制 */}
        <div className="flex items-center gap-1 shrink-0 whitespace-nowrap">
          <button
            type="button"
            onClick={() => setZoom('fit')}
            className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer flex items-center gap-1 ${
              zoom === 'fit'
                ? 'bg-slate-800 text-white'
                : 'text-slate-600 hover:bg-slate-200/70'
            }`}
          >
            <Maximize2 className="w-2.5 h-2.5" />
            {lang === 'zh' ? '适应' : 'Fit'}
          </button>
          {[1.5, 2, 2.5].map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => setZoom(z)}
              className={`hidden xl:inline-flex px-1.5 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                zoom === z
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {Math.round((z / 1.0) * 100)}%
            </button>
          ))}
          <button
            type="button"
            onClick={() => setZoom((prev) => Math.max(1, (prev === 'fit' ? 2 : prev) - 0.25))}
            className="p-1 rounded hover:bg-slate-200/70 text-slate-600 cursor-pointer"
            title="缩小"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((prev) => Math.min(3.5, (prev === 'fit' ? 2 : prev) + 0.25))}
            className="p-1 rounded hover:bg-slate-200/70 text-slate-600 cursor-pointer"
            title="放大"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-3.5 bg-slate-200 mx-0.5 shrink-0" />
          <button
            type="button"
            onClick={async () => {
              const ok = await onCopyPng();
              if (ok) {
                setPngCopied(true);
                setTimeout(() => setPngCopied(false), 1800);
              }
            }}
            className={`px-2 py-0.5 rounded border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
              pngCopied
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
            }`}
            title={lang === 'zh' ? '复制 300 DPI 高清 PNG 到剪贴板（直接粘贴进 Word/PPT）' : 'Copy 300 DPI PNG to clipboard'}
          >
            {pngCopied ? <Check className="w-3 h-3" /> : <ClipboardCopy className="w-3 h-3" />}
            <span>
              {pngCopied
                ? lang === 'zh' ? '已复制' : 'Copied'
                : lang === 'zh' ? '复制高清图' : 'Copy PNG'}
            </span>
          </button>
        </div>
      </div>

      {/* 中央矢量画布视口 */}
      <div className="flex-1 overflow-auto canvas-dot-grid flex flex-col items-center justify-center p-6 relative">
        {rendered.warning && (
          <div className="mb-3 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300/80 text-amber-800 text-xs flex items-center gap-1.5 shadow-xs">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{rendered.warning}</span>
          </div>
        )}

        <div
          ref={svgContainerRef}
          className="bg-white rounded-sm shadow-[0_10px_32px_rgba(15,23,42,0.10)] ring-1 ring-slate-200/90 transition-[width,height] duration-150 select-none overflow-hidden"
          style={{
            width: `${displayW}px`,
            maxWidth: zoom === 'fit' ? '100%' : 'none',
            aspectRatio: `${rendered.widthPx} / ${rendered.heightPx}`,
          }}
        >
          <div
            className="w-full h-full [&>svg]:w-full [&>svg]:h-full [&>svg]:block"
            dangerouslySetInnerHTML={{ __html: rendered.svg }}
          />
        </div>
      </div>

      {/* 底部电化学指标摘要栏 */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-2.5">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold text-slate-800 whitespace-nowrap shrink-0">{metrics.title}</span>
            {activeTabInfo && (
              <button
                type="button"
                onClick={() => setShowGuide((v) => !v)}
                className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200/70 cursor-pointer transition-colors"
                title={lang === 'zh' ? '点击查看图型一句话解读' : 'Toggle plot guide'}
              >
                <HelpCircle className="w-3 h-3" />
                <span>{lang === 'zh' ? '看懂这张图' : 'Guide'}</span>
              </button>
            )}
            {metrics.note && (
              <span className="text-[10px] text-slate-500 truncate hidden md:inline">
                · {metrics.note}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="shrink-0 px-2 py-0.5 rounded-md border border-slate-200 hover:bg-slate-50 text-[11px] text-slate-600 flex items-center gap-1 cursor-pointer transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-600" />
                <span className="text-emerald-700">{lang === 'zh' ? '已复制' : 'Copied'}</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>{lang === 'zh' ? '复制 Markdown 表' : 'Copy Markdown'}</span>
              </>
            )}
          </button>
        </div>

        {showGuide && activeTabInfo && (
          <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-blue-50/80 border border-blue-200/70 text-[11px] text-blue-900 leading-relaxed">
            {lang === 'zh' ? activeTabInfo.guideZh : activeTabInfo.guideEn}
          </div>
        )}

        <div className="flex items-stretch gap-2 overflow-x-auto thin-scroll pb-0.5">
          {metrics.items.map((item, idx) => (
            <div
              key={`${item.label}-${idx}`}
              className="shrink-0 rounded-lg border border-slate-200/90 bg-slate-50/70 px-2.5 py-1.5 min-w-[148px]"
            >
              <div className="flex items-center gap-1.5">
                {item.color && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                )}
                <span className="text-[10px] font-medium text-slate-600 truncate">
                  {item.label}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-900 mt-0.5 font-mono">
                {item.value}
              </div>
              {item.sub && (
                <div className="text-[10px] text-slate-500 mt-0.5 whitespace-nowrap">
                  {item.sub}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
