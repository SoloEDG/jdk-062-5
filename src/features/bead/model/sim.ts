// 微珠—薄膜耦合仿真主类：
// 每个宏观步先做接触斑/移动网格的耦合迭代（解析几何闭合 β、a、hC，FEM 求膜响应，
// 积分接触线牵引力得到沿膜合力），再用半隐式欧拉积分微珠平面运动，
// 处理接触角钉扎、环丝碰撞、缺口越出与结局分类，并按固定间隔记录轨迹/受力样本。

import type {
  BeadParams, OutcomeCode, RunEvent, RunRecord, Sample, SupportSpec,
} from './types';
import { Rng } from './rng';
import { inNotch, wrapAngle } from './supports';
import { DEG, integrateContactLine, patchGeometry } from './contact';
import { createTopo, MovingMesh, solveUnitResponse } from './mesh';

export interface SimOptions {
  N?: number; // 角向网格分段（交互细网格 88，批处理粗网格 56）
  NA?: number; // 环形径向层数
  smooth?: number; // 网格光顺迭代数
  couplingIters?: number; // 接触斑-网格耦合迭代次数
  maxTime?: number;
  sampleDt?: number;
  runId?: string;
}

export const DEFAULT_PARAMS: BeadParams = {
  Rb: 0.075,
  W: 0.09,
  thetaDeg: 90,
  T: 1,
  mass: 0.02,
  drag: 0.015,
  pinK: 0.012,
  wallK: 0.7,
  wallRange: 0.7,
  compK: 1,
  jitterPos: 0.025,
  jitterVel: 0.05,
  seed: 1,
};

let RECORD_SEQ = 1;

export class BeadSimulation {
  support: SupportSpec;
  p: BeadParams;
  topo: ReturnType<typeof createTopo>;
  mesh: MovingMesh;
  rng: Rng;
  opts: Required<Omit<SimOptions, 'runId'>> & { runId: string };

  // 珠体运动状态
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  t = 0;

  // 耦合状态
  beta = 0.04;
  a = 0.06;
  alpha = Math.PI / 2;
  hC = 0;
  Ru = 1; // 单位接触位移的完整膜刚度反力
  zc = 0;
  zRelC = 0;
  delta = 0;
  Ac = 0;
  Aw = 0;
  feasible = true;
  nodeSlopeActual: Float64Array = new Float64Array(0);

  // 力
  Fx = 0;
  Fy = 0;
  Fz = 0;
  /** 膜接触线牵引力水平幅值 */
  Fmem = 0;
  /** 柔度梯度力幅值 */
  Fcomp = 0;
  /** 环丝毛细吸引力幅值 */
  Fwall = 0;
  Fring = 0;
  Fpin = 0;

  // 接触/钉扎/结局
  ringContact = false;
  /** 已被有环丝的支撑弧捕获（持续约束在环接触圆上，可沿环滑动；进入缺口则释放） */
  ringCaptured = false;
  pinned = false;
  ringDwell = 0;
  pinDwell = 0;
  slowDwell = 0;
  outcome: OutcomeCode | null = null;
  outcomeDetail = '';

  samples: Sample[] = [];
  events: RunEvent[] = [];
  pathLength = 0;
  maxF = 0;
  maxSlope = 0;
  currentMaxSlope = 0;
  minZ = Infinity;
  cgIters = 0;
  forceCheck?: RunRecord['check'];

  private sampleAcc = 0;
  private ringEventLogged = false;
  private pinEventLogged = false;

  constructor(support: SupportSpec, params: BeadParams, opts: SimOptions = {}) {
    this.support = support;
    this.p = { ...params };
    this.opts = {
      N: opts.N ?? 88,
      NA: opts.NA ?? 12,
      smooth: opts.smooth ?? 8,
      couplingIters: opts.couplingIters ?? 4,
      maxTime: opts.maxTime ?? 26,
      sampleDt: opts.sampleDt ?? 0.05,
      runId: opts.runId ?? `run-${RECORD_SEQ++}-${Date.now().toString(36)}`,
    };
    this.topo = createTopo(this.opts.N, 2, this.opts.NA, support);
    this.mesh = new MovingMesh(this.topo);
    this.nodeSlopeActual = new Float64Array(this.topo.nodeCount);
    this.rng = new Rng(this.p.seed);

    // 从膜中心放开，带可复现的位置/速度扰动
    this.x = this.rng.gauss() * this.p.jitterPos;
    this.y = this.rng.gauss() * this.p.jitterPos;
    this.vx = this.rng.gauss() * this.p.jitterVel;
    this.vy = this.rng.gauss() * this.p.jitterVel;
    this.events.push({
      t: 0, kind: 'release',
      detail: `膜中心释放 · W=${this.p.W.toFixed(3)} · θ=${this.p.thetaDeg.toFixed(0)}° · 种子=${this.p.seed}`,
    });
    this.solveCoupling();
    this.recordSample();
  }

  get rho(): number {
    return Math.hypot(this.x, this.y);
  }

  /** 耦合迭代：解析接触斑几何 ↔ 移动网格 FEM 膜响应 */
  solveCoupling(): void {
    const p = this.p;
    const th = p.thetaDeg * DEG;
    let beta = this.beta;
    let geom = patchGeometry(p.Rb, th, beta);
    let res = solveUnitResponse(this.mesh, p.T);
    let hC = 0;
    let slopes = new Float64Array(this.topo.N);
    const KIT = this.opts.couplingIters;

    for (let it = 0; it < KIT; it++) {
      geom = patchGeometry(p.Rb, th, beta);
      this.mesh.update(this.x, this.y, p.Rb, geom.alpha, geom.a, this.opts.smooth);
      res = solveUnitResponse(this.mesh, p.T, 1e-6);
      // 能量一致的竖直闭合：线性膜在单位接触位移下反力 Ru，珠重 W => |hC|=W/Ru
      hC = -p.W / res.Ru; // hC<0（接触环低于环平面）
      slopes = new Float64Array(this.topo.N);
      let wslope = 0;
      let sumL = 0;
      for (let i = 0; i < this.topo.N; i++) {
        slopes[i] = hC * res.edgeG[i];
        wslope += slopes[i] * res.edgeLen[i];
        sumL += res.edgeLen[i];
      }
      const betaEff = Math.atan(wslope / sumL);
      beta = Math.max(0, Math.min(beta * 0.35 + betaEff * 0.65, Math.min(th - 0.02, 1.25)));
    }
    // 用收敛后的 β 做最后一次求解，保证场与几何一致
    geom = patchGeometry(p.Rb, th, beta);
    this.mesh.update(this.x, this.y, p.Rb, geom.alpha, geom.a, this.opts.smooth);
    res = solveUnitResponse(this.mesh, p.T, 1e-6);
    this.Ru = res.Ru;
    hC = -p.W / res.Ru;
    const sumL = res.edgeLen.reduce((a, b) => a + b, 0);
    for (let i = 0; i < this.topo.N; i++) slopes[i] = hC * res.edgeG[i];

    // 写入膜高场：环形节点 z = hC*u；接触环 u=1 自然为 hC，固定外弧 u=0 自然为 0
    for (let r = this.topo.C_R; r <= this.topo.O_R; r++) {
      for (let i = 0; i < this.topo.N; i++) {
        const id = this.topo.nid(r, i);
        this.mesh.z[id] = hC * res.u[id];
      }
    }
    // 解析球面内圈高度（绝对坐标）
    this.zRelC = geom.zRelC;
    this.zc = hC - this.zRelC;
    for (let r = 1; r <= this.topo.P; r++) {
      const f = r / (this.topo.P + 1);
      const ang = f * geom.alpha;
      const zRel = -p.Rb * Math.cos(ang);
      for (let i = 0; i < this.topo.N; i++) {
        this.mesh.z[this.topo.nid(r, i)] = this.zc + zRel;
      }
    }
    this.mesh.z[0] = this.zc - p.Rb; // 珠底

    // 接触边牵引力积分 -> 膜对珠的接触线合力（水平分量 F_mem，即沿膜驱动力的接触部分）
    const angles = Array.from(res.edgePhi);
    const lengths = Array.from(res.edgeLen);
    const f = integrateContactLine(angles, lengths, Array.from(slopes), p.T);
    this.Fz = f.Fz;
    this.Fmem = Math.hypot(f.Fx, f.Fy);

    // 柔度梯度力 F_comp = ½ W² ∇C，C=1/Ru（载荷控制下的平衡势能梯度）。
    // 用收敛后的 β/a 在 (x+ε,y)、(x,y+ε) 各做一次单位膜求解（前向差分）。
    let cfx = 0;
    let cfy = 0;
    if (this.rho > 0.02) {
      const eps = 0.03;
      const c0 = 1 / res.Ru;
      const ruX = this.ruAtPosition(this.x + eps, this.y, geom);
      const ruY = this.ruAtPosition(this.x, this.y + eps, geom);
      const dCx = (1 / ruX - c0) / eps;
      const dCy = (1 / ruY - c0) / eps;
      cfx = 0.5 * p.W * p.W * dCx * p.compK;
      cfy = 0.5 * p.W * p.W * dCy * p.compK;
      // 差分改动了网格坐标，恢复中心位置（高度场已按中心解写入）
      this.mesh.update(this.x, this.y, p.Rb, geom.alpha, geom.a, this.opts.smooth);
    }
    this.Fcomp = Math.hypot(cfx, cfy);

    // 支撑环丝的毛细吸引 F_wall：载荷控制下边界势尺度 ~ W²/ℓ，方向指向最近的
    // 有环丝支撑点；缺口扇区内按距挡肩的角距离衰减（缺口中央无环丝，吸引趋零）。
    let wfx = 0;
    let wfy = 0;
    let fwallMag = 0;
    if (this.rho > 0.02) {
      const phi = Math.atan2(this.y, this.x);
      const s = this.support;
      let phiS = phi;
      let angularWeight = 1;
      if (inNotch(phi, s)) {
        const dPlus = Math.abs(wrapAngle(phi - s.notchPhi - s.notchHalf));
        const dMinus = Math.abs(wrapAngle(phi - s.notchPhi + s.notchHalf));
        phiS = s.notchPhi + (dPlus <= dMinus ? s.notchHalf : -s.notchHalf);
        const angDist = Math.abs(wrapAngle(phi - s.notchPhi));
        angularWeight = Math.max(0, Math.min(1, angDist / Math.max(s.notchHalf, 1e-6))) ** 2;
      }
      const qx = s.R * Math.cos(phiS);
      const qy = s.R * Math.sin(phiS);
      const dx = qx - this.x;
      const dy = qy - this.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-6) {
        fwallMag = p.wallK * (p.W * p.W / p.wallRange) * Math.exp(-d / p.wallRange) * angularWeight;
        wfx = (fwallMag * dx) / d;
        wfy = (fwallMag * dy) / d;
      }
    }
    this.Fwall = fwallMag;

    // 沿膜总驱动力 = 膜接触线力 + 柔度变形反馈 + 环丝毛细吸引
    this.Fx = f.Fx + cfx + wfx;
    this.Fy = f.Fy + cfy + wfy;

    // 坡度场（着色/诊断）
    this.nodeSlopeActual = new Float64Array(this.topo.nodeCount);
    for (let id = 0; id < this.topo.nodeCount; id++) {
      this.nodeSlopeActual[id] = Math.abs(hC) * res.nodeSlope[id];
    }
    this.currentMaxSlope = res.maxContactSlope * Math.abs(hC);
    this.maxSlope = Math.max(this.maxSlope, this.currentMaxSlope);
    this.cgIters = res.cgIters;

    // 状态量
    this.beta = Math.max(0, Math.atan((() => {
      let ws = 0;
      for (let i = 0; i < this.topo.N; i++) ws += slopes[i] * res.edgeLen[i];
      return ws / sumL;
    })()));
    this.a = geom.a;
    this.alpha = geom.alpha;
    this.hC = hC;
    this.delta = p.Rb - this.zc;
    this.Ac = geom.Ac;
    this.Aw = geom.Aw;
    this.feasible = geom.feasible;
    this.Fpin = p.pinK * p.T * geom.a;
    this.maxF = Math.max(this.maxF, Math.hypot(this.Fx, this.Fy));
    for (let id = 0; id < this.topo.nodeCount; id++) this.minZ = Math.min(this.minZ, this.mesh.z[id]);
  }

  /** 在指定平面位置用给定接触几何做一次单位膜求解，返回刚度反力 Ru（柔度差分用） */
  private ruAtPosition(xp: number, yp: number, geom: { alpha: number; a: number }): number {
    this.mesh.update(xp, yp, this.p.Rb, geom.alpha, geom.a, this.opts.smooth);
    const r = solveUnitResponse(this.mesh, this.p.T, 1e-6);
    return r.Ru;
  }

  /** 外部扰动：施加一次平面冲量（可指定方向角，缺省随机） */
  kick(angle?: number, mag = 0.35): void {
    const a = angle ?? this.rng.range(0, Math.PI * 2);
    this.vx += Math.cos(a) * mag;
    this.vy += Math.sin(a) * mag;
    this.pinned = false;
    this.pinDwell = 0;
    this.slowDwell = 0;
    if (this.outcome === 'settled' || this.outcome === 'timeout') {
      this.outcome = null;
      this.outcomeDetail = '';
    }
    this.events.push({ t: this.t, kind: 'kick', detail: `扰动冲量 ${mag.toFixed(2)} @ ${(a * DEG).toFixed(0)}°` });
  }

  finish(code: OutcomeCode, detail: string): void {
    if (this.outcome) return;
    this.outcome = code;
    this.outcomeDetail = detail;
    this.events.push({ t: this.t, kind: code === 'notch_escape' ? 'escape' : code === 'rupture' ? 'rupture' : 'finish', detail });
    this.recordSample();
  }

  step(dt: number): void {
    if (this.outcome) return;
    this.t += dt;
    this.solveCoupling();

    const fmag = Math.hypot(this.Fx, this.Fy);

    // 动力学：极轻微珠在膜上的过阻尼运动。阻力系数 drag=ζ，终端速度 v=F/ζ；
    // 速度以 τv≈0.22s 松弛到终端（保留扰动冲量的滑行记忆）。
    // 接触角滞后给出钉扎阈值 F_pin：|F|≤F_pin 时目标速度为零并粘住。
    const mobility = 1 / Math.max(this.p.drag, 1e-4);
    let targetX = this.Fx * mobility;
    let targetY = this.Fy * mobility;
    if (fmag <= this.Fpin) {
      targetX = 0;
      targetY = 0;
    }
    const relax = 1 - Math.exp(-dt / 0.22);
    this.vx += (targetX - this.vx) * relax;
    this.vy += (targetY - this.vy) * relax;
    let sp = Math.hypot(this.vx, this.vy);
    // 驱动力低于钉扎阈值且速度已衰减到近零 -> 静摩擦粘住
    if (fmag <= this.Fpin && sp < 0.03) {
      this.vx = 0;
      this.vy = 0;
      sp = 0;
    }
    if (sp > 1.0) {
      this.vx *= 1.0 / sp;
      this.vy *= 1.0 / sp;
      sp = 1.0;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.pathLength += sp * dt;
    this.resolveBoundary(dt);
    if (this.outcome) return;

    const wasPinned = this.pinned;
    this.pinned = sp === 0 && fmag <= this.Fpin;
    if (this.pinned && !wasPinned && !this.pinEventLogged) {
      this.pinEventLogged = true;
      this.events.push({ t: this.t, kind: 'pin', detail: `驱动力 ${fmag.toFixed(4)} ≤ 钉扎阈值 ${this.Fpin.toFixed(4)}，接触线钉扎` });
    }
    if (!this.pinned && wasPinned) {
      this.events.push({ t: this.t, kind: 'unpin', detail: `驱动力超过钉扎阈值，微珠重新启动` });
    }

    // 驻留计时与结局
    if (this.ringContact) {
      this.ringDwell += dt;
      this.pinDwell = 0;
      if (this.ringDwell > 0.35) {
        this.finish('ring_held', `抵达支撑环 φ=${(Math.atan2(this.y, this.x) * DEG).toFixed(1)}° 并被环丝保持`);
        return;
      }
    } else {
      this.ringDwell = 0;
    }
    if (this.pinned) {
      this.pinDwell += dt;
    } else {
      this.pinDwell = 0;
    }
    if (this.pinned) {
      this.pinDwell += dt;
      if (this.pinDwell > 0.8) {
        const phiNow = Math.atan2(this.y, this.x);
        const nearSupportedRing = this.rho >= this.support.R - 0.22 && !inNotch(phiNow, this.support);
        if (nearSupportedRing) {
          this.finish('ring_held', `在支撑环附近 r=${this.rho.toFixed(2)} 被环丝/毛细作用保持（φ=${(phiNow * DEG).toFixed(1)}°）`);
        } else {
          this.finish('settled', `停在膜面低曲率区 r=${this.rho.toFixed(2)}（受力平衡/接触线钉扎）`);
        }
        return;
      }
    } else {
      this.pinDwell = 0;
    }

    // 失稳/破裂判据：内部区域当前接触层坡度过大或压陷过深；
    // 环丝接触驻留期间的大坡度属于环-珠接触/近边界离散效应，由 ring_held 收尾
    if (!this.ringContact && (!this.feasible || this.currentMaxSlope > 2.5 || this.delta > 0.3)) {
      this.finish('rupture', `膜变形超出稳定阈值（当前 maxSlope=${this.currentMaxSlope.toFixed(2)}，δ=${this.delta.toFixed(2)}）`);
      return;
    }
    if (this.t >= this.opts.maxTime) {
      this.finish('timeout', `达到最大时长 ${this.opts.maxTime}s，末态 r=${this.rho.toFixed(2)} v=${Math.hypot(this.vx, this.vy).toFixed(3)}`);
      return;
    }

    this.sampleAcc += dt;
    if (this.sampleAcc >= this.opts.sampleDt) {
      this.sampleAcc = 0;
      this.recordSample();
    }
  }

  /** 环丝碰撞约束 + 缺口越出判定（2.5D 约化：平面运动受环圆约束，z 由耦合平衡给出） */
  private resolveBoundary(h: number): void {
    void h;
    const s = this.support;
    const rho = Math.hypot(this.x, this.y);
    const phi = Math.atan2(this.y, this.x);
    this.ringContact = false;
    this.Fring = 0;
    const rhoStop = s.R - (this.p.Rb + s.tube);

    if (this.ringCaptured) {
      if (inNotch(phi, s)) {
        // 沿环滑入缺口：环丝终止，释放约束，交给缺口逃逸/膜力
        this.ringCaptured = false;
      } else {
        // 持续约束在环接触圆上（允许切向滑动）
        const k = rhoStop / (rho || 1e-9);
        this.x *= k;
        this.y *= k;
        const cp = Math.cos(phi);
        const sp = Math.sin(phi);
        const vr = this.vx * cp + this.vy * sp;
        if (vr > 0) {
          this.vx -= vr * cp;
          this.vy -= vr * sp;
        }
        this.ringContact = true;
        this.Fring = Math.max(0, this.Fx * cp + this.Fy * sp);
        return;
      }
    }

    if (!inNotch(phi, s) && rho >= rhoStop && rho > 1e-9) {
      // 首次接触环丝：进入捕获状态并投影
      this.ringCaptured = true;
      const k = rhoStop / rho;
      this.x *= k;
      this.y *= k;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);
      const vr = this.vx * cp + this.vy * sp;
      if (vr > 0) {
        this.vx -= vr * cp;
        this.vy -= vr * sp;
      }
      this.ringContact = true;
      this.Fring = Math.max(0, this.Fx * cp + this.Fy * sp);
      if (!this.ringEventLogged) {
        this.ringEventLogged = true;
        this.events.push({ t: this.t, kind: 'ring', detail: `接触环丝（φ=${(phi * DEG).toFixed(1)}°），环反力≈${this.Fring.toFixed(4)}` });
      }
      return;
    }

    // 缺口内无环丝：珠心接近缺口边缘（约一个珠半径边距）即越出
    if (inNotch(phi, s) && rho >= s.R - 0.08) {
      this.finish('notch_escape', `从缺口 φ=${(phi * DEG).toFixed(1)}° 越出支撑边界（r=${rho.toFixed(2)}）`);
    }
  }

  recordSample(): void {
    this.samples.push({
      t: this.t,
      x: this.x,
      y: this.y,
      zc: this.zc,
      vx: this.vx,
      vy: this.vy,
      Fx: this.Fx,
      Fy: this.Fy,
      Fz: this.Fz,
      Fmag: Math.hypot(this.Fx, this.Fy),
      Fmem: this.Fmem,
      Fcomp: this.Fcomp,
      Fwall: this.Fwall,
      Fring: this.Fring,
      a: this.a,
      alphaDeg: this.alpha * DEG,
      betaDeg: this.beta * DEG,
      Ac: this.Ac,
      Aw: this.Aw,
      delta: this.delta,
      kappa: this.regionCurvature(),
      speed: Math.hypot(this.vx, this.vy),
      ringContact: this.ringContact,
      pinned: this.pinned,
    });
  }

  /** 背景曲率代理：外半环膜节点坡度中位值（坡度大=局部弯曲/倾斜强） */
  private regionCurvature(): number {
    const t = this.topo;
    const vals: number[] = [];
    for (let r = t.C_R + Math.floor(t.NA / 2); r <= t.O_R - 1; r++) {
      for (let i = 0; i < t.N; i++) vals.push(this.nodeSlopeActual[t.nid(r, i)]);
    }
    if (!vals.length) return 0;
    vals.sort((a, b) => a - b);
    return vals[Math.floor(vals.length / 2)];
  }

  toRecord(createdAt = Date.now()): RunRecord {
    const phiEnd = Math.atan2(this.y, this.x) * DEG;
    return {
      id: this.opts.runId,
      supportId: this.support.id,
      supportName: this.support.name,
      seed: this.p.seed,
      W: this.p.W,
      thetaDeg: this.p.thetaDeg,
      Rb: this.p.Rb,
      outcome: this.outcome ?? 'timeout',
      retained: this.outcome === 'ring_held' || this.outcome === 'settled',
      tEnd: this.t,
      xEnd: this.x,
      yEnd: this.y,
      phiEndDeg: ((phiEnd % 360) + 360) % 360,
      pathLength: this.pathLength,
      maxF: this.maxF,
      maxSlope: this.maxSlope,
      minZ: this.minZ === Infinity ? 0 : this.minZ,
      samples: this.samples.map((s) => ({ ...s })),
      events: this.events.map((e) => ({ ...e })),
      check: this.forceCheck,
      createdAt,
    };
  }
}
