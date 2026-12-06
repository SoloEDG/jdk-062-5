import type { Frame } from '../../../shared/types';
export function FramePanel({frames,selected,choose,update,spread}:{frames:Frame[];selected:number;choose:(id:number)=>void;update:(patch:Partial<Frame>)=>void;spread:(d:number)=>void}) {
  const f=frames.find(f=>f.id===selected)!;
  const separation=Math.abs(frames[1].center.y-frames[0].center.y);
  return <section className="panel"><h2>线框搭建</h2>
    <div className="tabs">{frames.map(f=><button key={f.id} aria-pressed={f.id===selected} onClick={()=>choose(f.id)}>线框 {f.id}</button>)}</div>
    <label>边界形状<select value={f.kind} onChange={e=>update({kind:e.target.value as Frame['kind']})}><option value="circle">圆环</option><option value="square">四边折线框</option><option value="triangle">三角折线框</option></select></label>
    <label>框间距 <output>{separation.toFixed(2)}</output><input aria-label="框间距" type="range" min=".3" max="3" step=".02" value={separation} onChange={e=>spread(+e.target.value)}/></label>
    <label>半径 <output>{f.radius.toFixed(2)}</output><input aria-label="半径" type="range" min=".55" max="1.4" step=".02" value={f.radius} onChange={e=>update({radius:+e.target.value})}/></label>
    <label>横向偏移 <output>{f.center.x.toFixed(2)}</output><input aria-label="横向偏移" type="range" min="-.75" max=".75" step=".03" value={f.center.x} onChange={e=>update({center:{...f.center,x:+e.target.value}})}/></label>
    <label>折线转角 <output>{f.turn}°</output><input aria-label="折线转角" type="range" min="0" max="90" value={f.turn} onChange={e=>update({turn:+e.target.value})}/></label>
    <small>拖动观察区的金色支点可调整线框位置。</small>
  </section>;
}
