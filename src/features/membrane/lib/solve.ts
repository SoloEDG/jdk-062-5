import type { Frame,Surface,Vec3 } from '../../../shared/types';
import { SLICES,boundaries } from '../../frames';
import { clamp,lerp,length,sub } from '../../../shared/vector';
import { meshArea } from './area';

export const RINGS=20;
function neckRadius(distance:number,radius:number) {
  let previous=radius/2.4;
  for(let i=1;i<=100;i++) {
    const a=radius/2.4+(radius-radius/2.4)*i/100;
    const f=a*Math.cosh(distance/(2*a));
    if(f<=radius) {previous=a;break;}
  }
  let lo=previous,hi=radius;
  for(let k=0;k<50;k++) {
    const mid=(lo+hi)/2;
    if(mid*Math.cosh(distance/(2*mid))>radius)hi=mid;else lo=mid;
  }
  return (lo+hi)/2;
}
export function createSurface(frames:Frame[],allowJoined:boolean,amplitude=0,tick=0):Surface {
  const loops=boundaries(frames);
  const separation=length(sub(frames[0].center,frames[1].center));
  const r=Math.min(...frames.map(f=>f.radius));
  const limit=r*1.325*(frames.every(f=>f.kind==='circle')?1:.83);
  const joined=allowJoined&&separation<limit;
  const vertices:Vec3[]=[],triangles:Surface['triangles']=[];
  const neck=joined?neckRadius(Math.min(separation,r*1.32),r):0;
  if(joined) {
    for(let j=0;j<=RINGS;j++)for(let i=0;i<SLICES;i++) {
      const t=j/RINGS;
      const center=lerp(frames[0].center,frames[1].center,t);
      const p=lerp(loops[0][i],loops[1][i],t);
      const narrowing=clamp(neck*Math.cosh((t-.5)*separation/neck)/r,.15,1);
      const wave=amplitude*Math.sin(Math.PI*t)*Math.cos(i/SLICES*Math.PI*4)*Math.cos(tick*.45);
      vertices.push({x:center.x+(p.x-center.x)*(narrowing+wave),y:p.y+wave*.15,z:center.z+(p.z-center.z)*(narrowing-wave*.3)});
      if(j<RINGS) {
        const a=j*SLICES+i,b=j*SLICES+(i+1)%SLICES,c=a+SLICES,d=b+SLICES;
        triangles.push([a,c,b],[b,c,d]);
      }
    }
  } else {
    for(const [index,loop] of loops.entries()) {
      const offset=vertices.length;
      vertices.push(frames[index].center,...loop);
      for(let i=0;i<SLICES;i++)triangles.push([offset,offset+i+1,offset+(i+1)%SLICES+1]);
    }
  }
  return {vertices,triangles,neck,area:meshArea(vertices,triangles),state:joined?'joined':'separate',tick};
}
