const path = require('path');
const { BeadSimulation, DEFAULT_PARAMS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'sim.js'));
const { SUPPORTS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'supports.js'));
const sim = new BeadSimulation(SUPPORTS.C, { ...DEFAULT_PARAMS, W: 0.08, thetaDeg: 90, seed: 7, jitterPos: 0, jitterVel: 0 },
  { N: 96, NA: 14, smooth: 10, couplingIters: 5, maxTime: 1, sampleDt: 1 });
sim.solveCoupling();
// 重新取最后一次 res 不可得；用样本里的 Fz 与内部量打印
console.log('Fz=', sim.Fz, 'W=', 0.08, 'ratio=', sim.Fz / 0.08);
console.log('Ru=', sim.Ru, 'hC=', sim.hC, 'beta=', sim.beta * 57.3, 'a=', sim.a, 'zc=', sim.zc, 'delta=', sim.delta);
console.log('Fmem=', sim.Fmem, 'Fcomp=', sim.Fcomp, 'Fwall=', sim.Fwall, 'Fx=', sim.Fx);
// 直接用 mesh + 重算一次单位解核对边积分
const m = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'mesh.js'));
const res = m.solveUnitResponse(sim.mesh, 1, 1e-8);
let lin = 0, exact = 0, lenSum = 0;
for (let i = 0; i < sim.topo.N; i++) {
  const s = sim.hC * res.edgeG[i];
  lin += s * res.edgeLen[i];
  exact += (s / Math.sqrt(1 + s * s)) * res.edgeLen[i];
  lenSum += res.edgeLen[i];
}
console.log('sum edgeLen=', lenSum.toFixed(4), 'linear Fz/T=', lin.toFixed(4), 'exact Fz/T=', exact.toFixed(4), 'hC*Ru=', (sim.hC * res.Ru).toFixed(4));
console.log('Ru(re-solve)=', res.Ru.toFixed(4));
