// 聚焦标定：统计每个支架在参数网格上的结局计数
const path = require('path');
const { runOne } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'batch.js'));
const Ws = [0.04, 0.08, 0.14, 0.22];
const Ths = [45, 75, 105, 135];
const reps = 4;
const tag = { ring_held: 'R', settled: 'S', notch_escape: 'E', rupture: 'X', timeout: 'T' };
const t0 = Date.now();
for (const sid of ['A', 'B', 'C']) {
  const counts = { R: 0, S: 0, E: 0, X: 0, T: 0 };
  const grid = [];
  for (const W of Ws) {
    const row = [];
    for (const th of Ths) {
      const codes = [];
      for (let r = 0; r < reps; r++) {
        const rec = runOne({ supportId: sid, W, thetaDeg: th, seed: 3000 + Math.round(W * 10000) + th * 13 + r * 97, maxTime: 16, jitterPos: 0.03, jitterVel: 0.12 });
        const tg = tag[rec.outcome];
        codes.push(tg);
        counts[tg]++;
      }
      row.push(`${th}:${codes.join('')}`);
    }
    grid.push(`W=${W.toFixed(2)} ` + row.join(' '));
  }
  console.log(`===== ${sid} counts ${JSON.stringify(counts)} (${Object.values(counts).reduce((a, b) => a + b, 0)} runs) =====`);
  grid.forEach((g) => console.log(g));
}
console.log('elapsed', ((Date.now() - t0) / 1000).toFixed(1) + 's');
