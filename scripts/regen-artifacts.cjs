// 从 results/bead-runs.json 重新生成 REPORT.md / CSV / SVG（无需重跑仿真）
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { generateArtifacts } = require(path.join(root, '.check', 'features', 'bead', 'cli.js'));
const data = JSON.parse(fs.readFileSync(path.join(root, 'results', 'bead-runs.json'), 'utf8'));
console.log(`regenerating artifacts for ${data.records.length} records`);
generateArtifacts(data.records);
