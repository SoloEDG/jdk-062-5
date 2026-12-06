const path = require('path');
const { runOne } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'batch.js'));
const Ws = [0.05, 0.1, 0.18];
const Ths = [50, 90, 130];
const reps = 3;
const tag = { ring_held: 'R', settled: 'S', notch_escape: 'E', rupture: 'X', timeout: 'T' };
const t0 = Date.now();
for (const sid of ['A', 'B', 'C']) {
  const counts = { R: 0, S: 0, E: 0, X: 0, T: 0 };
  for (const W of Ws) {
    const row = [];
    for (const th of Ths) {
      const codes = [];
      for (let r = 0; r < reps; r++) {
        const rec = runOne({ supportId: sid, W, thetaDeg: th, seed: 7000 + Math.round(W * 10000) + th * 19 + r * 113, maxTime: 12, jitterPos: 0.03, jitterVel: 0.12 });
        codes.push(tag[rec.outcome] + (rec.outcome === 'ring_held' ? `@${rec.phiEndDeg.toFixed(0)}` : ''));
        counts[tag[rec.outcome]]++;
      }
      row.push(`θ${th}:${codes.join('')}`);
    }
    console.log(`${sid} W=${W.toFixed(2)} ` + row.join(' '));
  }
  console.log(`== ${sid} ${JSON.stringify(counts)}`);
}
console.log('elapsed', ((Date.now() - t0) / 1000).toFixed(1) + 's');
