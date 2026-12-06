// 可移动三角网格 + 张力膜 FEM 求解。
//
// 网格拓扑固定、节点坐标随微珠移动（r-adaptive / ALE 式移动网格）：
//   中心节点 0（珠轴）
//   r=1..P          解析球面内圈（位置沿球面子午线，高度由球几何给出）
//   r=C_R=P+1       解析接触环（半径 a，随珠心平移，接触线节点）
//   r=C_R+1..O_R-1  膜环形内部层（每步用 Laplacian 弹簧光顺重定位）
//   r=O_R=C_R+NA    外边界环（固定在支撑环圆周 r=R；缺口弧段为自由边）
// 角度方向 N 等分、周期环绕。所有三角形在构建时按 xy 平面逆时针连接。

import type { SupportSpec } from './types';
import { inNotch } from './supports';

export interface Tri {
  a: number;
  b: number;
  c: number;
}

/** 三元组稀疏装配矩阵（重复条目保留，CSR matvec 时累加） */
export class TripletMatrix {
  rows: number[] = [];
  cols: number[] = [];
  vals: number[] = [];
  add(r: number, c: number, v: number): void {
    this.rows.push(r);
    this.cols.push(c);
    this.vals.push(v);
  }
}

export interface CSR {
  n: number;
  indptr: Int32Array;
  indices: Int32Array;
  data: Float64Array;
  diag: Float64Array;
}

export function buildCSR(t: TripletMatrix, n: number): CSR {
  const counts = new Int32Array(n + 1);
  for (let k = 0; k < t.rows.length; k++) counts[t.rows[k] + 1]++;
  for (let i = 1; i <= n; i++) counts[i] += counts[i - 1];
  const indptr = counts;
  const nnz = t.rows.length;
  const indices = new Int32Array(nnz);
  const data = new Float64Array(nnz);
  const cursor = Int32Array.from(indptr);
  const diag = new Float64Array(n);
  for (let k = 0; k < nnz; k++) {
    const r = t.rows[k];
    const c = t.cols[k];
    const pos = cursor[r]++;
    indices[pos] = c;
    data[pos] = t.vals[k];
    if (r === c) diag[r] += t.vals[k];
  }
  return { n, indptr, indices, data, diag };
}

export function matvec(K: CSR, x: Float64Array, y: Float64Array): void {
  const { n, indptr, indices, data } = K;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let p = indptr[i]; p < indptr[i + 1]; p++) s += data[p] * x[indices[p]];
    y[i] = s;
  }
}

/** Jacobi 预条件共轭梯度；返回迭代次数 */
export function cgSolve(
  K: CSR,
  b: Float64Array,
  x: Float64Array,
  tol = 1e-7,
  maxIt = 220,
): number {
  const n = K.n;
  const r = new Float64Array(n);
  const p = new Float64Array(n);
  const z = new Float64Array(n);
  const Ax = new Float64Array(n);
  matvec(K, x, Ax);
  let bnorm = 0;
  for (let i = 0; i < n; i++) {
    r[i] = b[i] - Ax[i];
    bnorm += b[i] * b[i];
  }
  const bn = Math.sqrt(bnorm) || 1;
  for (let i = 0; i < n; i++) z[i] = r[i] / (K.diag[i] > 1e-12 ? K.diag[i] : 1);
  p.set(z);
  let rz = 0;
  for (let i = 0; i < n; i++) rz += r[i] * z[i];
  for (let it = 0; it < maxIt; it++) {
    matvec(K, p, Ax);
    let pAp = 0;
    for (let i = 0; i < n; i++) pAp += p[i] * Ax[i];
    if (pAp <= 0) return it;
    const alpha = rz / pAp;
    let rnorm2 = 0;
    for (let i = 0; i < n; i++) {
      x[i] += alpha * p[i];
      r[i] -= alpha * Ax[i];
      rnorm2 += r[i] * r[i];
    }
    if (Math.sqrt(rnorm2) < tol * bn) return it + 1;
    for (let i = 0; i < n; i++) z[i] = r[i] / (K.diag[i] > 1e-12 ? K.diag[i] : 1);
    let rzNew = 0;
    for (let i = 0; i < n; i++) rzNew += r[i] * z[i];
    const beta = rzNew / (rz || 1);
    for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
    rz = rzNew;
  }
  return maxIt;
}

export interface MeshTopo {
  N: number; // 角向分段
  P: number; // 接触斑内解析环数
  NA: number; // 接触环到外边界的径向层数
  C_R: number; // 接触环编号
  O_R: number; // 外边界环编号
  nodeCount: number;
  tris: Tri[]; // 全部三角形（含接触斑内部）
  annularTriStart: number; // annular 三角形在 tris 中的起始下标
  contactIds: number[]; // 接触环节点 id（按 i）
  outerIds: number[]; // 外边界节点 id（按 i）
  contactMask: Uint8Array; // 节点是否属于接触环
  clampedOuter: boolean[]; // 外边界各节点是否固定 z=0（缺口弧段为 false）
  phi: Float64Array; // 各角向方位角
  nid: (r: number, i: number) => number;
}

export function createTopo(N: number, P: number, NA: number, support: SupportSpec): MeshTopo {
  const C_R = P + 1;
  const O_R = C_R + NA;
  const nid = (r: number, i: number) => 1 + r * N + ((i % N) + N) % N;
  const nodeCount = (O_R + 1) * N + 1;
  const phi = new Float64Array(N);
  for (let i = 0; i < N; i++) phi[i] = (i / N) * Math.PI * 2;

  const tris: Tri[] = [];
  // 中心扇形（中心 -> 最内圈 r=1）
  for (let i = 0; i < N; i++) {
    tris.push({ a: 0, b: nid(1, i), c: nid(1, i + 1) });
  }
  // 相邻环之间的四边形剖分
  for (let r = 1; r < O_R; r++) {
    for (let i = 0; i < N; i++) {
      const A = nid(r, i);
      const B = nid(r, i + 1);
      const C = nid(r + 1, i);
      const D = nid(r + 1, i + 1);
      tris.push({ a: A, b: C, c: D });
      tris.push({ a: A, b: D, c: B });
    }
  }
  // 环形膜三角形从环对 (C_R, C_R+1) 开始：中心扇形 N + 环对 r=1..C_R-1 共 2N*(C_R-1)
  const annularStart = N + 2 * N * (C_R - 1);

  const contactIds: number[] = [];
  const outerIds: number[] = [];
  const clampedOuter: boolean[] = [];
  const contactMask = new Uint8Array(nodeCount);
  for (let i = 0; i < N; i++) {
    const cid = nid(C_R, i);
    contactIds.push(cid);
    contactMask[cid] = 1;
    outerIds.push(nid(O_R, i));
    clampedOuter.push(!inNotch(phi[i], support));
  }
  return {
    N, P, NA, C_R, O_R, nodeCount, tris,
    annularTriStart: annularStart,
    contactIds, outerIds, contactMask, clampedOuter, phi, nid,
  };
}

/** 移动网格节点坐标（x,y）与高度 z（z 由耦合求解填充） */
export class MovingMesh {
  topo: MeshTopo;
  xy: Float64Array; // 2*nodeCount
  z: Float64Array;
  constructor(topo: MeshTopo) {
    this.topo = topo;
    this.xy = new Float64Array(topo.nodeCount * 2);
    this.z = new Float64Array(topo.nodeCount);
  }
  px(id: number): number {
    return this.xy[id * 2];
  }
  py(id: number): number {
    return this.xy[id * 2 + 1];
  }

  /**
   * 随珠更新网格位置。
   * @param Bx,By 珠心平面位置
   * @param Rb 珠半径
   * @param alpha 当前填充角
   * @param a 接触斑半径（=Rb sin alpha）
   * @param smoothIters 内部环形层 Laplacian 光顺次数
   */
  update(Bx: number, By: number, Rb: number, alpha: number, a: number, smoothIters: number): void {
    const t = this.topo;
    const { N, P, C_R, O_R, NA, phi, nid } = t;
    const R = 1; // 支撑环归一化半径（SupportSpec.R 当前恒为 1）
    // 中心
    this.xy[0] = Bx;
    this.xy[1] = By;
    // 解析内圈（球面子午线参数 f）
    for (let r = 1; r <= P; r++) {
      const f = r / (P + 1);
      const ang = f * alpha;
      const rho = Rb * Math.sin(ang);
      for (let i = 0; i < N; i++) {
        const id = nid(r, i);
        this.xy[id * 2] = Bx + rho * Math.cos(phi[i]);
        this.xy[id * 2 + 1] = By + rho * Math.sin(phi[i]);
      }
    }
    // 接触环
    for (let i = 0; i < N; i++) {
      const id = t.contactIds[i];
      this.xy[id * 2] = Bx + a * Math.cos(phi[i]);
      this.xy[id * 2 + 1] = By + a * Math.sin(phi[i]);
    }
    // 外边界环（固定在支撑环圆周）
    for (let i = 0; i < N; i++) {
      const id = t.outerIds[i];
      this.xy[id * 2] = R * Math.cos(phi[i]);
      this.xy[id * 2 + 1] = R * Math.sin(phi[i]);
    }
    // 环形内部层：接触圆与外圆的角度对应线性插值
    for (let r = C_R + 1; r < O_R; r++) {
      const tt = (r - C_R) / NA;
      for (let i = 0; i < N; i++) {
        const ic = t.contactIds[i];
        const io = t.outerIds[i];
        const id = nid(r, i);
        this.xy[id * 2] = (1 - tt) * this.xy[ic * 2] + tt * this.xy[io * 2];
        this.xy[id * 2 + 1] = (1 - tt) * this.xy[ic * 2 + 1] + tt * this.xy[io * 2 + 1];
      }
    }
    // Laplacian 弹簧光顺（固定接触环与外边界），保持单元质量、避免移动后扭曲
    if (smoothIters > 0) {
      const sx = new Float64Array(t.nodeCount);
      const sy = new Float64Array(t.nodeCount);
      for (let it = 0; it < smoothIters; it++) {
        for (let r = C_R + 1; r < O_R; r++) {
          for (let i = 0; i < N; i++) {
            const id = nid(r, i);
            const im = nid(r, i - 1);
            const ip = nid(r, i + 1);
            const rm = nid(r - 1, i);
            const rp = nid(r + 1, i);
            const ax = (this.xy[im * 2] + this.xy[ip * 2] + this.xy[rm * 2] + this.xy[rp * 2]) / 4;
            const ay = (this.xy[im * 2 + 1] + this.xy[ip * 2 + 1] + this.xy[rm * 2 + 1] + this.xy[rp * 2 + 1]) / 4;
            sx[id] = this.xy[id * 2] + 0.5 * (ax - this.xy[id * 2]);
            sy[id] = this.xy[id * 2 + 1] + 0.5 * (ay - this.xy[id * 2 + 1]);
          }
        }
        for (let r = C_R + 1; r < O_R; r++) {
          for (let i = 0; i < N; i++) {
            const id = nid(r, i);
            this.xy[id * 2] = sx[id];
            this.xy[id * 2 + 1] = sy[id];
          }
        }
      }
    }
  }
}

export interface TriGradient {
  gx: number;
  gy: number;
  area: number;
}

/** 线性三角形上的高度梯度（使用有向面积，绕向无关） */
export function triangleGradient(mesh: MovingMesh, tri: Tri, z: Float64Array): TriGradient {
  const { a, b, c } = tri;
  const x0 = mesh.xy[a * 2];
  const y0 = mesh.xy[a * 2 + 1];
  const x1 = mesh.xy[b * 2];
  const y1 = mesh.xy[b * 2 + 1];
  const x2 = mesh.xy[c * 2];
  const y2 = mesh.xy[c * 2 + 1];
  const z0 = z[a];
  const z1 = z[b];
  const z2 = z[c];
  const signed2 = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  const denom = signed2; // 标准线性三角形梯度分母为有向面积的两倍 = signed2
  const gx = (z0 * (y1 - y2) + z1 * (y2 - y0) + z2 * (y0 - y1)) / denom;
  const gy = (z0 * (x2 - x1) + z1 * (x0 - x2) + z2 * (x1 - x0)) / denom;
  return { gx, gy, area: Math.abs(signed2) / 2 };
}

export interface UnitSolveResult {
  u: Float64Array; // 单位内边界位移下的膜响应（接触环=1，固定外弧=0）
  contactG: Float64Array; // 接触节点径向斜率系数（面积加权节点梯度，诊断/着色用）
  contactLen: Float64Array; // 接触线节点的 Voronoi 弧长
  edgeG: Float64Array; // 每条接触边的法向斜率系数 ∂u/∂n（取自接触边相邻三角形，力积分用）
  edgeLen: Float64Array; // 接触边长度
  edgePhi: Float64Array; // 接触边中点相对珠心的方位角
  nodeSlope: Float64Array; // 各节点坡度 |∇u|（调用方再乘 hC）
  maxContactSlope: number; // 接触层三角形的最大 |∇u|
  Ru: number; // 完整单位位移刚度反力 R_u = u^T K u = Σ_contact (Ku)_i > 0
  cgIters: number;
}

/**
 * 组装环形膜 FEM（能量 ½ T ∫|∇z|² dA，线性三角形），
 * 求解单位接触环位移 u；接触环 u=1，固定外弧 u=0，缺口外弧为自由自然边界。
 */
export function solveUnitResponse(mesh: MovingMesh, T: number, tol = 1e-7): UnitSolveResult {
  const t = mesh.topo;
  const n = t.nodeCount;
  const prescribed = new Int8Array(n); // 0 free, 1 contact(u=1), 2 clamped outer(u=0)
  const uPrescribed = new Float64Array(n);
  for (const id of t.contactIds) {
    prescribed[id] = 1;
    uPrescribed[id] = 1;
  }
  for (let i = 0; i < t.N; i++) {
    const id = t.outerIds[i];
    if (t.clampedOuter[i]) {
      prescribed[id] = 2;
      uPrescribed[id] = 0;
    }
  }
  const freeIndex = new Int32Array(n).fill(-1);
  let nf = 0;
  for (let r = t.C_R; r <= t.O_R; r++) {
    for (let i = 0; i < t.N; i++) {
      const id = t.nid(r, i);
      if (prescribed[id] === 0) freeIndex[id] = nf++;
    }
  }
  const Kf = new TripletMatrix();
  const Kall = new TripletMatrix();
  const rhs = new Float64Array(nf);

  const gradShape = (tri: Tri) => {
    const { a, b, c } = tri;
    const x0 = mesh.xy[a * 2];
    const y0 = mesh.xy[a * 2 + 1];
    const x1 = mesh.xy[b * 2];
    const y1 = mesh.xy[b * 2 + 1];
    const x2 = mesh.xy[c * 2];
    const y2 = mesh.xy[c * 2 + 1];
    const signed2 = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    const d = signed2; // 形函数梯度分母 = 2*有向面积
    // 三个形函数梯度
    const gx = [(y1 - y2) / d, (y2 - y0) / d, (y0 - y1) / d];
    const gy = [(x2 - x1) / d, (x0 - x2) / d, (x1 - x0) / d];
    const area = Math.abs(signed2) / 2;
    return { gx, gy, area, ids: [a, b, c] as [number, number, number] };
  };

  for (let ti = t.annularTriStart; ti < t.tris.length; ti++) {
    const tri = t.tris[ti];
    const { gx, gy, area, ids } = gradShape(tri);
    const keScale = T * area;
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) {
        const kv = keScale * (gx[a] * gx[b] + gy[a] * gy[b]);
        const ga = ids[a];
        const gb = ids[b];
        Kall.add(ga, gb, kv);
        const ra = freeIndex[ga];
        const rb = freeIndex[gb];
        if (ra >= 0 && rb >= 0) Kf.add(ra, rb, kv);
      }
    }
  }

  const Kcsr = buildCSR(Kf, nf);
  const KallCsr = buildCSR(Kall, n);
  // 缩减系统右端：b_f = -(K u_p)_f，由完整刚度乘给定位移向量一次性得到
  const KuP = new Float64Array(n);
  matvec(KallCsr, uPrescribed, KuP);
  for (let i = 0; i < n; i++) {
    const fi = freeIndex[i];
    if (fi >= 0) rhs[fi] = -KuP[i];
  }
  const xf = new Float64Array(nf);
  const cgIters = cgSolve(Kcsr, rhs, xf, tol, 260);

  const u = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (prescribed[i] === 1) u[i] = 1;
    else if (prescribed[i] === 2) u[i] = 0;
    else if (freeIndex[i] >= 0) u[i] = xf[freeIndex[i]];
  }

  // 节点梯度（面积加权平均）与接触径向斜率系数
  const nodeGx = new Float64Array(n);
  const nodeGy = new Float64Array(n);
  const nodeW = new Float64Array(n);
  let maxContactSlope = 0;
  for (let ti = t.annularTriStart; ti < t.tris.length; ti++) {
    const tri = t.tris[ti];
    const g = triangleGradient(mesh, tri, u);
    for (const id of [tri.a, tri.b, tri.c]) {
      nodeGx[id] += g.gx * g.area;
      nodeGy[id] += g.gy * g.area;
      nodeW[id] += g.area;
    }
    // 接触层（含接触环节点的第一层环对）三角形
    if (t.contactMask[tri.a] || t.contactMask[tri.b] || t.contactMask[tri.c]) {
      const m = Math.hypot(g.gx, g.gy);
      if (m > maxContactSlope) maxContactSlope = m;
    }
  }
  const nodeSlope = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (nodeW[i] > 0) {
      nodeGx[i] /= nodeW[i];
      nodeGy[i] /= nodeW[i];
      nodeSlope[i] = Math.hypot(nodeGx[i], nodeGy[i]);
    }
  }

  const contactG = new Float64Array(t.N);
  for (let i = 0; i < t.N; i++) {
    const id = t.contactIds[i];
    const c = Math.cos(t.phi[i]);
    const s = Math.sin(t.phi[i]);
    contactG[i] = nodeGx[id] * c + nodeGy[id] * s; // ∂u/∂ρ
  }
  // 接触线多边形 Voronoi 弧长
  const contactLen = new Float64Array(t.N);
  for (let i = 0; i < t.N; i++) {
    const ci = t.contactIds[i];
    const im = t.contactIds[(i + t.N - 1) % t.N];
    const ip = t.contactIds[(i + 1) % t.N];
    const l1 = Math.hypot(mesh.xy[ci * 2] - mesh.xy[im * 2], mesh.xy[ci * 2 + 1] - mesh.xy[im * 2 + 1]);
    const l2 = Math.hypot(mesh.xy[ip * 2] - mesh.xy[ci * 2], mesh.xy[ip * 2 + 1] - mesh.xy[ci * 2 + 1]);
    contactLen[i] = (l1 + l2) / 2;
  }

  // 接触边牵引力所需的边法向斜率：接触边 A_i-B_{i+1} 属于三角形 [A,D,B]
  const edgeG = new Float64Array(t.N);
  const edgeLen = new Float64Array(t.N);
  const edgePhi = new Float64Array(t.N);
  const bx = mesh.xy[0];
  const by = mesh.xy[1];
  for (let i = 0; i < t.N; i++) {
    const A = t.contactIds[i];
    const B = t.contactIds[(i + 1) % t.N];
    const D = t.nid(t.C_R + 1, (i + 1) % t.N);
    const tri: Tri = { a: A, b: D, c: B };
    const g = triangleGradient(mesh, tri, u);
    const mx = (mesh.xy[A * 2] + mesh.xy[B * 2]) / 2;
    const my = (mesh.xy[A * 2 + 1] + mesh.xy[B * 2 + 1]) / 2;
    let nx = mx - bx;
    let ny = my - by;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    edgeG[i] = g.gx * nx + g.gy * ny;
    edgeLen[i] = Math.hypot(mesh.xy[B * 2] - mesh.xy[A * 2], mesh.xy[B * 2 + 1] - mesh.xy[A * 2 + 1]);
    edgePhi[i] = Math.atan2(ny, nx);
  }

  // 完整单位刚度反力：R_u = u^T K u = Σ_{接触环} (K u)_i（自由节点平衡残差为 0，固定外弧 u=0）
  const KuFull = new Float64Array(n);
  matvec(KallCsr, u, KuFull);
  let Ru = 0;
  for (const id of t.contactIds) Ru += KuFull[id];

  return { u, contactG, contactLen, edgeG, edgeLen, edgePhi, nodeSlope, maxContactSlope, Ru, cgIters };
}
