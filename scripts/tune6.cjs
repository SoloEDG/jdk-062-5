// 在 η 标定后的引擎上快速测试力参数组合（直接构造 BeadSimulation）
const path = require('path');
const { BeadSimulation, DEFAULT_PARAMS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'sim.js'));
const { SUPPORTS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'supports.js'));

const Ws = [0.08, 0.16];
const Ths = [70, 110];
const reps = 3;
const tag = { ring_held: 'R', settled: 'S', notch_escape: 'E', rupture: 'X', timeout: 'T' };
const sets = [
  { name: 'wall1.0 pin0.008', wallK: 1.0, pinK: 0.008 },
  { name: 'wall1.4 pin0.006', wallK: 1.4, pinK: 0.006 },
  { name: 'wall0.9 pin0.010', wallK: 0.9, pinK: 0.010 },
];

function run(sid, W, th, seed, cfg) {
  const sim = new BeadSimulation(SUPPORTS[sid], {
    ...DEFAULT_PARAMS, W, thetaDeg: th, seed, wallK: cfg.wallK, pinK: cfg.pinK,
    jitterPos: 0.03, jitterVel: 0.12,
  }, { N: 56, NA: 10, smooth: 6, couplingIters: 1, maxTime: 14 });
  const dt = 1 / 40;
  let g = 0;
  while (!sim.outcome && g < 600) { sim.step(dt); g++; }
  return sim.outcome ?? 'timeout';
}

const t0 = Date.now();
for (const cfg of sets) {
  console.log(`\n##### ${cfg.name} #####`);
  for (const sid of ['A', 'B', 'C']) {
    const counts = { R: 0, S: 0, E: 0, X: 0, T: 0 };
    const detail = [];
    for (const W of Ws) for (const th of Ths) for (let r = 0; r < reps; r++) {
      const code = run(sid, W, th, 9000 + Math.round(W * 10000) + th * 23 + r * 131, cfg);
      counts[tag[code]]++;
      detail.push(`${W}/${th}:${tag[code]}`);
    }
    console.log(`${sid} ${JSON.stringify(counts)}  [${detail.join(' ')}]`);
  }
}
console.log('elapsed', ((Date.now() - t0) / 1000).toFixed(1) + 's');
