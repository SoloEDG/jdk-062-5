// 探针2：比较接触线牵引力 F_cl 与柔度梯度力 F_comp=0.5 W^2 dC/dx（C=1/Ru）
const path = require('path');
const { BeadSimulation, DEFAULT_PARAMS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'sim.js'));
const { SUPPORTS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'supports.js'));

function make(sid, W, theta) {
  return new BeadSimulation(SUPPORTS[sid], { ...DEFAULT_PARAMS, W, thetaDeg: theta, seed: 1, jitterPos: 0, jitterVel: 0 },
    { N: 56, NA: 10, smooth: 6, couplingIters: 2, maxTime: 1 });
}
function evalAt(sim, x, y) {
  sim.x = x; sim.y = y; sim.vx = 0; sim.vy = 0;
  sim.solveCoupling();
  return { Ru: sim.Ru, Fx: sim.Fx, Fy: sim.Fy, beta: sim.beta, a: sim.a, zc: sim.zc };
}
const eps = 0.03;
for (const sid of ['A', 'B', 'C']) {
  for (const W of [0.06, 0.12, 0.2]) {
    const sim = make(sid, W, 90);
    for (const x0 of [-0.7, -0.3, 0, 0.3, 0.7]) {
      const c0 = evalAt(sim, x0, 0);
      const cm = evalAt(sim, x0 - eps, 0);
      const cp = evalAt(sim, x0 + eps, 0);
      const C = (r) => 1 / r.Ru;
      const dCdx = (C(cp) - C(cm)) / (2 * eps);
      const Fcomp = 0.5 * W * W * dCdx;
      console.log(
        `${sid} W=${W.toFixed(2)} x=${x0 >= 0 ? '+' : ''}${x0.toFixed(2)} ` +
        `Ru=${c0.Ru.toFixed(3)} C=${C(c0).toFixed(3)} Fcl_x=${c0.Fx >= 0 ? '+' : ''}${c0.Fx.toFixed(5)} ` +
        `Fcomp_x=${Fcomp >= 0 ? '+' : ''}${Fcomp.toFixed(5)} β=${(c0.beta * 57.3).toFixed(1)} a=${c0.a.toFixed(3)}`
      );
    }
    console.log('');
  }
}
