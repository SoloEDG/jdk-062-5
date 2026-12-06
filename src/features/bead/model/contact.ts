// 可解析的接触斑模型：球形微珠与张力薄膜的接触线几何。
//
// 约定（全部在归一化长度单位中，支撑环半径 R=1）：
//  - θ 为润湿角（Young 角，弧度），扫描范围约 25°..155°；
//  - α 为接触线相对珠底的填充角；平膜极限（膜切线角 β=0）下经典关系 α = π - θ，
//    于是投影接触斑半径 a = Rb sin α = Rb sin θ，润湿帽面积 Aw = 2π Rb²(1-cos α)
//    = 2π Rb²(1+cos θ)；
//  - 膜在接触线处相对水平的切线角为 β（凹陷时膜向外上扬，β>0）。接触角几何闭合为
//    θ = π + β - α  =>  α = π + β - θ，a = Rb sin(θ - β)；
//  - 竖直方向由接触线张力合力平衡珠重：W = 2π a T sin β（离散求解时用 FEM 反力精确闭合）。
//
// 非对称边界（缺口）使接触线周向斜率不均：平均 β 由竖直平衡/迭代闭合，
// 周向斜率差交给可移动网格的 FEM 解，并据此积分出沿膜的净水平力。
// 这正是“解析接触斑 + 可移动网格共同更新形态”的分工：接触斑保持解析圆形，
// 膜面与接触线牵引由移动网格求解，二者每步迭代耦合。

export const DEG = Math.PI / 180;

export interface ContactState {
  /** 膜切线角均值 β（弧度） */
  beta: number;
  /** 填充角 α（弧度） */
  alpha: number;
  /** 接触斑半径 a */
  a: number;
  /** 投影接触面积 Ac */
  Ac: number;
  /** 球面润湿帽面积 Aw */
  Aw: number;
  /** 接触线绝对高度 hC（珠心坐标系下的 z，环平面 z=0） */
  hC: number;
  /** 珠心高度 zc */
  zc: number;
  /** 珠底相对环平面的压陷深度 δ（>0 表示珠底低于环平面） */
  delta: number;
  /** 接触线处球面相对珠心的高度 zRelC */
  zRelC: number;
  /** 闭合是否可行（重量过大时 β 触及 θ，接触斑无法承载） */
  feasible: boolean;
}

export function patchGeometry(Rb: number, theta: number, beta: number): {
  alpha: number; a: number; Ac: number; Aw: number; zRelC: number; feasible: boolean;
} {
  // β 必须小于 θ 才有正的接触半径；留 0.02 rad 数值余量
  const feasible = beta < theta - 0.02;
  const effBeta = Math.max(0, Math.min(beta, theta - 0.02));
  const alpha = Math.PI + effBeta - theta; // ∈ (0, π)
  const a = Rb * Math.sin(theta - effBeta); // = Rb sin α
  const Ac = Math.PI * a * a;
  const Aw = 2 * Math.PI * Rb * Rb * (1 - Math.cos(alpha));
  // 接触点相对珠心的高度：zRelC = -Rb cos α = Rb cos(θ-β)
  const zRelC = Rb * Math.cos(theta - effBeta);
  return { alpha, a, Ac, Aw, zRelC, feasible };
}

/**
 * 由竖直力平衡估计平均膜切线角的初值/解析根：
 * W = 2π a T sinβ，而 a = Rb sin(θ-β)。
 * 标量方程 sinβ = W / (2π T Rb sin(θ-β))，二分求根；无解返回 null（超载）。
 */
export function solveBetaAnalytic(Rb: number, W: number, T: number, theta: number): number | null {
  const f = (b: number) => Math.sin(b) - W / (2 * Math.PI * T * Rb * Math.sin(Math.max(theta - b, 1e-4)));
  let lo = 0;
  let hi = Math.min(theta - 0.05, 1.15);
  if (f(lo) >= 0) return 0; // W≈0
  if (f(hi) < 0) return null; // 重到无法由接触线张力支撑
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid) <= 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 接触线周向力积分（供校验/独立使用）：给定各节点径向斜率与弧长，返回三维合力 */
export function integrateContactLine(
  angles: number[],
  lengths: number[],
  slopes: number[],
  T: number,
): { Fx: number; Fy: number; Fz: number } {
  let Fx = 0;
  let Fy = 0;
  let Fz = 0;
  for (let i = 0; i < angles.length; i++) {
    const phi = angles[i];
    const s = slopes[i];
    const inv = 1 / Math.sqrt(1 + s * s);
    const l = lengths[i];
    // 膜面在接触线外侧的单位切向：(e_r, s)/sqrt(1+s²)；张力把珠拉向膜
    Fx += T * l * Math.cos(phi) * inv;
    Fy += T * l * Math.sin(phi) * inv;
    Fz += T * l * s * inv;
  }
  return { Fx, Fy, Fz };
}
