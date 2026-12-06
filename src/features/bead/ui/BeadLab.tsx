import { useEffect, useRef, useState } from 'react';
import { BeadSimulation, DEFAULT_PARAMS } from '../model/sim';
import type { RunRecord, Sample, SupportId, Verdict } from '../model/types';
import { SUPPORTS } from '../model/supports';
import { runOne, verdictFor } from '../model/batch';
import { downloadText, recordsToJson, runsSummaryCsv, samplesToCsv } from '../lib/exporters';
import { addBeadWork, readBeadWorks, removeBeadWork } from '../model/storage';
import { BEAD_VIEW_DEFAULT, paintBead, type BeadView } from '../ui/paintBead';
import { ForceChart } from '../ui/ForceChart';

const OUTCOME_BADGE: Record<string, { label: string; cls: string }> = {
  ring_held: { label: '靠环保持', cls: 'badge-ring' },
  settled: { label: '低曲率停住', cls: 'badge-settle' },
  notch_escape: { label: '缺口逃逸', cls: 'badge-escape' },
  rupture: { label: '膜破裂', cls: 'badge-rupture' },
  timeout: { label: '未决超时', cls: 'badge-timeout' },
};

interface LiveStats {
  t: number; r: number; phi: number; speed: number; Ac: number; a: number;
  beta: number; Fmag: number; Fz: number; outcome: string | null; detail: string;
  theta: number; W: number; pinned: boolean; ring: boolean;
}

function createSim(sid: SupportId, W: number, theta: number, seed: number, perturb = 1): BeadSimulation {
  return new BeadSimulation(
    SUPPORTS[sid],
    {
      ...DEFAULT_PARAMS,
      W,
      thetaDeg: theta,
      seed,
      jitterPos: 0.03 * perturb,
      jitterVel: 0.12 * perturb,
    },
    { N: 88, NA: 12, smooth: 8, couplingIters: 4, maxTime: 24, sampleDt: 0.05 },
  );
}

function snapshot(sim: BeadSimulation | null): LiveStats | null {
  if (!sim) return null;
  return {
    t: sim.t,
    r: sim.rho,
    phi: (Math.atan2(sim.y, sim.x) * 180) / Math.PI,
    speed: Math.hypot(sim.vx, sim.vy),
    Ac: sim.Ac,
    a: sim.a,
    beta: sim.beta * 180 / Math.PI,
    Fmag: Math.hypot(sim.Fx, sim.Fy),
    Fz: sim.Fz,
    outcome: sim.outcome,
    detail: sim.outcomeDetail,
    theta: sim.p.thetaDeg,
    W: sim.p.W,
    pinned: sim.pinned,
    ring: sim.ringContact,
  };
}

export function BeadLab() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<BeadSimulation | null>(null);
  if (!simRef.current) simRef.current = createSim('A', 0.09, 90, 20261206, 1);

  const [supportId, setSupportId] = useState<SupportId>('A');
  const [W, setW] = useState(0.09);
  const [thetaMin, setThetaMin] = useState(40);
  const [thetaMax, setThetaMax] = useState(140);
  const [repeats, setRepeats] = useState(8);
  const [perturb, setPerturb] = useState(1);
  const [running, setRunning] = useState(true);
  const [view, setView] = useState<BeadView>(BEAD_VIEW_DEFAULT);
  const [stats, setStats] = useState<LiveStats | null>(() => snapshot(simRef.current));
  const [liveTheta, setLiveTheta] = useState(90);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [selected, setSelected] = useState<RunRecord | null>(null);
  const [compare, setCompare] = useState<RunRecord[]>([]);
  const [works, setWorks] = useState<RunRecord[]>(() => readBeadWorks());
  const [verdicts, setVerdicts] = useState<Verdict[]>([]);
  const [batch, setBatch] = useState<{ active: boolean; done: number; total: number; kind: string }>({ active: false, done: 0, total: 0, kind: '' });
  const [notice, setNotice] = useState('从膜中心放开微珠：观察接触斑、沿膜受力与膜变形；可切换两个缺口支架对比。');

  const runningRef = useRef(running);
  runningRef.current = running;
  const viewRef = useRef(view);
  viewRef.current = view;
  const compareRef = useRef(compare);
  compareRef.current = compare;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const runsRef = useRef(runs);
  runsRef.current = runs;
  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);

  // 主循环：固定步长推进物理 + 每帧绘制
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let statAcc = 0;
    const H = 1 / 30;
    const loop = (now: number) => {
      const dtReal = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sim = simRef.current;
      if (runningRef.current && sim && !sim.outcome) {
        acc += dtReal;
        let n = 0;
        while (acc >= H && n < 4) {
          sim.step(H);
          acc -= H;
          n++;
          if (sim.outcome) { acc = 0; break; }
        }
      }
      paintBead(ctx, sim, viewRef.current, compareRef.current, selectedRef.current);
      statAcc += dtReal;
      if (statAcc > 0.12) {
        statAcc = 0;
        setStats(snapshot(sim));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const randTheta = () => thetaMin + Math.random() * (thetaMax - thetaMin);
  const randSeed = () => Math.floor(Math.random() * 1_000_000_000);

  const release = (sid: SupportId = supportId, w: number = W) => {
    const theta = randTheta();
    const seed = randSeed();
    simRef.current = createSim(sid, w, theta, seed, perturb);
    setLiveTheta(theta);
    setSelected(null);
    setRunning(true);
    setStats(snapshot(simRef.current));
    setNotice(`已从膜中心释放：${SUPPORTS[sid].short} · W=${w.toFixed(2)} · 本次润湿角 θ≈${theta.toFixed(0)}° · 种子 ${seed}`);
  };

  const chooseSupport = (sid: SupportId) => {
    setSupportId(sid);
    simRef.current = createSim(sid, W, 90, 20261206 + sid.charCodeAt(0), perturb);
    setLiveTheta(90);
    setSelected(null);
    setRunning(true);
    setStats(snapshot(simRef.current));
    setNotice(`切换到${SUPPORTS[sid].name}：${SUPPORTS[sid].note}`);
  };

  const kick = () => {
    const sim = simRef.current;
    if (!sim || sim.outcome) {
      release();
      setTimeout(() => simRef.current?.kick(undefined, 0.35), 30);
      return;
    }
    sim.kick(undefined, 0.35);
    setNotice('已施加随机方向扰动冲量，观察轨迹与受力响应。');
  };

  const runBatch = async (kind: 'repeat' | 'grid') => {
    if (batch.active) return;
    const plan: { sid: SupportId; W: number; th: number; seed: number }[] = [];
    if (kind === 'repeat') {
      for (const sid of ['A', 'B'] as SupportId[]) {
        for (let i = 0; i < repeats; i++) plan.push({ sid, W, th: randTheta(), seed: randSeed() });
      }
    } else {
      for (const sid of ['A', 'B'] as SupportId[]) {
        for (const w of [0.05, 0.1, 0.16]) {
          for (const th of [50, 90, 130]) {
            for (let r = 0; r < 3; r++) plan.push({ sid, W: w, th, seed: randSeed() });
          }
        }
      }
    }
    setBatch({ active: true, done: 0, total: plan.length, kind });
    const local: RunRecord[] = [];
    for (let i = 0; i < plan.length; i++) {
      const p = plan[i];
      const rec = runOne({
        supportId: p.sid, W: p.W, thetaDeg: p.th, seed: p.seed,
        jitterPos: 0.03 * perturb, jitterVel: 0.12 * perturb, maxTime: 18,
      });
      local.push(rec);
      setBatch((b) => ({ ...b, done: i + 1 }));
      if (i % 3 === 2) await new Promise((res) => setTimeout(res, 0));
    }
    const all = [...local, ...runsRef.current];
    setRuns(all.slice(0, 120));
    setVerdicts((['A', 'B'] as SupportId[]).map((sid) => verdictFor(all, sid)));
    setBatch({ active: false, done: 0, total: 0, kind: '' });
    const esc = local.filter((r) => r.outcome === 'notch_escape').length;
    const held = local.filter((r) => r.retained).length;
    setNotice(`${kind === 'repeat' ? '重复释放' : '参数扫描'}完成：${local.length} 次，保持 ${held} 次、缺口逃逸 ${esc} 次；判定卡片与记录表已更新，轨迹/受力可查看与导出。`);
  };

  const toggleCompare = (r: RunRecord) => {
    setCompare((prev) => {
      if (prev.some((x) => x.id === r.id)) return prev.filter((x) => x.id !== r.id);
      return [...prev, r].slice(-4);
    });
  };

  const saveWork = (r: RunRecord | null) => {
    const rec = r ?? simRef.current?.toRecord();
    if (!rec) return;
    if (rec.samples.length < 3) {
      setNotice('当前运行样本不足，请先释放并等待片刻再保存。');
      return;
    }
    try {
      setWorks(addBeadWork(rec, works));
      setNotice(`已保存作品「${SUPPORTS[rec.supportId].short} W=${rec.W.toFixed(2)} θ=${rec.thetaDeg.toFixed(0)}° ${OUTCOME_BADGE[rec.outcome].label}」到本机作品记录。`);
    } catch {
      downloadText(`bead-work-${rec.id}.json`, recordsToJson([rec]), 'application/json');
      setNotice('本地存储空间不足，已改为下载该作品 JSON。');
    }
  };

  const exportAll = (kind: 'traj' | 'summary' | 'json') => {
    const records = runs.length ? runs : (simRef.current ? [simRef.current.toRecord()] : []);
    if (!records.length) return;
    if (kind === 'traj') downloadText('bead-trajectories.csv', samplesToCsv(records), 'text/csv');
    if (kind === 'summary') downloadText('bead-summary.csv', runsSummaryCsv(records), 'text/csv');
    if (kind === 'json') downloadText('bead-runs.json', recordsToJson(records), 'application/json');
    setNotice(`已导出 ${records.length} 次运行的${kind === 'traj' ? '逐时刻轨迹与受力 CSV' : kind === 'summary' ? '汇总 CSV' : '完整 JSON'}。`);
  };

  const chartSamples: Sample[] = selected ? selected.samples : simRef.current?.samples ?? [];
  const chartTitle = selected
    ? `${selected.supportName} · W=${selected.W.toFixed(2)} · θ=${selected.thetaDeg.toFixed(0)}° · ${OUTCOME_BADGE[selected.outcome].label}`
    : `当前实时释放（W=${W.toFixed(2)}，θ≈${liveTheta.toFixed(0)}°）`;

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    setView((v) => ({ ...v, yaw: d.yaw + dx * 0.008, pitch: Math.max(0.05, Math.min(1.35, d.pitch - dy * 0.008)) }));
  };
  const onPointerUp = () => { dragRef.current = null; };

  return (
    <main className="bead-lab">
      <div className="bead-intro">
        <h1>微珠实验 <small>解析接触斑 × 可移动膜网格的双向耦合</small></h1>
        <p>给定微珠重量与润湿角范围，从膜中心重复放开；同时计算接触面积、沿膜受力与薄膜变形，比较边缘带缺口的两个支架能否保持微珠。拖动画面可旋转观察。</p>
      </div>

      <div className="bead-layout">
        <aside className="bead-side">
          <section className="panel bead-controls">
            <h2>实验参数</h2>
            <div className="support-picker">
              {(['A', 'B', 'C'] as SupportId[]).map((sid) => (
                <button key={sid} className={supportId === sid ? 'primary support-btn' : 'support-btn'} aria-pressed={supportId === sid} onClick={() => chooseSupport(sid)}>
                  <strong>{SUPPORTS[sid].short}</strong>
                  <span>{sid === 'A' ? '缺口约23°' : sid === 'B' ? '缺口约63°' : '无缺口对照'}</span>
                </button>
              ))}
            </div>
            <p className="hint support-note">{SUPPORTS[supportId].note}</p>

            <label>微珠重量 W（相对 T·R）<output>{W.toFixed(3)}</output>
              <input aria-label="微珠重量" type="range" min={0.02} max={0.22} step={0.005} value={W} onChange={(e) => setW(+e.target.value)} />
            </label>
            <label>润湿角范围 θ（°）<output>{thetaMin}° – {thetaMax}°</output>
              <div className="dual-range">
                <input aria-label="润湿角下限" type="range" min={25} max={120} step={1} value={thetaMin} onChange={(e) => setThetaMin(Math.min(+e.target.value, thetaMax - 5))} />
                <input aria-label="润湿角上限" type="range" min={60} max={155} step={1} value={thetaMax} onChange={(e) => setThetaMax(Math.max(+e.target.value, thetaMin + 5))} />
              </div>
            </label>
            <label>每支架重复释放次数<output>{repeats}</output>
              <input aria-label="重复次数" type="range" min={2} max={16} step={1} value={repeats} onChange={(e) => setRepeats(+e.target.value)} />
            </label>
            <label>扰动强度（位置/速度抖动倍数）<output>{perturb.toFixed(1)}×</output>
              <input aria-label="扰动强度" type="range" min={0} max={2.5} step={0.1} value={perturb} onChange={(e) => setPerturb(+e.target.value)} />
            </label>

            <div className="pair bead-action-row">
              <button className="primary" onClick={() => release()}>从中心释放</button>
              <button onClick={kick}>轻推微珠</button>
            </div>
            <div className="pair bead-action-row">
              <button disabled={batch.active} onClick={() => runBatch('repeat')}>重复释放两支架 ×{repeats}</button>
              <button disabled={batch.active} onClick={() => runBatch('grid')}>参数扫描判定</button>
            </div>
            <div className="pair bead-action-row">
              <button aria-pressed={running} onClick={() => setRunning((r) => !r)}>{running ? '暂停推进' : '继续推进'}</button>
              <button onClick={() => saveWork(selected)}>保存当前到作品</button>
            </div>
            {batch.active && (
              <div className="batch-progress">
                <div className="batch-bar"><i style={{ width: `${(batch.done / batch.total) * 100}%` }} /></div>
                <span>{batch.kind === 'grid' ? '参数扫描' : '重复释放'}进行中 {batch.done}/{batch.total}</span>
              </div>
            )}

            <dl className="bead-metrics">
              <div><dt>模拟时间</dt><dd>{stats ? stats.t.toFixed(1) + 's' : '—'}</dd></div>
              <div><dt>离中心 r</dt><dd>{stats ? stats.r.toFixed(2) : '—'}</dd></div>
              <div><dt>方位 φ</dt><dd>{stats ? stats.phi.toFixed(0) + '°' : '—'}</dd></div>
              <div><dt>速度</dt><dd>{stats ? stats.speed.toFixed(3) : '—'}</dd></div>
              <div><dt>接触斑半径 a</dt><dd>{stats ? stats.a.toFixed(3) : '—'}</dd></div>
              <div><dt>接触面积 Ac</dt><dd>{stats ? stats.Ac.toFixed(4) : '—'}</dd></div>
              <div><dt>膜切线角 β</dt><dd>{stats ? stats.beta.toFixed(1) + '°' : '—'}</dd></div>
              <div><dt>沿膜合力 |F|</dt><dd>{stats ? stats.Fmag.toFixed(4) : '—'}</dd></div>
            </dl>
            <p className={`live-outcome ${stats?.outcome ? 'is-terminal' : ''}`}>
              {stats?.outcome ? `结局：${OUTCOME_BADGE[stats.outcome].label}｜${stats.detail}` : `本次 θ≈${liveTheta.toFixed(0)}°；微珠在膜上运动中…`}
            </p>
          </section>

          <section className="panel verdict-panel">
            <h2>两支架保持判定</h2>
            {verdicts.length === 0 ? (
              <p className="hint">运行「重复释放两支架」或「参数扫描判定」后，这里给出甲/乙支架的保持率与结论。磁盘批处理结果见项目 <code>results/REPORT.md</code>。</p>
            ) : (
              <div className="verdict-cards">
                {verdicts.map((v) => (
                  <article key={v.supportId} className={`verdict-card verdict-${v.verdict === '可保持' ? 'ok' : v.verdict === '有条件保持' ? 'cond' : 'bad'}`}>
                    <header>
                      <strong>{SUPPORTS[v.supportId].short}</strong>
                      <span className={`verdict-tag tag-${v.verdict === '可保持' ? 'ok' : v.verdict === '有条件保持' ? 'cond' : 'bad'}`}>{v.verdict}</span>
                    </header>
                    <div className="retention-track"><i style={{ width: `${v.retentionRate * 100}%` }} /></div>
                    <p className="verdict-rate">保持率 {(v.retentionRate * 100).toFixed(0)}%（{v.total} 次）</p>
                    <ul className="count-list">
                      <li className="c-ring">靠环 {v.counts.ring_held}</li>
                      <li className="c-settle">停住 {v.counts.settled}</li>
                      <li className="c-escape">逃逸 {v.counts.notch_escape}</li>
                      <li className="c-rupture">破裂 {v.counts.rupture}</li>
                      {v.counts.timeout > 0 && <li className="c-timeout">未决 {v.counts.timeout}</li>}
                    </ul>
                    <p className="verdict-conclusion">{v.conclusion}</p>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel bead-model-note">
            <details>
              <summary>模型与判定口径（可解析接触斑 + 移动网格）</summary>
              <ul>
                <li>接触斑为解析圆：a=Rb·sin(θ−β)，Ac=πa²；β 由接触角几何闭合与竖直力平衡迭代。</li>
                <li>膜为随珠移动的极坐标三角网格（接触环随珠平移、内部层 Laplacian 光顺），线性张力膜 FEM + 共轭梯度求解；每步与接触斑联合迭代。</li>
                <li>沿膜力 = 接触边张力积分 + 柔度梯度反馈 + 环丝毛细吸引；过阻尼运动，接触角滞后形成钉扎阈值。</li>
                <li>结局：靠环保持（环丝捕获或近环钉扎）、内部低曲率停住、缺口逃逸（缺口扇区到达边缘）、膜破裂（坡度/压陷超阈）、超时未决。</li>
                <li>甲：半角 11.5° 窄缺口；乙：半角 31.5° 宽缺口；C 为完整环对照。长度/力均为相对单位，彩色用于观察几何。</li>
              </ul>
            </details>
          </section>
        </aside>

        <div className="bead-main">
          <section className="viewport bead-viewport">
            <header>
              <h2>膜面形态 · 接触斑 · 珠体受力</h2>
              <span>拖动旋转视角 · 红箭头=沿膜合力 · 黄箭头=环反力</span>
            </header>
            <div className="bead-canvas-wrap">
              <canvas
                ref={canvasRef}
                width={1000}
                height={640}
                aria-label="微珠在带缺口支架薄膜上的耦合仿真画面"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              />
            </div>
            <div className="bead-viewbar">
              <div className="pair">
                <button onClick={() => setView((v) => ({ ...v, yaw: 0, pitch: 0.02 }))}>俯视</button>
                <button onClick={() => setView((v) => ({ ...BEAD_VIEW_DEFAULT, wire: v.wire, forces: v.forces, trails: v.trails, colorMode: v.colorMode }))}>斜视复位</button>
                <button aria-pressed={view.wire} onClick={() => setView((v) => ({ ...v, wire: !v.wire }))}>网格</button>
                <button aria-pressed={view.forces} onClick={() => setView((v) => ({ ...v, forces: !v.forces }))}>受力</button>
                <button aria-pressed={view.trails} onClick={() => setView((v) => ({ ...v, trails: !v.trails }))}>轨迹</button>
                <select aria-label="膜面着色方式" value={view.colorMode} onChange={(e) => setView((v) => ({ ...v, colorMode: e.target.value as BeadView['colorMode'] }))}>
                  <option value="height">按变形高度</option>
                  <option value="slope">按坡度</option>
                </select>
              </div>
              <div className="bead-legend-inline">
                <span><i className="lg lg-ring" />靠环</span>
                <span><i className="lg lg-settle" />停住</span>
                <span><i className="lg lg-escape" />逃逸</span>
                <span><i className="lg lg-rupture" />破裂</span>
                <span><i className="lg lg-amber" />缺口自由边</span>
              </div>
            </div>
          </section>

          <section className="panel bead-chart-panel">
            <header className="bead-panel-head">
              <h2>珠子沿膜受力结果</h2>
              <span className="chart-title">{chartTitle}</span>
            </header>
            <ForceChart samples={chartSamples} />
          </section>

          <section className="panel">
            <header className="bead-panel-head">
              <h2>释放记录（轨迹与受力已保留）</h2>
              <div className="pair">
                <button onClick={() => exportAll('traj')}>导出轨迹CSV</button>
                <button onClick={() => exportAll('summary')}>导出汇总CSV</button>
                <button onClick={() => exportAll('json')}>导出JSON</button>
              </div>
            </header>
            {runs.length === 0 ? (
              <p className="hint">尚未运行批量释放。点击左侧「重复释放两支架」或「参数扫描判定」；也可直接「从中心释放」观察实时实验，随后「保存当前到作品」。</p>
            ) : (
              <div className="run-table-wrap">
                <table className="run-table">
                  <thead>
                    <tr><th>#</th><th>支架</th><th>W</th><th>θ°</th><th>结局</th><th>终态 r/φ</th><th>最大|F|</th><th>时长</th><th>操作</th></tr>
                  </thead>
                  <tbody>
                    {runs.slice(0, 60).map((r, i) => {
                      const b = OUTCOME_BADGE[r.outcome];
                      return (
                        <tr key={r.id} className={selected?.id === r.id ? 'row-selected' : ''}>
                          <td>{runs.length - i}</td>
                          <td>{SUPPORTS[r.supportId].short}</td>
                          <td>{r.W.toFixed(2)}</td>
                          <td>{r.thetaDeg.toFixed(0)}</td>
                          <td><span className={`outcome-badge ${b.cls}`}>{b.label}</span></td>
                          <td className="mono">{r.xEnd.toFixed(2)},{r.yEnd.toFixed(2)}<br />{r.phiEndDeg.toFixed(0)}°</td>
                          <td className="mono">{r.maxF.toFixed(4)}</td>
                          <td className="mono">{r.tEnd.toFixed(1)}s</td>
                          <td className="row-actions">
                            <button onClick={() => setSelected(r)}>查看</button>
                            <button aria-pressed={compare.some((c) => c.id === r.id)} onClick={() => toggleCompare(r)}>叠加</button>
                            <button onClick={() => saveWork(r)}>存作品</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {compare.length > 0 && (
              <p className="hint">轨迹叠加对比：{compare.map((r) => `${SUPPORTS[r.supportId].short}·${OUTCOME_BADGE[r.outcome].label}`).join(' ＋ ')}
                <button className="link-btn" onClick={() => setCompare([])}>清空叠加</button></p>
            )}
          </section>

          <section className="panel">
            <header className="bead-panel-head">
              <h2>作品存档与对比</h2>
              <span className="hint">保存在本机浏览器（最多 8 件，含完整轨迹/受力样本）</span>
            </header>
            {works.length === 0 ? (
              <p className="hint">用记录表中的「存作品」或左侧「保存当前到作品」归档一次释放；归档后可加入轨迹叠加对比或下载 JSON。</p>
            ) : (
              <div className="work-list bead-work-list">
                {works.map((w) => (
                  <article key={w.id}>
                    <strong>{SUPPORTS[w.supportId].short} · {OUTCOME_BADGE[w.outcome].label}</strong>
                    <small>W={w.W.toFixed(2)} · θ={w.thetaDeg.toFixed(0)}° · {w.samples.length} 样本 · {new Date(w.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</small>
                    <div className="pair">
                      <button onClick={() => { setSelected(w); setNotice(`已载入存档作品 ${w.id} 的轨迹与受力曲线。`); }}>查看</button>
                      <button onClick={() => toggleCompare(w)}>叠加对比</button>
                      <button onClick={() => downloadText(`bead-work-${w.id}.json`, recordsToJson([w]), 'application/json')}>下载</button>
                      <button onClick={() => setWorks(removeBeadWork(w.id, works))}>移除</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
          <p role="status" className="bead-status">{notice}</p>
        </div>
      </div>
    </main>
  );
}
