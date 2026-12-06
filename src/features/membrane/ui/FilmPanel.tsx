import type { Surface } from '../../../shared/types';
import { filmStatus,surfaceMetrics } from '../model/status';
export function FilmPanel({surface,rewet}:{surface:Surface;rewet:()=>void}) {
  const metric=surfaceMetrics(surface);
  return <section className="panel"><h2>薄膜生成</h2>
    <div className="film-state"><span className={surface.state==='joined'?'dot':''}/><strong>{filmStatus(surface)}</strong></div>
    <dl className="metrics"><div><dt>离散面积</dt><dd>{metric.area}</dd></div><div><dt>颈部半径</dt><dd>{metric.neck}</dd></div><div><dt>面片</dt><dd>{metric.facets}</dd></div></dl>
    <button className="primary" onClick={rewet}>重新蘸膜</button>
    <small>拉伸超过稳定区间时连接会断开。拉回后重新蘸膜可恢复连接。</small>
  </section>;
}
