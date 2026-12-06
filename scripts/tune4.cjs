// 快速结局分布检查（小矩阵）
const path = require('path');
const { runOne } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'batch.js'));
const Ws = [0.06, 0.12, 0.2];
const Ths = [60, 100, 140];
const reps = 4;
const tag = { ring_held: 'R', settled: 'S', notch_escape: 'E', rupture: 'X', timeout: 'T' };
const t0 = Date.now();
for (const sid of ['A', 'B', 'C']) {
  const counts = { R: 0, S: 0, E: 0, X: 0, T: 0 };
  for (const W of Ws) {
    const row = [];
    for (const th of Ths) {
      const codes = [];
      for (let r = 0; r < reps; r++) {
        const rec = runOne({ supportId: sid, W, thetaDeg: th, seed: 5000 + Math.round(W * 10000) + th * 17 + r * 101, maxTime: 14, jitterPos: 0.03, jitterVel: 0.12 });
        codes.push(tag[rec.outcome]);
        counts[tag[rec.outcome]]++;
      }
      row.push(`θ${th}:${codes.join('')}`);
    }
    console.log(`${sid} W=${W.toFixed(2)} ` + row.join(' '));
  }
  console.log(`== ${sid} counts ${JSON.stringify(counts)}`);
}
console.log('elapsed', ((Date.now() - t0) / 1000).toFixed(1) + 's');
