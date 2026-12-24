# VoltPlot

**纯本地离线运行的电化学期刊级矢量出图工坊**  
*Zero-install, privacy-first, publication-grade electrochemistry plotting studio in your browser.*

**👉 在线直接体验：[https://aimer-qz.github.io/voltplot/](https://aimer-qz.github.io/voltplot/)**  
无需安装、无需注册、打开即用；也可运行 `pnpm run build:offline` 生成零依赖单文件离线 HTML，在无网或内网环境双击运行。

---

## 为什么做 VoltPlot？ / Why VoltPlot?

做电池与电化学研究，画图常年卡在两件事之间：
- 用 Origin 反复点菜单、调边框、对字号、抠上下标，费时且难保持整篇论文风格一致；
- 用通用 AI 对话生成 Python 脚本，**每微调一次平滑窗口、图例位置或坐标轴范围就要重跑一轮，还容易把静置工步混进计算、把正负极首效算反，更不敢把未发表实验数据上传云端**。

**VoltPlot** 的定位很明确：把电化学最常用的 **7 张标配图** 做成**打开浏览器就能用、数据零上传、实时滑块微调、直出顶刊矢量 SVG / 600 DPI PNG** 的精密工具台。

---

## 核心特性 / Key Features

- **100% 本地离线，实验数据零上传**：所有文件解析（含 Web Worker 后台解析）、物理计算与 SVG/PNG 渲染均在浏览器本地完成。
- **7 大电化学标配图**：
  - **Cycling（循环性能）**：双 Y 轴（比容量 + 库伦效率），一键切换正极（`Q_dis / Q_chg`）与负极半电池（`Q_chg / Q_dis`）首效定义，自动支持**圈次汇总表**与**逐点原始记录表**按圈聚合（自动剔除 `Rest/静置` 工步）。
  - **GCD（恒流充放电）**：充/放电支路独立矢量路径，彻底杜绝末端串线，支持自由勾选对比圈号。
  - **dQ/dV（差分容量）**：电压单调聚合重采样消除 `dV=0` 除零爆炸 + Savitzky-Golay 实时平滑窗口与多项式阶数调节 + 自动寻峰与极化电位差 `ΔE` 标注。
  - **Rate（倍率性能）**：自动识别倍率阶梯，顶部标注 + 竖向分隔虚线 + 回切恢复率统计。
  - **CV（循环伏安）**：多扫速曲线、零参考线、扫描方向箭头、`ΔEp` 峰电位差，以及 **v0.4 新增多扫速动力学 `b` 值线性拟合插图**（`log|i_p| vs. log v`，自动标注 `b_ox`、`b_red` 与 `R²`）。
  - **EIS（阻抗谱）**：默认严格锁定 **1:1 物理比例尺**（容抗半圆绝不畸变）+ 高频半圆局部放大插图 + `Rs / Rct` 几何估算摘要。
  - **对称电池 V-t（v0.4 新增）**：水系锌电 / 锂金属刚需长循环过电位图，主图保留高频方波包络线不失真，顶部并排**双局部放大插图**使用原始未降采样点集对比早期与后期成核/沉积剥离波形。
- **8 种参比电极 / 体系一键切换（v0.4 新增）**：支持 `Li/Li⁺`、`Zn/Zn²⁺`、`Na/Na⁺`、`K/K⁺`、`RHE`、`Ag/AgCl`、`SCE`、`Full / Sym. Cell`，一键联动更新电位轴标题并渲染化学上下标。
- **萌新友好科普提示（v0.4 新增）**：底部指标栏内置轻量「看懂这张图」开关，一句话解释当前图型的科研含义与判读要点。
- **多文件叠图对比 & 图层管理**：支持一次拖入多个 CSV/TXT/XLSX 文件自动叠加为对比曲线，支持曲线显隐、改名、改色、线型/点形、**上移/下移图层排序与删除**。
- **出版级原生 SVG 引擎**：
  - 精确物理毫米尺寸（`mm`）与 `pt` 字号，所有样式内联，拖入 Adobe Illustrator / Inkscape / PPT 无损二次编辑；
  - 内置 `Nature` / `Adv. Mater.` / `JACS (ACS)` / `EES (RSC)` / `Science` 5 套顶刊模板与 6 套科研色板（含 `Okabe-Ito` 色盲友好）；
  - 学术上下标富文本（`g^-1`、`Li^+`、`R_ct`）、四面闭合框与朝内主次刻度、主刻度密度滑块（`3–8`）、可拖拽图例、学术子图角标（`a` / `(a)`）。
- **一键复制高清图 & 导出套件**：
  - 支持直接复制 **300 DPI 高清 PNG** 到系统剪贴板（直接粘贴进 Word / PPT）；
  - 支持导出纯净矢量 **SVG**、**600 DPI / 300 DPI PNG**、处理后规范 **CSV**、以及整篇论文统一风格 **Theme JSON**；
  - 底部关键指标摘要栏支持一键复制 **Markdown 对比表**。

---

## 仪器导出格式兼容 / Instrument Compatibility

| 格式 / 仪器 | 支持情况 | 说明 |
| :--- | :--- | :--- |
| `.csv` / `.tsv` / `.txt` | 已支持 | 自动探测分隔符、跳过前导元信息行、保留独立单位子行，支持弹窗手动切换表头行 |
| `.xlsx` / `.xls` | 已支持 | 基于 SheetJS 解析，多工作表支持手动切换并自动刷新列映射 |
| 编码探测 | 自动 | 优先识别 `UTF-16LE / UTF-16BE` BOM，其次严格 `UTF-8`，失败自动回退 `GB18030/GBK` |
| 物理单位标准化 | v0.3–v0.4 | 自动识别并换算 `mV/V`、`mAh g⁻¹ / Ah g⁻¹ / mAh / Ah / μAh`、`mA/A/mA g⁻¹/mA cm⁻²`、`kΩ/mΩ/Ω`、`h / min / s` 及 `HH:MM:SS` / `DD:HH:MM:SS` 时长格式；检测绝对容量时引导输入活性物质质量（mg） |
| 复杂工步与多圈 CV | v0.3 新增 | 逐点 `CC + CV` 容量归零重置自动累加（不误加已累计数据）；CV 支持按圈号或电压反转自动拆分多圈，并从 CHI 抬头行自动提取扫速 |
| 辰华 CHI / 新威 Neware / 蓝电 LAND | 已兼容常见导出 | 中英文表头词典防碰撞识别 + 同列冲突/缺质量自动弹出确认 |
| 私有二进制（`.nda` / `.ndax`） | 暂未内置 | 纯前端暂不解析私有二进制，请先在仪器软件导出为 `.xlsx`/`.csv`/`.txt` |

> **提示**：EIS 模块提供的 `Rs` / `Rct` 为基于实轴截距与半圆谷点的**几何估算值**，正式等效电路拟合请使用 ZView / RelaxIS 等专业软件。

---

## 本地开发 / Local Development

需要 Node.js 20+ 与 pnpm：

```bash
pnpm install
pnpm dev      # 启动本地开发服务器
pnpm test     # 运行 Vitest 单元测试
pnpm run build         # TypeScript 类型检查 + 生产构建（输出至 dist/）
pnpm run build:offline # 生成零依赖单文件离线 HTML（双击即用）
```

### 部署到 GitHub Pages

仓库已内置 [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml)。推送到 `main` 分支后，在 GitHub 仓库 `Settings -> Pages` 中将 Source 设为 **GitHub Actions**，即可自动完成测试、构建与静态部署（`vite.config.ts` 已配置 `base: './'`）。

---

## 许可证 / License

[MIT](./LICENSE) © 2026 VoltPlot Contributors
