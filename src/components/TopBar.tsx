import { useEffect, useRef, useState } from 'react';
import {
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  Globe,
  Image as ImageIcon,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  FileCode2,
  ChevronDown,
  Upload,
} from 'lucide-react';
import { JOURNAL_PRESETS, PLOT_TABS } from '../data/presets';
import type { JournalPresetId, PlotType, UiLang } from '../types/electrochem';

interface TopBarProps {
  plotType: PlotType;
  onChangePlotType: (t: PlotType) => void;
  presetId: JournalPresetId;
  widthMm: number;
  heightMm: number;
  onSelectPreset: (id: Exclude<JournalPresetId, 'custom'>) => void;
  lang: UiLang;
  onToggleLang: () => void;
  onExportSvg: () => void;
  onExportPng: (dpi: number) => void;
  onCopyPng: () => void;
  onExportCsv: () => void;
  onExportTheme: () => void;
  onImportTheme: (file: File) => void;
}

export function TopBar({
  plotType,
  onChangePlotType,
  presetId,
  widthMm,
  heightMm,
  onSelectPreset,
  lang,
  onToggleLang,
  onExportSvg,
  onExportPng,
  onCopyPng,
  onExportCsv,
  onExportTheme,
  onImportTheme,
}: TopBarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const themeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <header className="h-14 shrink-0 border-b border-slate-200 bg-white px-4 flex items-center justify-between gap-3 z-30">
      {/* 品牌标识 */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center shadow-sm">
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
            <path d="M3 16 C7 16, 8 6, 11 6 C14 6, 15 18, 21 10" stroke="#60A5FA" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="11" cy="6" r="2" fill="#FFFFFF" />
          </svg>
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-sm tracking-tight text-slate-900">VoltPlot</span>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
              v0.4
            </span>
          </div>
          <p className="text-[10px] text-slate-500 hidden xl:block">
            {lang === 'zh' ? '电化学期刊级矢量出图工坊' : 'Publication-Grade Electrochem Studio'}
          </p>
        </div>
      </div>

      {/* 6 大图型切换 Tab */}
      <nav className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200/80 overflow-x-auto thin-scroll">
        {PLOT_TABS.map((tab) => {
          const active = tab.id === plotType;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangePlotType(tab.id)}
              title={tab.shortDescZh}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? 'bg-white text-blue-600 shadow-xs ring-1 ring-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
              }`}
            >
              {lang === 'zh' ? tab.labelZh : tab.labelEn}
            </button>
          );
        })}
      </nav>

      {/* 右侧快捷操作 */}
      <div className="flex items-center gap-2 shrink-0">
        {/* 离线隐私徽标 */}
        <div
          className="hidden 2xl:flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-medium"
          title={
            lang === 'zh'
              ? '所有解析、计算与导出均在浏览器本地完成，实验数据零上传'
              : 'All parsing and rendering run locally; zero data uploaded'
          }
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>{lang === 'zh' ? '纯本地离线' : 'Local Offline'}</span>
        </div>

        {/* 顶刊模板快切 */}
        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
          <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          <select
            aria-label={lang === 'zh' ? '期刊模板' : 'Journal Preset'}
            value={presetId}
            onChange={(e) => {
              const v = e.target.value;
              if (v !== 'custom') {
                onSelectPreset(v as Exclude<JournalPresetId, 'custom'>);
              }
            }}
            className="bg-transparent text-xs font-medium text-slate-800 outline-none cursor-pointer pr-1"
          >
            {JOURNAL_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.widthMm}×{p.heightMm}mm)
              </option>
            ))}
            {presetId === 'custom' && (
              <option value="custom">
                Custom ({widthMm}×{heightMm}mm)
              </option>
            )}
          </select>
        </div>

        {/* GitHub Star 开源支持入口 */}
        <a
          href="https://github.com/aimer-qz/voltplot"
          target="_blank"
          rel="noopener noreferrer"
          className="h-8 px-2.5 rounded-lg border border-amber-200/90 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-medium flex items-center gap-1 transition-colors shrink-0"
          title={
            lang === 'zh'
              ? '开源免费，觉得好用欢迎点颗 Star 或提仪器格式 Issue'
              : 'Open-source & free — star on GitHub or report instrument formats'
          }
        >
          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
          <span className="hidden sm:inline">Star</span>
        </a>

        {/* 中英切换 */}
        <button
          type="button"
          onClick={onToggleLang}
          className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
          title={lang === 'zh' ? '切换界面语言' : 'Switch UI language'}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>{lang === 'zh' ? '中' : 'EN'}</span>
        </button>

        {/* 导出菜单 */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setExportOpen((v) => !v)}
            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '导出' : 'Export'}</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-80" />
          </button>

          {exportOpen && (
            <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-white border border-slate-200 shadow-lg py-1.5 z-50">
              <button
                type="button"
                onClick={() => {
                  onExportSvg();
                  setExportOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 cursor-pointer"
              >
                <FileCode2 className="w-4 h-4 text-blue-600 shrink-0" />
                <div>
                  <div className="font-medium">
                    {lang === 'zh' ? '矢量 SVG（推荐）' : 'Vector SVG (Recommended)'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '可拖入 AI / Inkscape / PPT 编辑' : 'Editable in AI / Inkscape / PPT'}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportPng(600);
                  setExportOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-center gap-2.5 text-slate-800 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-emerald-600 shrink-0" />
                <div>
                  <div className="font-medium">
                    {lang === 'zh' ? '超清 PNG (600 DPI)' : 'High-Res PNG (600 DPI)'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {lang === 'zh' ? '精确按期刊毫米尺寸栅格化' : 'Rasterized at exact journal mm size'}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  onExportPng(300);
                  setExportOpen(false);
                }}
                className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{lang === 'zh' ? '常规 PNG (300 DPI)' : 'Standard PNG (300 DPI)'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCopyPng();
                  setExportOpen(false);
                }}
                className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 cursor-pointer"
              >
                <ClipboardCopy className="w-4 h-4 text-blue-500 shrink-0" />
                <span>{lang === 'zh' ? '复制高清 PNG 到剪贴板 (300 DPI)' : 'Copy PNG to Clipboard (300 DPI)'}</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => {
                  onExportCsv();
                  setExportOpen(false);
                }}
                className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{lang === 'zh' ? '导出处理后数据 CSV' : 'Export Processed CSV'}</span>
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => {
                  onExportTheme();
                  setExportOpen(false);
                }}
                className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-slate-500 shrink-0" />
                <span>{lang === 'zh' ? '导出样式预设 JSON' : 'Export Theme JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  themeInputRef.current?.click();
                  setExportOpen(false);
                }}
                className="w-full px-3 py-1.5 text-left text-xs hover:bg-slate-50 flex items-center gap-2.5 text-slate-700 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                <span>{lang === 'zh' ? '导入样式预设 JSON' : 'Import Theme JSON'}</span>
              </button>
            </div>
          )}
          <input
            ref={themeInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportTheme(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </header>
  );
}
