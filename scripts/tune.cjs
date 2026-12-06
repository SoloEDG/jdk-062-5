// 标定用小网格：打印每个支架 × W × θ 的结局与终态，调参用
const path = require('path');
const { runOne } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'batch.js'));

const Ws = [0.03, 0.06, 0.1, 0.16, 0.24];
const Ths = [40, 70, 90, 120, 150];
const reps = 3;
const t0 = Date.now();
for (const sid of ['A', 'B', 'C']) {
  console.log(`===== 支架 ${sid} =====`);
  for (const W of Ws) {
    const line = [];
    for (const th of Ths) {
      const codes = [];
      const tag = { ring_held: 'R', settled: 'S', notch_escape: 'E', rupture: 'X', timeout: 'T' };
      for (let r = 0; r < reps; r++) {
        const rec = runOne({ supportId: sid, W, thetaDeg: th, seed: 1000 + Math.round(W * 1000) + th + r * 17, maxTime: 20, jitterPos: 0.03, jitterVel: 0.07 });
        codes.push(tag[rec.outcome]);
      }
      line.push(`θ${th}:${codes.join('')}`);
    }
    console.log(`W=${W.toFixed(2)} ` + line.join('  '));
  }
}
console.log('elapsed ms', Date.now() - t0);
