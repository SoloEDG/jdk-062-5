// 微珠实验 Canvas 渲染器：可移动三角膜面（按高度/坡度着色）、缺口支架、
// 解析接触斑、微珠、沿膜受力箭头与轨迹/对比叠加。纯绘制函数，无 React 依赖。
import type { BeadSimulation } from '../model/sim';
import type { RunRecord } from '../model/types';
import { SUPPORTS, inNotch } from '../model/supports';

export interface BeadView {
  yaw: number;
  pitch: number; // 仰角（0=俯视，越大越侧视）
  zoom: number;
  wire: boolean;
  colorMode: 'height' | 'slope';
  forces: boolean;
  trails: boolean;
}

export const BEAD_VIEW_DEFAULT: BeadView = {
  yaw: -0.35,
  pitch: 0.62,
  zoom: 1,
  wire: true,
  colorMode: 'height',
  forces: true,
  trails: true,
};

interface P2 {
  x: number;
  y: number;
  z: number; // 投影深度（排序用）
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function mixColor(c1: [number, number, number], c2: [number, number, number], t: number): string {
  const r = Math.round(lerp(c1[0], c2[0], t));
  const g = Math.round(lerp(c1[1], c2[1], t));
  const b = Math.round(lerp(c1[2], c2[2], t));
  return `rgb(${r},${g},${b})`;
}
const HEIGHT_FLAT: [number, number, number] = [206, 238, 246];
const HEIGHT_MID: [number, number, number] = [42, 127, 158];
const HEIGHT_DEEP: [number, number, number] = [24, 38, 96];
const SLOPE_LOW: [number, number, number] = [18, 42, 71];
const SLOPE_MID: [number, number, number] = [45, 212, 191];
const SLOPE_HIGH: [number, number, number] = [251, 191, 36];

const OUTCOME_COLORS: Record<string, string> = {
  ring_held: '#34d399',
  settled: '#60a5fa',
  notch_escape: '#f87171',
  rupture: '#c084fc',
  timeout: '#94a3b8',
};

export function paintBead(
  ctx: CanvasRenderingContext2D,
  sim: BeadSimulation | null,
  view: BeadView,
  compare: RunRecord[],
  selected: RunRecord | null,
): void {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#13233f');
  bg.addColorStop(1, '#0c1628');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2;
  const cy = H / 2 + 26;
  const S = Math.min(W / 2.7, H / 2.15) * view.zoom;
  const cyaw = Math.cos(view.yaw);
  const syaw = Math.sin(view.yaw);
  const cp = Math.cos(view.pitch);
  const sp = Math.sin(view.pitch);

  // 世界坐标 (x,y,z) -> 屏幕
  const proj = (x: number, y: number, z: number): P2 => {
    const xr = x * cyaw - y * syaw;
    const yr = x * syaw + y * cyaw;
    return {
      x: cx + xr * S,
      y: cy + (yr * cp - z * sp) * S,
      z: yr * sp + z * cp,
    };
  };
  const projectForce = (fx: number, fy: number): { dx: number; dy: number } => {
    const xr = fx * cyaw - fy * syaw;
    const yr = fx * syaw + fy * cyaw;
    return { dx: xr * S, dy: yr * cp * S };
  };

  // 背景极坐标网格
  ctx.lineWidth = 1;
  for (const rr of [0.25, 0.5, 0.75, 1.0]) {
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const p = proj(rr * Math.cos(a), rr * Math.sin(a), 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = rr === 1 ? 'rgba(127,168,216,0.35)' : 'rgba(70,100,150,0.18)';
    ctx.stroke();
  }
  // 十字轴
  const ax0 = proj(-1.15, 0, 0);
  const ax1 = proj(1.15, 0, 0);
  const ay0 = proj(0, -1.15, 0);
  const ay1 = proj(0, 1.15, 0);
  ctx.strokeStyle = 'rgba(90,120,170,0.25)';
  ctx.beginPath();
  ctx.moveTo(ax0.x, ax0.y);
  ctx.lineTo(ax1.x, ax1.y);
  ctx.moveTo(ay0.x, ay0.y);
  ctx.lineTo(ay1.x, ay1.y);
  ctx.stroke();

  const support = sim?.support ?? SUPPORTS.B;

  // 缺口扇区高亮（退出区）
  if (support.notchHalf > 0) {
    ctx.beginPath();
    const center = proj(0, 0, 0);
    ctx.moveTo(center.x, center.y);
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const a = support.notchPhi - support.notchHalf + (2 * support.notchHalf * i) / n;
      const p = proj(support.R * Math.cos(a), support.R * Math.sin(a), 0);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(240,163,94,0.10)';
    ctx.fill();
  }

  // 支撑环：有环丝弧段（钢蓝粗线）+ 缺口自由弧（橙色虚线）
  const drawArc = (a0: number, a1: number, color: string, width: number, dash: number[] = []) => {
    ctx.beginPath();
    const n = 64;
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const p = proj(support.R * Math.cos(a), support.R * Math.sin(a), 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.setLineDash([]);
  };
  if (support.notchHalf > 0) {
    drawArc(support.notchPhi + support.notchHalf, support.notchPhi + Math.PI * 2 - support.notchHalf, '#8fb6e0', 6);
    drawArc(support.notchPhi - support.notchHalf, support.notchPhi + support.notchHalf, '#f0a35e', 6, [12, 8]);
    for (const a of [support.notchPhi - support.notchHalf, support.notchPhi + support.notchHalf]) {
      const p = proj(support.R * Math.cos(a), support.R * Math.sin(a), 0);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd3a0';
      ctx.fill();
      ctx.strokeStyle = '#7a4a1d';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  } else {
    drawArc(0, Math.PI * 2, '#8fb6e0', 6);
  }

  // 历史/对比轨迹（画在膜之下、环之上的平面层）
  const drawRecordTrail = (r: RunRecord, alpha: number, width: number) => {
    if (r.samples.length < 2) return;
    ctx.beginPath();
    r.samples.forEach((s, i) => {
      const p = proj(s.x, s.y, 0.01);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = OUTCOME_COLORS[r.outcome] ?? '#fff';
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.globalAlpha = 1;
    const end = r.samples[r.samples.length - 1];
    const pe = proj(end.x, end.y, 0.02);
    ctx.beginPath();
    ctx.arc(pe.x, pe.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = OUTCOME_COLORS[r.outcome] ?? '#fff';
    ctx.fill();
  };
  for (const r of compare) drawRecordTrail(r, 0.55, 1.8);
  if (selected && !compare.includes(selected)) drawRecordTrail(selected, 0.95, 2.6);

  if (sim) {
    const mesh = sim.mesh;
    const topo = mesh.topo;
    // 膜三角形（按平均深度排序，远先画）
    const tris = topo.tris.map((t) => {
      const za = mesh.z[t.a];
      const zb = mesh.z[t.b];
      const zc = mesh.z[t.c];
      const pa = proj(mesh.xy[t.a * 2], mesh.xy[t.a * 2 + 1], za);
      const pb = proj(mesh.xy[t.b * 2], mesh.xy[t.b * 2 + 1], zb);
      const pc = proj(mesh.xy[t.c * 2], mesh.xy[t.c * 2 + 1], zc);
      const depth = (pa.z + pb.z + pc.z) / 3;
      return { t, pa, pb, pc, depth, za: (za + zb + zc) / 3 };
    });
    tris.sort((a, b) => a.depth - b.depth);
    for (const item of tris) {
      const { t, pa, pb, pc } = item;
      let fill: string;
      if (view.colorMode === 'slope') {
        const sm = (sim.nodeSlopeActual[t.a] + sim.nodeSlopeActual[t.b] + sim.nodeSlopeActual[t.c]) / 3;
        const k = Math.max(0, Math.min(1, sm / 0.9));
        fill = k < 0.5 ? mixColor(SLOPE_LOW, SLOPE_MID, k / 0.5) : mixColor(SLOPE_MID, SLOPE_HIGH, (k - 0.5) / 0.5);
      } else {
        const k = Math.max(0, Math.min(1, -item.za / 0.22));
        fill = k < 0.55 ? mixColor(HEIGHT_FLAT, HEIGHT_MID, k / 0.55) : mixColor(HEIGHT_MID, HEIGHT_DEEP, (k - 0.55) / 0.45);
      }
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.lineTo(pc.x, pc.y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.globalAlpha = 0.86;
      ctx.fill();
      ctx.globalAlpha = 1;
      if (view.wire) {
        ctx.strokeStyle = 'rgba(196,232,255,0.16)';
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }

    // 解析接触环（亮线）
    ctx.beginPath();
    topo.contactIds.forEach((id, i) => {
      const p = proj(mesh.xy[id * 2], mesh.xy[id * 2 + 1], mesh.z[id]);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,233,176,0.95)';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 实时轨迹
    if (view.trails && sim.samples.length > 1 && !selected) {
      ctx.beginPath();
      sim.samples.forEach((s, i) => {
        const p = proj(s.x, s.y, 0.015);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.95;
      ctx.stroke();
      ctx.globalAlpha = 1;
      const s0 = sim.samples[0];
      const p0 = proj(s0.x, s0.y, 0.02);
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }

    // 受力箭头（分量 + 合力）
    if (view.forces && !sim.outcome) {
      const bc = proj(sim.x, sim.y, sim.zc);
      const arrow = (fx: number, fy: number, color: string, scale: number, width: number) => {
        const d = projectForce(fx, fy);
        const mag = Math.hypot(d.dx, d.dy);
        if (mag < 0.5) return;
        const len = Math.min(96, Math.max(10, mag * scale));
        const ux = d.dx / mag;
        const uy = d.dy / mag;
        const ex = bc.x + ux * len;
        const ey = bc.y + uy * len;
        ctx.beginPath();
        ctx.moveTo(bc.x, bc.y);
        ctx.lineTo(ex, ey);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.stroke();
        const ah = 8;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex - ux * ah - uy * ah * 0.55, ey - uy * ah + ux * ah * 0.55);
        ctx.lineTo(ex - ux * ah + uy * ah * 0.55, ey - uy * ah - ux * ah * 0.55);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };
      // 沿膜总驱动力（红）与环丝反力（黄，接触时）
      arrow(sim.Fx, sim.Fy, '#ff6b6b', 2.6, 3.2);
      if (sim.ringContact && sim.Fring > 0) {
        const phi = Math.atan2(sim.y, sim.x);
        arrow(Math.cos(phi) * sim.Fring, Math.sin(phi) * sim.Fring, '#ffd166', 2.6, 2.4);
      }
    }

    // 微珠（珍珠球）
    const bc = proj(sim.x, sim.y, sim.zc);
    const rb = Math.max(7, sim.p.Rb * S * view.zoom);
    const grad = ctx.createRadialGradient(bc.x - rb * 0.35, bc.y - rb * 0.4, rb * 0.1, bc.x, bc.y, rb);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, '#e8eefb');
    grad.addColorStop(0.8, '#b9c8e6');
    grad.addColorStop(1, '#7e93bd');
    ctx.beginPath();
    ctx.arc(bc.x, bc.y, rb, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bc.x - rb * 0.32, bc.y - rb * 0.38, rb * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();

    // 终态标记
    if (sim.outcome) {
      const color = OUTCOME_COLORS[sim.outcome] ?? '#fff';
      const pulse = 6 + 2 * Math.sin(performance.now() / 240);
      ctx.beginPath();
      ctx.arc(bc.x, bc.y, rb + pulse, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.9;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // 比例尺
  ctx.fillStyle = 'rgba(212,226,250,0.75)';
  ctx.font = '12px monospace';
  const barLen = S * 0.25;
  ctx.fillRect(W - 150, H - 26, barLen, 3);
  ctx.fillText('0.25 R', W - 150, H - 32);
  ctx.fillText('x →', W - 60, H - 40);
  ctx.fillText('y ↑（膜面）', 18, H - 18);
}
