// 批量实验：在两个（及对照）缺口支架上重复释放微珠，支持重量×润湿角网格扫描与扰动重复。
// 全部使用粗网格、固定步长，供浏览器“重复释放/参数扫描”与 Node CLI 结果批处理共用。

import type { BeadParams, RunRecord, SelfCheck, SupportId, Verdict } from './types';
import { SUPPORTS } from './supports';
import { BeadSimulation, DEFAULT_PARAMS } from './sim';

export interface RunOneOptions {
  supportId: SupportId;
  W: number;
  thetaDeg: number;
  seed: number;
  jitterPos?: number;
  jitterVel?: number;
  maxTime?: number;
  fine?: boolean;
}

export function runOne(o: RunOneOptions): RunRecord {
  const support = SUPPORTS[o.supportId];
  const params: BeadParams = {
    ...DEFAULT_PARAMS,
    W: o.W,
    thetaDeg: o.thetaDeg,
    seed: o.seed,
    jitterPos: o.jitterPos ?? DEFAULT_PARAMS.jitterPos,
    jitterVel: o.jitterVel ?? DEFAULT_PARAMS.jitterVel,
  };
  const sim = new BeadSimulation(support, params, o.fine
    ? { N: 88, NA: 12, smooth: 8, couplingIters: 4, maxTime: o.maxTime ?? 26 }
    : { N: 56, NA: 10, smooth: 6, couplingIters: 1, maxTime: o.maxTime ?? 20 });
  const dt = 1 / 40;
  let guard = 0;
  const maxSteps = Math.ceil((o.maxTime ?? 20) / dt) + 5;
  while (!sim.outcome && guard < maxSteps) {
    sim.step(dt);
    guard++;
  }
  if (!sim.outcome) sim.finish?.('timeout', '批处理步数上限');
  return sim.toRecord();
}

export interface RepeatSeriesOptions {
  supportIds: SupportId[];
  W: number;
  thetaMin: number;
  thetaMax: number;
  repeats: number;
  seedBase?: number;
  jitterPos?: number;
  jitterVel?: number;
  maxTime?: number;
}

/** 固定重量、润湿角在范围内抽样，带扰动重复释放（题目主实验） */
export function runRepeatSeries(o: RepeatSeriesOptions): RunRecord[] {
  const out: RunRecord[] = [];
  let k = 0;
  for (const sid of o.supportIds) {
    for (let r = 0; r < o.repeats; r++) {
      const seed = (o.seedBase ?? 20261206) + k * 104729 + r * 7919;
      // 由种子确定性地抽一个润湿角
      const u = ((Math.sin(seed * 12.9898) * 43758.5453) % 1 + 1) % 1;
      const theta = o.thetaMin + (o.thetaMax - o.thetaMin) * u;
      out.push(runOne({
        supportId: sid, W: o.W, thetaDeg: theta, seed,
        jitterPos: o.jitterPos, jitterVel: o.jitterVel, maxTime: o.maxTime,
      }));
      k++;
    }
  }
  return out;
}

export interface GridOptions {
  supportIds: SupportId[];
  weights: number[];
  thetas: number[];
  repeatsPerCell: number;
  seedBase?: number;
  jitterPos?: number;
  jitterVel?: number;
  maxTime?: number;
  onProgress?: (done: number, total: number) => void;
}

/** 重量 × 润湿角网格扫描，每格重复若干次（扰动） */
export function runGrid(o: GridOptions): RunRecord[] {
  const out: RunRecord[] = [];
  const total = o.supportIds.length * o.weights.length * o.thetas.length * o.repeatsPerCell;
  let done = 0;
  let seq = 0;
  for (const sid of o.supportIds) {
    for (const W of o.weights) {
      for (const theta of o.thetas) {
        for (let r = 0; r < o.repeatsPerCell; r++) {
          const seed = (o.seedBase ?? 4242) + seq * 2654435761;
          out.push(runOne({
            supportId: sid, W, thetaDeg: theta, seed,
            jitterPos: o.jitterPos ?? 0.03, jitterVel: o.jitterVel ?? 0.07,
            maxTime: o.maxTime ?? 22,
          }));
          seq++;
          done++;
          o.onProgress?.(done, total);
        }
      }
    }
  }
  return out;
}

export function verdictFor(records: RunRecord[], supportId: SupportId): Verdict {
  const list = records.filter((r) => r.supportId === supportId);
  const counts: Verdict['counts'] = { ring_held: 0, settled: 0, notch_escape: 0, rupture: 0, timeout: 0 };
  for (const r of list) counts[r.outcome]++;
  const total = list.length || 1;
  const ringRate = counts.ring_held / total;
  const settleRate = counts.settled / total;
  const escapeRate = counts.notch_escape / total;
  const ruptureRate = counts.rupture / total;
  const retentionRate = (counts.ring_held + counts.settled) / total;
  let verdict: Verdict['verdict'];
  if (retentionRate >= 0.85 && escapeRate <= 0.15) verdict = '可保持';
  else if (retentionRate >= 0.55) verdict = '有条件保持';
  else verdict = '难以保持';
  const parts: string[] = [];
  parts.push(`共 ${list.length} 次释放：靠环保持 ${counts.ring_held}（${(ringRate * 100).toFixed(0)}%）`);
  parts.push(`内部低曲率区停住 ${counts.settled}（${(settleRate * 100).toFixed(0)}%）`);
  if (counts.notch_escape) parts.push(`缺口逃逸 ${counts.notch_escape}（${(escapeRate * 100).toFixed(0)}%）`);
  if (counts.rupture) parts.push(`膜破裂 ${counts.rupture}`);
  if (counts.timeout) parts.push(`未决 ${counts.timeout}`);
  let conclusion: string;
  if (verdict === '可保持') {
    conclusion = `在给定重量/润湿角范围与扰动下，${SUPPORTS[supportId].short} 能稳定把微珠保留在膜上（保持率 ${(retentionRate * 100).toFixed(0)}%）。`;
  } else if (verdict === '有条件保持') {
    conclusion = `保持依赖参数与扰动方向：保持率 ${(retentionRate * 100).toFixed(0)}%，缺口逃逸率 ${(escapeRate * 100).toFixed(0)}%；窄参数窗口内可保持。`;
  } else {
    conclusion = `该支架的缺口使多次释放中微珠越出/失稳（保持率仅 ${(retentionRate * 100).toFixed(0)}%，逃逸 ${(escapeRate * 100).toFixed(0)}%），不能稳定保持。`;
  }
  return {
    supportId, supportName: SUPPORTS[supportId].name,
    total: list.length, counts, retentionRate, ringRate, settleRate, escapeRate, ruptureRate,
    verdict, conclusion: parts.join('；') + '。' + conclusion,
  };
}

/** 模型自检：完整环中心对称释放时水平合力应抵消、竖直合力应等于重量 */
export function selfCheck(): SelfCheck {
  const sim = new BeadSimulation(
    SUPPORTS.C,
    { ...DEFAULT_PARAMS, W: 0.08, thetaDeg: 90, seed: 7, jitterPos: 0, jitterVel: 0 },
    { N: 96, NA: 14, smooth: 10, couplingIters: 5, maxTime: 1, sampleDt: 1 },
  );
  sim.solveCoupling();
  return {
    centerFx: sim.Fx,
    centerFy: sim.Fy,
    fzOverW: sim.Fz / 0.08,
  };
}
