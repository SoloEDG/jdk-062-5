import type { Vec3,View } from '../../../shared/types';
export function transform(p:Vec3,view:View):Vec3 {
  const c=Math.cos(view.yaw),s=Math.sin(view.yaw);
  const x=p.x*c+p.z*s,z=p.z*c-p.x*s;
  return {x,y:p.y*Math.cos(view.pitch)-z*Math.sin(view.pitch),z:p.y*Math.sin(view.pitch)+z*Math.cos(view.pitch)};
}
export function project(p:Vec3,view:View,width:number,height:number) {
  const q=transform(p,view),scale=Math.min(width/6,height/4.8)*view.zoom*5/(5-q.z);
  return {x:width/2+q.x*scale,y:height/2+q.y*scale,z:q.z};
}
