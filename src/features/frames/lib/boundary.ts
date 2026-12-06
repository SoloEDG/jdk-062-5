import type { Frame, Vec3 } from '../../../shared/types';
import { lerp } from '../../../shared/vector';
export const SLICES=56;
export function boundaryPoint(frame:Frame,index:number):Vec3 {
  const phase=(index/SLICES+frame.turn/360)%1;
  let x:number,z:number;
  if(frame.kind==='circle') {
    x=Math.cos(phase*Math.PI*2);z=Math.sin(phase*Math.PI*2);
  } else {
    const sides=frame.kind==='square'?4:3;
    const pos=phase*sides,a=Math.floor(pos),t=pos-a;
    const p=lerp({x:Math.cos(a*Math.PI*2/sides),y:0,z:Math.sin(a*Math.PI*2/sides)},
      {x:Math.cos((a+1)*Math.PI*2/sides),y:0,z:Math.sin((a+1)*Math.PI*2/sides)},t);
    x=p.x;z=p.z;
  }
  return {x:frame.center.x+x*frame.radius,y:frame.center.y,z:frame.center.z+z*frame.radius};
}
export function boundaries(frames:Frame[]) {
  return frames.map(f=>Array.from({length:SLICES},(_,i)=>boundaryPoint(f,i)));
}
