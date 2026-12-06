// 微珠—薄膜耦合仿真的核心类型（纯 TypeScript，无 DOM/React 依赖，可同时用于浏览器与 Node 批处理）

export type SupportId = 'A' | 'B' | 'C';

/** 释放结局分类 */
export type OutcomeCode =
  | 'ring_held' // 靠向支撑环，被环丝挡住并保持
  | 'settled' // 在内部低曲率区被接触线钉扎而停住
  | 'notch_escape' // 从边缘缺口离开膜面（保持失败）
  | 'rupture' // 变形/斜率超出稳定阈值，膜失稳破裂
  | 'timeout'; // 到达最大模拟时长仍未终止

export interface SupportSpec {
  id: SupportId;
  name: string;
  short: string;
  /** 支撑环半径（相对单位，全系统一 R=1） */
  R: number;
  /** 缺口中心方位角（弧度，膜平面 x-y） */
  notchPhi: number;
  /** 缺口半角宽（弧度）；0 表示完整环对照 */
  notchHalf: number;
  /** 环丝半径（碰撞管半径） */
  tube: number;
  note: string;
}

export interface BeadParams {
  /** 微珠半径 Rb（相对长度单位） */
  Rb: number;
  /** 微珠重量 W=mg，以 T*R 为归一化单位（T 为膜张力，R 为环半径） */
  W: number;
  /** 润湿角 θ（度） */
  thetaDeg: number;
  /** 膜张力 T（归一化，默认 1；肥皂膜两表面的贡献已并入有效张力） */
  T: number;
  /** 微珠等效质量（归一化，极轻） */
  mass: number;
  /** 沿膜运动的黏性阻尼系数 c */
  drag: number;
  /** 接触角滞后导致的钉扎阈值系数：F_pin = pinK * T * a */
  pinK: number;
  /** 支撑环丝的毛细吸引强度系数（珠—线边界吸引） */
  wallK: number;
  /** 环丝吸引的作用距离（相对单位） */
  wallRange: number;
  /** 柔度梯度力（膜变形反馈）放大系数 */
  compK: number;
  /** 释放初始位置扰动标准差 */
  jitterPos: number;
  /** 释放初始速度扰动标准差 */
  jitterVel: number;
  /** 随机种子（可复现扰动） */
  seed: number;
}

export interface Sample {
  t: number;
  x: number;
  y: number;
  /** 珠心高度 zc */
  zc: number;
  vx: number;
  vy: number;
  /** 膜接触线对微珠的合力（沿膜 / 三维） */
  Fx: number;
  Fy: number;
  Fz: number;
  Fmag: number;
  /** 膜接触线牵引力水平分量幅值（FEM+解析接触斑积分） */
  Fmem: number;
  /** 膜柔度梯度力幅值（变形反馈，趋向更易变形区域） */
  Fcomp: number;
  /** 指向有环丝支撑弧的毛细吸引力幅值 */
  Fwall: number;
  /** 支撑环丝的法向反力大小 */
  Fring: number;
  /** 解析接触斑半径 a */
  a: number;
  /** 接触/填充角 α（度） */
  alphaDeg: number;
  /** 接触线处膜切线角 β（度，均值） */
  betaDeg: number;
  /** 投影接触面积 Ac=πa² */
  Ac: number;
  /** 球面润湿帽面积 Aw=2πRb²(1-cosα) */
  Aw: number;
  /** 压陷深度 δ */
  delta: number;
  /** 膜面背景曲率代理（外半环节点坡度中位值） */
  kappa: number;
  speed: number;
  ringContact: boolean;
  pinned: boolean;
}

export interface RunEvent {
  t: number;
  kind: 'release' | 'kick' | 'pin' | 'unpin' | 'ring' | 'settle' | 'escape' | 'rupture' | 'finish';
  detail: string;
}

export interface SelfCheck {
  centerFx: number;
  centerFy: number;
  fzOverW: number;
}

export interface RunRecord {
  id: string;
  supportId: SupportId;
  supportName: string;
  seed: number;
  W: number;
  thetaDeg: number;
  Rb: number;
  outcome: OutcomeCode;
  /** 是否仍被支架/膜保持（ring_held 与 settled 为 true；escape/rupture 为 false；timeout 按未决） */
  retained: boolean;
  tEnd: number;
  xEnd: number;
  yEnd: number;
  phiEndDeg: number;
  pathLength: number;
  maxF: number;
  maxSlope: number;
  minZ: number;
  samples: Sample[];
  events: RunEvent[];
  /** 自检：中心对称释放时水平合力残差与竖直力平衡误差 */
  check?: SelfCheck;
  createdAt: number;
}

export interface SweepCell {
  supportId: SupportId;
  W: number;
  thetaDeg: number;
  repeats: RunRecord[];
}

export interface Verdict {
  supportId: SupportId;
  supportName: string;
  total: number;
  counts: Record<OutcomeCode, number>;
  retentionRate: number;
  ringRate: number;
  settleRate: number;
  escapeRate: number;
  ruptureRate: number;
  verdict: '可保持' | '有条件保持' | '难以保持';
  conclusion: string;
}
