import type { Work } from '../../../shared/types';
import { downloadWork } from '../lib/snapshot';
export function ArchivePanel({works,save,compare,restore}:{works:Work[];save:()=>void;compare:(w:Work|null)=>void;restore:(w:Work)=>void}) {
  return <section className="panel archive"><header><h2>作品记录</h2><button className="primary" disabled={works.length>=8} onClick={save}>保存当前形态</button></header>
    {!works.length?<p className="hint">保存拉伸或扰动前后的形态，再作并列比较。</p>:<div className="work-list">{works.map(w=><article key={w.id}><strong>{w.title}</strong><small>{w.date} · {w.surface.state==='joined'?'连接膜':'双盘膜'} · 面积 {w.surface.area.toFixed(3)}</small><div className="pair"><button onClick={()=>compare(w)}>对比</button><button onClick={()=>restore(w)}>恢复</button><button aria-label={'下载'+w.title} onClick={()=>downloadWork(w)}>下载</button></div></article>)}</div>}
  </section>;
}
