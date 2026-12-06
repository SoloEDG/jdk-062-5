import { useEffect,useRef } from 'react';
import type { Frame,Surface,View } from '../../../shared/types';
import { boundaryPoint } from '../../frames';
import { project } from '../lib/project';
import { paint } from '../lib/paint';

export function SurfaceView({surface,frames,view,selected,change,dragFrame}:{surface:Surface;frames:Frame[];view:View;selected:number;change:(v:Partial<View>)=>void;dragFrame:(id:number,dx:number,dy:number)=>void}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const drag=useRef<{x:number;y:number;frame:number|null}|null>(null);
  useEffect(()=>{const ctx=ref.current?.getContext('2d');if(ctx)paint(ctx,surface,frames,view,selected);},[surface,frames,view,selected]);
  return <canvas ref={ref} width="1000" height="650" aria-label="可旋转的彩色肥皂膜曲面"
    onPointerDown={e=>{
      const r=e.currentTarget.getBoundingClientRect();
      const p={x:(e.clientX-r.left)*1000/r.width,y:(e.clientY-r.top)*650/r.height};
      const hit=frames.find(f=>{const q=project(boundaryPoint(f,0),view,1000,650);return Math.hypot(q.x-p.x,q.y-p.y)<20;});
      drag.current={x:e.clientX,y:e.clientY,frame:hit?.id??null};e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e=>{
      const old=drag.current;if(!old)return;
      const dx=e.clientX-old.x,dy=e.clientY-old.y;
      if(old.frame)dragFrame(old.frame,dx*.009,dy*.009);
      else change({yaw:view.yaw+dx*.008,pitch:Math.max(-1.1,Math.min(1.1,view.pitch+dy*.008))});
      drag.current={...old,x:e.clientX,y:e.clientY};
    }} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null}/>;
}
