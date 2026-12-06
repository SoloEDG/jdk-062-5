const path = require('path');
const m = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'mesh.js'));
const { SUPPORTS } = require(path.join(__dirname, '..', '.check', 'features', 'bead', 'model', 'supports.js'));

const topo = m.createTopo(56, 2, 10, SUPPORTS.C);
const mesh = new m.MovingMesh(topo);
mesh.update(0, 0, 0.075, Math.PI / 2, 0.075, 6);
const res = m.solveUnitResponse(mesh, 1, 1e-8);
let umin = 1e9, umax = -1e9;
for (let i = 0; i < topo.nodeCount; i++) { umin = Math.min(umin, res.u[i]); umax = Math.max(umax, res.u[i]); }
console.log('cgIters', res.cgIters, 'Ru', res.Ru, 'u range', umin.toFixed(4), umax.toFixed(4));
console.log('contactG first 8:', Array.from(res.contactG.slice(0, 8)).map((v) => v.toFixed(3)).join(' '));
console.log('contactLen sum', Array.from(res.contactLen).reduce((a, b) => a + b, 0).toFixed(4));
// 手算 u^T K u：用返回的 nodeSlope 无法拿到 K；改为检查接触环相邻三角形梯度符号
console.log('maxContactSlope(u)', res.maxContactSlope.toFixed(3));
// 检查一个接触层三角形的梯度
const tri = topo.tris[topo.annularTriStart];
console.log('first annular tri', tri, 'ids coords:');
for (const id of [tri.a, tri.b, tri.c]) console.log('  id', id, 'xy', mesh.xy[id*2].toFixed(3), mesh.xy[id*2+1].toFixed(3), 'u', res.u[id].toFixed(4));
const g = m.triangleGradient(mesh, tri, res.u);
console.log('tri gradient (current code)', g.gx.toFixed(4), g.gy.toFixed(4), 'area', g.area.toFixed(5));
