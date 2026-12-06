import type { SupportSpec, SupportId } from './types';

/**
 * 两个边缘带缺口的支架（外加一个完整环对照）。
 * 缺口中心统一在 +x 方位（phi=0），便于比较缺口宽度的影响：
 *  - 支架甲：窄缺口（半角 11.5°，全口约 23°），环丝在缺口两侧形成很近的挡肩；
 *  - 支架乙：宽缺口（半角 31.5°，全口约 63°），自由边弧段更长，逃逸通道更宽；
 *  - 对照 C：完整圆环（无缺口），用于复现“中心释放后停在低曲率区/靠环”的基线。
 */
export const SUPPORTS: Record<SupportId, SupportSpec> = {
  A: {
    id: 'A',
    name: '支架甲 · 狭缺口环',
    short: '甲·窄口',
    R: 1,
    notchPhi: 0,
    notchHalf: 0.2,
    tube: 0.022,
    note: '缺口全角约 23°，两侧挡肩近；膜在缺口弧段为自由边（自然边界），其余弧段固定于环丝。',
  },
  B: {
    id: 'B',
    name: '支架乙 · 宽缺口环',
    short: '乙·宽口',
    R: 1,
    notchPhi: 0,
    notchHalf: 0.55,
    tube: 0.022,
    note: '缺口全角约 63°，自由边弧段长；珠体若被扰动带向缺口，缺少环丝阻挡即可越出。',
  },
  C: {
    id: 'C',
    name: '对照 · 完整支撑环',
    short: '对照·整环',
    R: 1,
    notchPhi: 0,
    notchHalf: 0,
    tube: 0.022,
    note: '无缺口完整环：中心释放时中心对称，珠可停在中心低曲率区，或在较大重量下被毛细力带向环壁。',
  },
};

export const SUPPORT_LIST: SupportSpec[] = [SUPPORTS.A, SUPPORTS.B, SUPPORTS.C];
export const NOTCHED_SUPPORT_IDS: SupportId[] = ['A', 'B'];

/** 方位角归一化到 (-π, π] */
export function wrapAngle(a: number): number {
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x <= -Math.PI) x += Math.PI * 2;
  return x;
}

/** 方位角相对缺口中心的角距离（弧度，0..π） */
export function notchDistance(phi: number, s: SupportSpec): number {
  return Math.abs(wrapAngle(phi - s.notchPhi));
}

/** 该方位是否落在缺口弧段（无环丝、膜为自由边、珠可越出） */
export function inNotch(phi: number, s: SupportSpec): boolean {
  return s.notchHalf > 0 && notchDistance(phi, s) < s.notchHalf;
}

/** 缺口两端挡肩的方位角 */
export function notchShoulders(s: SupportSpec): [number, number] {
  return [s.notchPhi - s.notchHalf, s.notchPhi + s.notchHalf];
}
