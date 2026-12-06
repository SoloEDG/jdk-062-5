// 快速标定网格（较小）
const path = require('path');
const { runOne } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'batch.js'));
const Ws = [0.04, 0.08, 0.14, 0.22];
const Ths = [50, 90, 130];
const reps = 2;
const tag = { ring_held: 'R', settled: 'S', notch_escape: 'E', rupture: 'X', timeout: 'T' };
const t0 = Date.now();
for (const sid of ['A', 'B', 'C']) {
  console.log(`===== ${sid} =====`);
  for (const W of Ws) {
    const line = [];
    for (const th of Ths) {
      const codes = [];
      for (let r = 0; r < reps; r++) {
        const rec = runOne({ supportId: sid, W, thetaDeg: th, seed: 700 + Math.round(W * 1000) + th + r * 31, maxTime: 18, jitterPos: 0.03, jitterVel: 0.1 });
        codes.push(tag[rec.outcome] + `@r${rec.xEnd.toFixed(1)},${rec.yEnd.toFixed(1)}`);
      }
      line.push(`θ${th}[${codes.join(' ')}]`);
    }
    console.log(`W=${W.toFixed(2)} ${line.join('  ')}`);
  }
}
console.log('elapsed', Date.now() - t0);
