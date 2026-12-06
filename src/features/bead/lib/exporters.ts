import type { RunRecord, Sample } from '../model/types';

/** 把一次或多次运行的逐时刻样本展开为长表 CSV（轨迹与受力结果） */
export function samplesToCsv(records: RunRecord[]): string {
  const header = [
    'run_id', 'support', 'seed', 'W', 'theta_deg', 'outcome',
    't', 'x', 'y', 'zc', 'vx', 'vy',
    'Fx', 'Fy', 'Fz', 'Fmag', 'Fmem', 'Fcomp', 'Fwall', 'Fring',
    'a', 'alpha_deg', 'beta_deg', 'Ac', 'Aw', 'delta', 'kappa', 'speed',
    'ring_contact', 'pinned',
  ];
  const rows: string[] = [header.join(',')];
  const num = (v: number) => (Number.isFinite(v) ? v.toFixed(6) : '');
  for (const r of records) {
    for (const s of r.samples as Sample[]) {
      rows.push([
        r.id, r.supportId, r.seed, num(r.W), num(r.thetaDeg), r.outcome,
        num(s.t), num(s.x), num(s.y), num(s.zc), num(s.vx), num(s.vy),
        num(s.Fx), num(s.Fy), num(s.Fz), num(s.Fmag),
        num(s.Fmem), num(s.Fcomp), num(s.Fwall), num(s.Fring),
        num(s.a), num(s.alphaDeg), num(s.betaDeg), num(s.Ac), num(s.Aw), num(s.delta),
        num(s.kappa), num(s.speed), s.ringContact ? 1 : 0, s.pinned ? 1 : 0,
      ].join(','));
    }
  }
  return rows.join('\n');
}

/** 每次运行一行的汇总 CSV（结局判定） */
export function runsSummaryCsv(records: RunRecord[]): string {
  const header = ['run_id', 'support', 'name', 'seed', 'W', 'theta_deg', 'outcome', 'retained', 't_end', 'x_end', 'y_end', 'phi_end_deg', 'path_length', 'max_F', 'max_slope', 'min_z', 'n_samples', 'events'];
  const rows = [header.join(',')];
  for (const r of records) {
    rows.push([
      r.id, r.supportId, `"${r.supportName}"`, r.seed, r.W.toFixed(4), r.thetaDeg.toFixed(2),
      r.outcome, r.retained ? 1 : 0, r.tEnd.toFixed(3), r.xEnd.toFixed(4), r.yEnd.toFixed(4),
      r.phiEndDeg.toFixed(2), r.pathLength.toFixed(4), r.maxF.toFixed(5), r.maxSlope.toFixed(4),
      r.minZ.toFixed(4), r.samples.length, `"${r.events.map((e) => `${e.t.toFixed(2)}:${e.kind}`).join('|')}"`,
    ].join(','));
  }
  return rows.join('\n');
}

export function recordsToJson(records: RunRecord[]): string {
  return JSON.stringify({ exportedAt: new Date().toISOString(), count: records.length, records }, null, 2);
}

export function downloadText(filename: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
