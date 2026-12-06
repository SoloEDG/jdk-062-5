// Node 批处理入口：
//   npx tsc -p tsconfig.check.json && node .check/features/bead/cli.js [--quick]
// 产出到 results/：全量轨迹/受力 CSV、运行 JSON、判定 JSON、SVG 对比图与 REPORT.md。
import * as fs from 'fs';
import * as path from 'path';
import type { RunRecord, SelfCheck, SupportId, Verdict } from './model/types';
import { SUPPORTS } from './model/supports';
import { runOne, verdictFor, selfCheck } from './model/batch';
import { DEFAULT_PARAMS } from './model/sim';
import { samplesToCsv, runsSummaryCsv, recordsToJson } from './lib/exporters';

const GLYPH: Record<string, string> = {
  ring_held: '环',
  settled: '停',
  notch_escape: '逃',
  rupture: '裂',
  timeout: '时',
};

const QUICK = process.argv.includes('--quick');
const OUT = path.resolve(process.cwd(), 'results');
fs.mkdirSync(OUT, { recursive: true });

const WEIGHTS = QUICK ? [0.06, 0.12, 0.2] : [0.04, 0.07, 0.11, 0.16, 0.22];
const THETAS = QUICK ? [60, 100, 140] : [40, 65, 90, 115, 140];
const REPEATS: Record<SupportId, number> = QUICK ? { A: 3, B: 3, C: 2 } : { A: 4, B: 4, C: 2 };
const MAX_TIME = 18;

const OUTCOME_COLOR: Record<string, string> = {
  ring_held: '#2f9e6e',
  settled: '#3b82c4',
  notch_escape: '#e0533d',
  rupture: '#9b5de5',
  timeout: '#94a3b8',
};
const OUTCOME_LABEL: Record<string, string> = {
  ring_held: '靠环保持',
  settled: '内部低曲率停住',
  notch_escape: '缺口逃逸',
  rupture: '膜破裂',
  timeout: '未决超时',
};

function runSweep(): RunRecord[] {
  const records: RunRecord[] = [];
  let seq = 0;
  const ids: SupportId[] = ['A', 'B', 'C'];
  const total = ids.reduce((n, sid) => n + WEIGHTS.length * THETAS.length * REPEATS[sid], 0);
  let done = 0;
  const t0 = Date.now();
  for (const sid of ids) {
    for (const W of WEIGHTS) {
      for (const th of THETAS) {
        for (let r = 0; r < REPEATS[sid]; r++) {
          const seed = 20261206 + seq * 2654435761;
          const rec = runOne({
            supportId: sid, W, thetaDeg: th, seed,
            jitterPos: 0.03, jitterVel: 0.12, maxTime: MAX_TIME,
          });
          records.push(rec);
          seq++;
          done++;
          if (done % 25 === 0) {
            process.stdout.write(`\r  扫描进度 ${done}/${total}  用时 ${((Date.now() - t0) / 1000).toFixed(0)}s`);
          }
        }
      }
    }
  }
  process.stdout.write(`\r  扫描完成 ${done}/${total}，用时 ${((Date.now() - t0) / 1000).toFixed(1)}s   \n`);
  return records;
}

/* ---------------- SVG 图表（纯字符串，无依赖） ---------------- */

function svgWrap(w: number, h: number, body: string, title: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="PingFang SC, Microsoft YaHei, sans-serif">
<rect width="${w}" height="${h}" fill="#0f1b30"/>
<text x="24" y="34" fill="#e6eefc" font-size="20" font-weight="700">${title}</text>
${body}
</svg>`;
}

function arcPolyline(cx: number, cy: number, r: number, a0: number, a1: number, n = 48): string {
  const pts: string[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * (i / n);
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy - r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function trajectorySvg(sid: SupportId, records: RunRecord[]): string {
  const W = 780;
  const H = 820;
  const cx = 360;
  const cy = 420;
  const S = 270; // 1 个相对单位的像素
  const X = (x: number) => cx + x * S;
  const Y = (y: number) => cy - y * S;
  const sup = SUPPORTS[sid];
  const body: string[] = [];
  // 网格圈
  for (const rr of [0.25, 0.5, 0.75, 1]) {
    body.push(`<circle cx="${cx}" cy="${cy}" r="${(rr * S).toFixed(1)}" fill="none" stroke="#24365a" stroke-width="1"/>`);
  }
  body.push(`<line x1="${cx - S * 1.15}" y1="${cy}" x2="${cx + S * 1.15}" y2="${cy}" stroke="#1c2c4a" stroke-width="1"/>`);
  body.push(`<line x1="${cx}" y1="${cy - S * 1.15}" x2="${cx}" y2="${cy + S * 1.15}" stroke="#1c2c4a" stroke-width="1"/>`);
  // 支撑环（有环丝弧段）
  if (sup.notchHalf > 0) {
    body.push(`<polyline points="${arcPolyline(cx, cy, S, sup.notchPhi + sup.notchHalf, sup.notchPhi + Math.PI * 2 - sup.notchHalf)}" fill="none" stroke="#7fa8d8" stroke-width="5" stroke-linecap="round"/>`);
    // 缺口自由弧（警示色）
    body.push(`<polyline points="${arcPolyline(cx, cy, S, sup.notchPhi - sup.notchHalf, sup.notchPhi + sup.notchHalf)}" fill="none" stroke="#f0a35e" stroke-width="5" stroke-linecap="round" stroke-dasharray="10 7"/>`);
    // 挡肩
    for (const a of [sup.notchPhi - sup.notchHalf, sup.notchPhi + sup.notchHalf]) {
      body.push(`<circle cx="${(cx + S * Math.cos(a)).toFixed(1)}" cy="${(cy - S * Math.sin(a)).toFixed(1)}" r="6" fill="#ffd3a0"/>`);
    }
  } else {
    body.push(`<circle cx="${cx}" cy="${cy}" r="${S}" fill="none" stroke="#7fa8d8" stroke-width="5"/>`);
  }
  // 轨迹
  for (const r of records) {
    if (r.samples.length < 2) continue;
    const pts = r.samples.map((s) => `${X(s.x).toFixed(1)},${Y(s.y).toFixed(1)}`).join(' ');
    const color = OUTCOME_COLOR[r.outcome] ?? '#fff';
    body.push(`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.7" opacity="0.72" stroke-linejoin="round"/>`);
    const s0 = r.samples[0];
    const s1 = r.samples[r.samples.length - 1];
    body.push(`<circle cx="${X(s0.x).toFixed(1)}" cy="${Y(s0.y).toFixed(1)}" r="3" fill="#e6eefc" opacity="0.9"/>`);
    body.push(`<circle cx="${X(s1.x).toFixed(1)}" cy="${Y(s1.y).toFixed(1)}" r="5" fill="${color}" stroke="#0f1b30" stroke-width="1.5"/>`);
  }
  // 图例
  const legendX = 600;
  let ly = 120;
  body.push(`<rect x="${legendX - 14}" y="${ly - 26}" width="160" height="190" rx="10" fill="#16264a" stroke="#2a3c5b"/>`);
  for (const code of ['ring_held', 'settled', 'notch_escape', 'rupture', 'timeout']) {
    const n = records.filter((r) => r.outcome === code).length;
    body.push(`<line x1="${legendX}" y1="${ly}" x2="${legendX + 26}" y2="${ly}" stroke="${OUTCOME_COLOR[code]}" stroke-width="4"/>`);
    body.push(`<text x="${legendX + 34}" y="${ly + 5}" fill="#d4e2fa" font-size="14">${OUTCOME_LABEL[code]} ${n}</text>`);
    ly += 32;
  }
  body.push(`<text x="24" y="${H - 24}" fill="#8fa6c8" font-size="13">白点=膜中心释放起点；彩色端点=终态；蓝实线=有环丝支撑弧，橙虚线=边缘缺口自由边。坐标为相对环半径。</text>`);
  return svgWrap(W, H, body.join('\n'), `${sup.name} · 重复释放轨迹（${records.length} 次，含扰动）`);
}

function matrixSvg(records: RunRecord[], verdicts: Verdict[]): string {
  const W = 980;
  const H = 560;
  const body: string[] = [];
  const cell = 58;
  const gridW = THETAS.length * cell;
  const gridH = WEIGHTS.length * cell;
  const panels: { sid: SupportId; x0: number }[] = [
    { sid: 'A', x0: 70 },
    { sid: 'B', x0: 520 },
  ];
  for (const panel of panels) {
    const x0 = panel.x0;
    const y0 = 110;
    body.push(`<text x="${x0 + gridW / 2}" y="80" text-anchor="middle" fill="#e6eefc" font-size="18" font-weight="700">${SUPPORTS[panel.sid].name}</text>`);
    THETAS.forEach((th, j) => {
      body.push(`<text x="${x0 + j * cell + cell / 2}" y="${y0 - 12}" text-anchor="middle" fill="#a7bedb" font-size="13">θ${th}°</text>`);
    });
    WEIGHTS.forEach((w, i) => {
      const y = y0 + i * cell;
      body.push(`<text x="${x0 - 12}" y="${y + cell / 2 + 5}" text-anchor="end" fill="#a7bedb" font-size="13">W=${w.toFixed(2)}</text>`);
      THETAS.forEach((th, j) => {
        const x = x0 + j * cell;
        const cellRecs = records.filter((r) => r.supportId === panel.sid && Math.abs(r.W - w) < 1e-9 && r.thetaDeg === th);
        const ret = cellRecs.filter((r) => r.retained).length / Math.max(cellRecs.length, 1);
        const bg = ret >= 0.75 ? '#17493c' : ret >= 0.4 ? '#4a3d16' : '#4a1f1f';
        body.push(`<rect x="${x}" y="${y}" width="${cell - 4}" height="${cell - 4}" rx="7" fill="${bg}" stroke="#2a3c5b"/>`);
        cellRecs.forEach((r, k) => {
          const col = k % 2;
          const row = Math.floor(k / 2);
          const dx = x + 12 + col * 22;
          const dy = y + 16 + row * 20;
          body.push(`<circle cx="${dx}" cy="${dy}" r="7" fill="${OUTCOME_COLOR[r.outcome]}" stroke="#0f1b30" stroke-width="1"/>`);
        });
      });
    });
  }
  // 图例
  let lx = 70;
  const ly = H - 40;
  for (const code of ['ring_held', 'settled', 'notch_escape', 'rupture']) {
    body.push(`<circle cx="${lx}" cy="${ly}" r="7" fill="${OUTCOME_COLOR[code]}"/>`);
    body.push(`<text x="${lx + 12}" y="${ly + 5}" fill="#d4e2fa" font-size="14">${OUTCOME_LABEL[code]}</text>`);
    lx += 150;
  }
  body.push(`<text x="70" y="${H - 12}" fill="#8fa6c8" font-size="13">每格为一个 W×θ 参数单元内的 ${REPEATS.A} 次带扰动重复释放；底色绿/黄/红表示保持率高/中/低。</text>`);
  void verdicts;
  return svgWrap(W, H, body.join('\n'), '重量–润湿角参数图谱：两个缺口支架的结局分布');
}

function forceSvg(records: RunRecord[]): string {
  const W = 980;
  const panelH = 190;
  const H = 3 * panelH + 70;
  const body: string[] = [];
  const pick = (pred: (r: RunRecord) => boolean): RunRecord | undefined => records.find(pred);
  const reps = [
    pick((r) => r.supportId === 'B' && r.outcome === 'notch_escape'),
    pick((r) => r.supportId === 'A' && r.outcome === 'ring_held'),
    pick((r) => r.supportId === 'A' && r.outcome === 'settled'),
  ].filter(Boolean) as RunRecord[];
  reps.forEach((r, pi) => {
    const y0 = 60 + pi * panelH;
    const x0 = 70;
    const pw = W - 140;
    const ph = panelH - 50;
    const tMax = Math.max(...r.samples.map((s) => s.t), 0.1);
    const fMax = Math.max(...r.samples.map((s) => Math.max(s.Fmag, Math.abs(s.Fx), Math.abs(s.Fy))), 1e-4) * 1.15;
    const X = (t: number) => x0 + (t / tMax) * pw;
    const Y = (f: number) => y0 + ph - (f / fMax) * ph;
    body.push(`<text x="${x0}" y="${y0 - 12}" fill="#e6eefc" font-size="15" font-weight="700">${r.supportName} · W=${r.W.toFixed(2)} θ=${r.thetaDeg.toFixed(0)}° · ${OUTCOME_LABEL[r.outcome]}（种子 ${r.seed}）</text>`);
    body.push(`<rect x="${x0}" y="${y0}" width="${pw}" height="${ph}" fill="#132241" stroke="#2a3c5b" rx="6"/>`);
    for (const fv of [0.25, 0.5, 0.75, 1]) {
      body.push(`<line x1="${x0}" y1="${Y(fMax * fv)}" x2="${x0 + pw}" y2="${Y(fMax * fv)}" stroke="#1e3055" stroke-width="1"/>`);
    }
    const line = (key: 'Fx' | 'Fy' | 'Fmag', color: string, w: number) => {
      const pts = r.samples.map((s) => `${X(s.t).toFixed(1)},${Y(s[key]).toFixed(1)}`).join(' ');
      body.push(`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${w}" opacity="0.95"/>`);
    };
    line('Fmag', '#ffd166', 2.4);
    line('Fx', '#6ec6ff', 1.4);
    line('Fy', '#7be0a8', 1.4);
    body.push(`<text x="${x0 + pw}" y="${y0 + ph + 18}" text-anchor="end" fill="#8fa6c8" font-size="12">t / ${tMax.toFixed(1)}s</text>`);
    body.push(`<text x="${x0 - 8}" y="${y0 + 6}" text-anchor="end" fill="#8fa6c8" font-size="12">${fMax.toFixed(3)}</text>`);
    if (pi === 0) {
      body.push(`<line x1="${W - 250}" y1="${y0 + 8}" x2="${W - 220}" y2="${y0 + 8}" stroke="#ffd166" stroke-width="3"/>`);
      body.push(`<text x="${W - 214}" y="${y0 + 13}" fill="#d4e2fa" font-size="12">|F| 合力</text>`);
      body.push(`<line x1="${W - 160}" y1="${y0 + 8}" x2="${W - 130}" y2="${y0 + 8}" stroke="#6ec6ff" stroke-width="2"/>`);
      body.push(`<text x="${W - 124}" y="${y0 + 13}" fill="#d4e2fa" font-size="12">Fx</text>`);
      body.push(`<line x1="${W - 100}" y1="${y0 + 8}" x2="${W - 70}" y2="${y0 + 8}" stroke="#7be0a8" stroke-width="2"/>`);
      body.push(`<text x="${W - 64}" y="${y0 + 13}" fill="#d4e2fa" font-size="12">Fy</text>`);
    }
  });
  return svgWrap(W, H, body.join('\n'), '沿膜受力时间序列（膜接触线力 + 柔度反馈 + 环吸引）');
}

function verdictSvg(verdicts: Verdict[]): string {
  const W = 820;
  const H = 300;
  const body: string[] = [];
  const rows = verdicts.map((v, i) => ({ v, y: 90 + i * 62 }));
  for (const { v, y } of rows) {
    body.push(`<text x="30" y="${y + 18}" fill="#e6eefc" font-size="16" font-weight="700">${v.supportId === 'C' ? '对照·完整环' : v.supportName}</text>`);
    const barX = 250;
    const barW = 480;
    body.push(`<rect x="${barX}" y="${y}" width="${barW}" height="26" rx="6" fill="#16264a"/>`);
    const seg = (code: keyof Verdict['counts'], color: string) => {
      const w = (v.counts[code] / v.total) * barW;
      return `<rect x="${barX + (Object.keys(v.counts).indexOf(code) === 0 ? 0 : 0)}" y="${y}" width="${w.toFixed(1)}" height="26" fill="${color}"/>`;
    };
    // 堆叠条（按固定顺序）
    let cursor = barX;
    const order: (keyof Verdict['counts'])[] = ['ring_held', 'settled', 'notch_escape', 'rupture', 'timeout'];
    for (const code of order) {
      const w = (v.counts[code] / v.total) * barW;
      if (w > 0) body.push(`<rect x="${cursor.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="26" fill="${OUTCOME_COLOR[code]}"/>`);
      cursor += w;
    }
    body.push(`<text x="${barX + barW + 14}" y="${y + 19}" fill="${v.verdict === '可保持' ? '#7be0a8' : v.verdict === '有条件保持' ? '#ffd166' : '#ff8a76'}" font-size="16" font-weight="700">${v.verdict} ${(v.retentionRate * 100).toFixed(0)}%</text>`);
  }
  body.push(`<text x="30" y="${H - 24}" fill="#8fa6c8" font-size="13">堆叠条自左至右：靠环保持 / 内部停住 / 缺口逃逸 / 破裂 / 超时；百分比为保持率（靠环+内部停住）。</text>`);
  return svgWrap(W, H, body.join('\n'), '两个缺口支架（与完整环对照）的保持判定');
}

/* ---------------- 报告 ---------------- */

function writeReport(records: RunRecord[], verdicts: Verdict[], check: ReturnType<typeof selfCheck>): void {
  const lines: string[] = [];
  lines.push('# 膜间 · 微珠–薄膜耦合实验报告（Node 批处理结果）');
  lines.push('');
  lines.push(`生成时间：${new Date().toLocaleString('zh-CN')}　模式：${QUICK ? 'quick' : 'full'}　运行次数：${records.length}`);
  lines.push('');
  lines.push('## 1. 模型与方法');
  lines.push('');
  lines.push('- **解析接触斑**：球形微珠半径 Rb=0.075（相对环半径 R=1），润湿角 θ 在扫描范围内取值；接触/填充角由 Young 几何闭合 α=π+β−θ，接触斑半径 a=Rb·sin(θ−β)，投影面积 Ac=πa²、润湿帽面积 Aw=2πRb²(1−cosα)。');
  lines.push('- **可移动网格**：固定拓扑的极坐标三角网格（角向 56 段、径向 10 层 + 接触斑内解析环），接触环随珠心平移，环形内部层每步 Laplacian 光顺重定位；接触环与外边界之间的张力膜用线性三角形 FEM + Jacobi-CG 求解（能量 ½T∫|∇z|²）。');
  lines.push('- **联合更新**：每步迭代“接触斑几何 β/a ↔ 移动网格 FEM 单位响应 u ↔ 竖直闭合 hC=−W/Ru”，再沿接触边积分三维张力得到膜接触线力；另由刚度柔度 C=1/Ru 的有限差分得到变形反馈力，并叠加指向有环丝支撑弧的毛细吸引力。');
  lines.push(`- **动力学与判定**：过阻尼沿膜运动 v=F/ζ（ζ=drag=${DEFAULT_PARAMS.drag}），接触角滞后钉扎阈值 Fpin=pinK·T·a（pinK=${DEFAULT_PARAMS.pinK}）；环丝弧段平面碰撞并进入捕获（可沿环滑动），缺口扇区无环丝、珠心到达 r≥R−0.08 判逃逸；坡度过大/闭合失效判破裂；阈值钉扎 0.8s 按位置区分靠环保持与内部低曲率停住。`);
  lines.push('- **扰动**：每次释放使用确定性种子，初始位置高斯扰动 σ=0.03、初始速度 σ=0.12；参数网格每格重复 2–4 次。');
  lines.push('');
  lines.push('## 2. 数值自检（完整环、中心零扰动）');
  lines.push('');
  lines.push(`- 中心水平合力残差：Fx=${check.centerFx.toExponential(2)}，Fy=${check.centerFy.toExponential(2)}（中心对称应严格为 0）。`);
  lines.push(`- 竖直闭合：接触高度由 FEM 一致刚度反力精确闭合 hC=−W/Ru（hC·Ru=−W）；接触边梯度积分的竖直分量/珠重 = ${check.fzOverW.toFixed(3)}，其差异来自线性三角形“边梯度积分”与“节点一致反力”两种力度量的离散差别（网格加密后收敛），动力学水平力直接取自同一接触边方向积分。`);
  lines.push('');
  lines.push('## 3. 两个缺口支架的保持判定');
  lines.push('');
  lines.push('| 支架 | 释放次数 | 靠环保持 | 内部停住 | 缺口逃逸 | 破裂 | 超时 | 保持率 | 判定 |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |');
  for (const v of verdicts) {
    lines.push(`| ${v.supportName} | ${v.total} | ${v.counts.ring_held} | ${v.counts.settled} | ${v.counts.notch_escape} | ${v.counts.rupture} | ${v.counts.timeout} | ${(v.retentionRate * 100).toFixed(0)}% | **${v.verdict}** |`);
  }
  lines.push('');
  for (const v of verdicts) lines.push(`- ${v.conclusion}`);
  lines.push('');
  lines.push('## 4. 参数图谱（W × θ）');
  lines.push('');
  for (const sid of ['A', 'B', 'C'] as SupportId[]) {
    lines.push(`### ${SUPPORTS[sid].name}`);
    lines.push('');
    lines.push('| W＼θ | ' + THETAS.map((t) => `${t}°`).join(' | ') + ' |');
    lines.push('| --- | ' + THETAS.map(() => '---').join(' | ') + ' |');
    for (const w of WEIGHTS) {
      const cells = THETAS.map((th) => {
        const rs = records.filter((r) => r.supportId === sid && Math.abs(r.W - w) < 1e-9 && r.thetaDeg === th);
        return rs.map((r) => GLYPH[r.outcome] ?? '?').join('');
      });
      lines.push(`| ${w.toFixed(2)} | ` + cells.map((c) => c || '—').join(' | ') + ' |');
    }
    lines.push('');
    lines.push('图例：环=靠环保持，停=内部低曲率停住，逃=缺口逃逸，裂=膜破裂，时=超时。');
    lines.push('');
  }
  lines.push('## 5. 产物文件');
  lines.push('');
  lines.push('- `bead-runs.json`：全部运行的完整记录（逐时刻轨迹与受力样本、事件、结局）。');
  lines.push('- `bead-trajectories.csv`：逐样本长表（x/y/zc/v/Fx/Fy/Fz/Fmem/Fcomp/Fwall/Fring/a/α/β/Ac/Aw/δ/κ…）。');
  lines.push('- `bead-summary.csv`：每次释放的汇总与事件序列。');
  lines.push('- `verdicts.json`：三个支架的计数、保持率与判定。');
  lines.push('- `fig-trajectories-A.svg` / `fig-trajectories-B.svg` / `fig-trajectories-C.svg`：俯视轨迹对比。');
  lines.push('- `fig-matrix.svg`：W×θ 结局图谱；`fig-forces.svg`：代表性受力时间序列；`fig-verdicts.svg`：保持率堆叠条。');
  lines.push('');
  lines.push('浏览器作品（`npm run dev`，“微珠实验”模式）可交互调节重量与润湿角范围、重复释放、轻推扰动、查看轨迹/受力曲线并保存作品对比；本报告由同一套 TypeScript 引擎编译到 Node 后批量生成，保证网页与批处理结果一致。');
  fs.writeFileSync(path.join(OUT, 'REPORT.md'), lines.join('\n'), 'utf8');
}

export function generateArtifacts(records: RunRecord[]): void {
  const check: SelfCheck = selfCheck();
  const verdicts = (['A', 'B', 'C'] as SupportId[]).map((sid) => verdictFor(records, sid));
  for (const v of verdicts) console.log(`${v.supportName}: ${v.verdict} 保持率=${(v.retentionRate * 100).toFixed(0)}%  counts=${JSON.stringify(v.counts)}`);

  fs.writeFileSync(path.join(OUT, 'bead-runs.json'), recordsToJson(records), 'utf8');
  fs.writeFileSync(path.join(OUT, 'bead-trajectories.csv'), samplesToCsv(records), 'utf8');
  fs.writeFileSync(path.join(OUT, 'bead-summary.csv'), runsSummaryCsv(records), 'utf8');
  fs.writeFileSync(path.join(OUT, 'verdicts.json'), JSON.stringify({ generatedAt: new Date().toISOString(), check, verdicts, config: { WEIGHTS, THETAS, REPEATS, MAX_TIME } }, null, 2), 'utf8');
  fs.writeFileSync(path.join(OUT, 'fig-trajectories-A.svg'), trajectorySvg('A', records.filter((r) => r.supportId === 'A')), 'utf8');
  fs.writeFileSync(path.join(OUT, 'fig-trajectories-B.svg'), trajectorySvg('B', records.filter((r) => r.supportId === 'B')), 'utf8');
  fs.writeFileSync(path.join(OUT, 'fig-trajectories-C.svg'), trajectorySvg('C', records.filter((r) => r.supportId === 'C')), 'utf8');
  fs.writeFileSync(path.join(OUT, 'fig-matrix.svg'), matrixSvg(records, verdicts), 'utf8');
  fs.writeFileSync(path.join(OUT, 'fig-forces.svg'), forceSvg(records), 'utf8');
  fs.writeFileSync(path.join(OUT, 'fig-verdicts.svg'), verdictSvg(verdicts), 'utf8');
  writeReport(records, verdicts, check);
  console.log('已写入 results/（REPORT.md、CSV/JSON、5 张 SVG）');
}

function main(): void {
  console.log('微珠–膜耦合批处理：自检…');
  const check = selfCheck();
  console.log('selfCheck', JSON.stringify(check));
  console.log('运行扫描…');
  const records = runSweep();
  generateArtifacts(records);
}

// 仅在直接作为脚本运行时执行扫描；被 regen 脚本 require 时只导出产物生成函数
if (require.main === module) {
  main();
}
