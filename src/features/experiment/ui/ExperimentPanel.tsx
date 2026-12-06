import { useState } from 'react';
export function ExperimentPanel({amplitude,tension,setTension,kick,running,toggle}:{amplitude:number;tension:number;setTension:(v:number)=>void;kick:()=>void;running:boolean;toggle:()=>void}) {
  const [times,setTimes]=useState(0);
  return <section className="panel"><h2>扰动实验</h2><label>相对张力<output>{tension.toFixed(1)}</output><input aria-label="相对张力" type="range" min=".4" max="2.5" step=".1" value={tension} onChange={e=>setTension(+e.target.value)}/></label>
    <div className="pair"><button onClick={()=>{kick();setTimes(times+1);}}>轻触薄膜</button><button aria-pressed={running} onClick={toggle}>{running?'暂停松弛':'继续松弛'}</button></div>
    <p className="readout">扰动幅度 <strong>{amplitude.toFixed(3)}</strong> · 已轻触 {times} 次</p>
  </section>;
}
