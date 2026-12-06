import type { View } from '../../../shared/types';
export function ViewControls({view,change}:{view:View;change:(v:Partial<View>)=>void}) {
  return <div className="view-controls"><button onClick={()=>change({yaw:0,pitch:0})}>正视</button><button onClick={()=>change({yaw:Math.PI/2,pitch:0})}>侧视</button><button aria-pressed={view.wire} onClick={()=>change({wire:!view.wire})}>网格</button><label>缩放<input aria-label="观察缩放" type="range" min=".7" max="1.3" step=".05" value={view.zoom} onChange={e=>change({zoom:+e.target.value})}/></label></div>;
}
