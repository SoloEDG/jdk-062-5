import type { Sample } from '../model/types';

/** 沿膜受力时间序列 SVG 图：合力 |F| 与 Fx/Fy 分量。
 *  实时模式下 samples 数组会被引擎原地追加，因此不做 useMemo 缓存，
 *  由父组件约 8Hz 的状态刷新驱动重算。 */
export function ForceChart({ samples, height = 190 }: { samples: Sample[]; height?: number }) {
  const W = 760;
  const H = height;
  const padL = 52;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  let tMax = 1;
  let fMax = 1;
  let magPath = '';
  let fxPath = '';
  let fyPath = '';
  if (samples.length) {
    tMax = Math.max(...samples.map((s) => s.t), 0.1);
    fMax = Math.max(
      ...samples.map((s) => Math.max(s.Fmag, Math.abs(s.Fx), Math.abs(s.Fy))),
      1e-5,
    ) * 1.12;
    const X = (t: number) => padL + (t / tMax) * plotW;
    const Y = (f: number) => padT + plotH - (Math.min(f, fMax) / fMax) * plotH;
    const line = (key: 'Fmag' | 'Fx' | 'Fy') =>
      samples.map((s, i) => `${i === 0 ? 'M' : 'L'}${X(s.t).toFixed(1)},${Y(Math.abs(s[key])).toFixed(1)}`).join(' ');
    magPath = line('Fmag');
    fxPath = line('Fx');
    fyPath = line('Fy');
  }
  const gridVals = [0, 0.25, 0.5, 0.75, 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="沿膜受力随时间变化曲线" style={{ display: 'block' }}>
      <rect x={0} y={0} width={W} height={H} rx={10} fill="#132241" stroke="#2a3c5b" />
      {gridVals.map((g) => {
        const y = padT + plotH - g * plotH;
        return (
          <g key={g}>
            <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#1e3055" strokeWidth={1} />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={11} fill="#8fa6c8" fontFamily="monospace">
              {(fMax * g).toFixed(3)}
            </text>
          </g>
        );
      })}
      <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="#3a527d" />
      <text x={padL} y={H - 8} fontSize={11} fill="#8fa6c8" fontFamily="monospace">0s</text>
      <text x={W - padR} y={H - 8} textAnchor="end" fontSize={11} fill="#8fa6c8" fontFamily="monospace">{tMax.toFixed(1)}s</text>
      <path d={fxPath} fill="none" stroke="#6ec6ff" strokeWidth={1.3} opacity={0.9} />
      <path d={fyPath} fill="none" stroke="#7be0a8" strokeWidth={1.3} opacity={0.9} />
      <path d={magPath} fill="none" stroke="#ffd166" strokeWidth={2.2} />
      <g fontSize={12} fill="#d4e2fa">
        <line x1={padL + 8} y1={padT + 4} x2={padL + 30} y2={padT + 4} stroke="#ffd166" strokeWidth={3} />
        <text x={padL + 36} y={padT + 8}>|F| 合力</text>
        <line x1={padL + 120} y1={padT + 4} x2={padL + 142} y2={padT + 4} stroke="#6ec6ff" strokeWidth={2} />
        <text x={padL + 148} y={padT + 8}>|Fx|</text>
        <line x1={padL + 200} y1={padT + 4} x2={padL + 222} y2={padT + 4} stroke="#7be0a8" strokeWidth={2} />
        <text x={padL + 228} y={padT + 8}>|Fy|</text>
      </g>
    </svg>
  );
}
