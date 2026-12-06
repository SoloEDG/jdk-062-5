// 引擎冒烟测试：编译后运行，检查自检、单次释放耗时与结局分布
const path = require('path');
const { runOne, selfCheck, runRepeatSeries } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'batch.js'));

const t0 = Date.now();
const check = selfCheck();
console.log('selfCheck =', JSON.stringify(check));

for (const sid of ['A', 'B', 'C']) {
  const t = Date.now();
  const rec = runOne({ supportId: sid, W: 0.07, thetaDeg: 90, seed: 11, maxTime: 22 });
  console.log(`[${sid}] ${rec.outcome} retained=${rec.retained} tEnd=${rec.tEnd.toFixed(2)} end=(${rec.xEnd.toFixed(3)},${rec.yEnd.toFixed(3)}) phi=${rec.phiEndDeg.toFixed(1)} path=${rec.pathLength.toFixed(2)} n=${rec.samples.length} maxF=${rec.maxF.toFixed(4)} maxSlope=${rec.maxSlope.toFixed(2)} minZ=${rec.minZ.toFixed(3)} ms=${Date.now() - t}`);
  console.log('   events:', rec.events.map((e) => `${e.t.toFixed(1)}${e.kind}`).join(' '));
}

const t1 = Date.now();
const reps = runRepeatSeries({ supportIds: ['A', 'B'], W: 0.07, thetaMin: 35, thetaMax: 150, repeats: 6, seedBase: 100 });
const by = {};
for (const r of reps) by[r.supportId + ':' + r.outcome] = (by[r.supportId + ':' + r.outcome] || 0) + 1;
console.log('repeat series 12 runs ms=', Date.now() - t1, JSON.stringify(by));
console.log('total smoke ms=', Date.now() - t0);
