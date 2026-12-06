import type { Frame } from '../../../shared/types';
export function initialFrames():Frame[] {
  return [{id:1,kind:'circle',center:{x:0,y:-.65,z:0},radius:1,turn:0},{id:2,kind:'circle',center:{x:0,y:.65,z:0},radius:1,turn:0}];
}
export function updateFrame(frames:Frame[],id:number,change:Partial<Frame>) {
  return frames.map(frame=>frame.id===id?{...frame,...change}:frame);
}
export function spreadFrames(frames:Frame[],distance:number) {
  return frames.map((f,i)=>({...f,center:{...f.center,y:(i===0?-1:1)*distance/2}}));
}
