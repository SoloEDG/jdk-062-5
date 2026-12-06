const path = require('path');
const { BeadSimulation, DEFAULT_PARAMS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'sim.js'));
const { SUPPORTS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'supports.js'));

const sid = process.argv[2] || 'B';
const W = parseFloat(process.argv[3] || '0.22');
const th = parseFloat(process.argv[4] || '90');
const seed = parseInt(process.argv[5] || '1010', 10);
const sim = new BeadSimulation(SUPPORTS[sid], { ...DEFAULT_PARAMS, W, thetaDeg: th, seed, jitterPos: 0.03, jitterVel: 0.1 },
  { N: 56, NA: 10, smooth: 6, couplingIters: 2, maxTime: 18 });
const dt = 1 / 40;
for (let i = 0; i < 760; i++) {
  sim.step(dt);
  if (i % 20 === 0 || sim.outcome) {
    console.log(
      `t=${sim.t.toFixed(2)} pos=(${sim.x.toFixed(3)},${sim.y.toFixed(3)}) rho=${sim.rho.toFixed(3)} phi=${(Math.atan2(sim.y, sim.x) * 57.3).toFixed(1)} ` +
      `v=(${sim.vx.toFixed(3)},${sim.vy.toFixed(3)}) sp=${Math.hypot(sim.vx, sim.vy).toFixed(3)} ` +
      `F=(${sim.Fx.toFixed(5)},${sim.Fy.toFixed(5)}) mem=${sim.Fmem.toFixed(5)} comp=${sim.Fcomp.toFixed(5)} wall=${sim.Fwall.toFixed(5)} pin=${sim.Fpin.toFixed(5)} ` +
      `pinned=${sim.pinned} ring=${sim.ringContact} out=${sim.outcome ?? '-'}`
    );
  }
  if (sim.outcome) { console.log('DETAIL', sim.outcomeDetail); break; }
}
console.log('events:', sim.events.map((e) => `${e.t.toFixed(1)}:${e.kind}`).join(' '));
