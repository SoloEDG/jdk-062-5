import { useCallback,useState } from 'react';
import type { Frame,View,Work } from '../shared/types';
import { clamp } from '../shared/vector';
import { initialFrames,updateFrame,spreadFrames } from '../features/frames';
import { createSurface } from '../features/membrane';
import { initialView } from '../features/observer';
import { decay,impulse,useOscillation } from '../features/experiment';
import { readWorks,writeWorks,snapshot } from '../features/archive';

export function useSculpture() {
  const [frames,setFrames]=useState(initialFrames);
  const [surface,setSurface]=useState(()=>createSurface(initialFrames(),true));
  const [view,setView]=useState(initialView);
  const [selected,choose]=useState(2);
  const [amplitude,setAmplitude]=useState(0);
  const [tension,setTension]=useState(1);
  const [running,setRunning]=useState(true);
  const [works,setWorks]=useState(readWorks);
  const [comparison,compare]=useState<Work|null>(null);
  const [notice,setNotice]=useState('拖动空白处旋转观察，金色支点用于移动线框。');
  function geometry(next:Frame[]) {
    setFrames(next);
    const result=createSurface(next,surface.state==='joined',amplitude,surface.tick);
    setSurface(result);
    setNotice(result.state!==surface.state?'连接膜已断开为双盘。拉近并重新蘸膜可以尝试连接。':'线框与膜面已同步更新。');
  }
  const tick=useCallback(()=>{
    if(!amplitude)return;
    const next=decay(amplitude,tension);
    setAmplitude(next);setSurface(s=>createSurface(frames,s.state==='joined',next,s.tick+1));
  },[frames,amplitude,tension]);
  useOscillation(running,tick);
  function save() {
    const next=[snapshot({frames,surface,view,tension,amplitude,notice},works.length+1),...works].slice(0,8);
    try {writeWorks(next);setWorks(next);setNotice('已保存当前几何和形态。');}
    catch {setNotice('保存空间不足，请先下载已存作品。');}
  }
  return {frames,surface,view,selected,choose,amplitude,tension,setTension,running,setRunning,works,comparison,compare,notice,save,
    update:(patch:Partial<Frame>)=>geometry(updateFrame(frames,selected,patch)),
    spread:(d:number)=>geometry(spreadFrames(frames,d)),
    dragFrame:(id:number,dx:number,dy:number)=>{
      const f=frames.find(f=>f.id===id)!;choose(id);
      geometry(updateFrame(frames,id,{center:{...f.center,x:clamp(f.center.x+dx,-1,1),y:clamp(f.center.y+dy,-2,2)}}));
    },
    changeView:(change:Partial<View>)=>setView(v=>({...v,...change})),
    rewet:()=>{const next=createSurface(frames,true);setSurface(next);setAmplitude(0);setNotice(next.state==='joined'?'已生成新的连接膜。':'边界间距过大，当前生成两张独立盘膜。');},
    kick:()=>{const next=impulse(amplitude);setAmplitude(next);setSurface(s=>createSurface(frames,s.state==='joined',next,s.tick+1));},
    restore:(w:Work)=>{setFrames(structuredClone(w.frames));setSurface(structuredClone(w.surface));setView({...w.view});setAmplitude(0);compare(null);setNotice('已恢复保存时的形态。');},
  };
}
