import type { Frame,Surface,View } from '../../../shared/types';
import { boundaries } from '../../frames';
import { project } from './project';
export function paint(ctx:CanvasRenderingContext2D,surface:Surface,frames:Frame[],view:View,selected:number) {
  const w=ctx.canvas.width,h=ctx.canvas.height;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#111d34';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#526e8c20';ctx.lineWidth=1;
  for(let x=0;x<w;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
  for(let y=0;y<h;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
  const points=surface.vertices.map(p=>project(p,view,w,h));
  const triangles=surface.triangles.map((ids,i)=>({ids,i,z:ids.reduce((s,id)=>s+points[id].z,0)/3})).sort((a,b)=>a.z-b.z);
  for(const {ids,i} of triangles) {
    const a=points[ids[0]],b=points[ids[1]],c=points[ids[2]];
    const hue=(180+(i%112)*.9+surface.tick*.8+view.yaw*30)%360;
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(c.x,c.y);ctx.closePath();
    ctx.fillStyle=`hsla(${hue},75%,70%,.45)`;ctx.fill();
    if(view.wire){ctx.strokeStyle='#c3eeff25';ctx.lineWidth=.5;ctx.stroke();}
  }
  boundaries(frames).forEach((loop,index)=>{
    ctx.beginPath();loop.forEach((p,i)=>{const q=project(p,view,w,h);if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);});ctx.closePath();
    ctx.strokeStyle=frames[index].id===selected?'#ffd3a0':'#83a8c2';ctx.lineWidth=frames[index].id===selected?3:2;ctx.stroke();
    const q=project(loop[0],view,w,h);ctx.beginPath();ctx.arc(q.x,q.y,7,0,Math.PI*2);ctx.fillStyle='#ffd3a0';ctx.fill();
  });
  ctx.fillStyle='#9bb0c8';ctx.font='12px monospace';ctx.fillText('x →',w-55,h-17);ctx.fillText('y ↓',20,h-17);
}
