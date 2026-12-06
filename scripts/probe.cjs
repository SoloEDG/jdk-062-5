// 受力景观探针：把珠放在不同位置，求解耦合形态，打印沿膜合力与接触状态
const path = require('path');
const { BeadSimulation, DEFAULT_PARAMS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'sim.js'));
const { SUPPORTS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'supports.js'));

const positions = [0, 0.15, 0.35, 0.6, 0.8, 0.9];
for (const sid of ['A', 'B', 'C']) {
  for (const W of [0.05, 0.12, 0.25]) {
    for (const theta of [60, 120]) {
      const sim = new BeadSimulation(SUPPORTS[sid], { ...DEFAULT_PARAMS, W, thetaDeg: theta, seed: 1, jitterPos: 0, jitterVel: 0 },
        { N: 56, NA: 10, smooth: 6, couplingIters: 2, maxTime: 1 });
      for (const x of positions) {
        sim.x = x; sim.y = 0; sim.vx = 0; sim.vy = 0;
        sim.solveCoupling();
        console.log(
          `${sid} W=${W.toFixed(2)} θ=${theta} x=${x.toFixed(2)} ` +
          `Fx=${sim.Fx >= 0 ? '+' : ''}${sim.Fx.toFixed(5)} Fy=${sim.Fy.toFixed(5)} Fz=${sim.Fz.toFixed(4)} ` +
          `β=${(sim.beta * 57.3).toFixed(1)}° a=${sim.a.toFixed(3)} zc=${sim.zc.toFixed(3)} δ=${sim.delta.toFixed(3)} ` +
          `slopeMax=${sim.maxSlope.toFixed(2)} Fpin=${sim.Fpin.toFixed(5)} cg=${sim.cgIters}`
        );
      }
    }
  }
  console.log('');
}
