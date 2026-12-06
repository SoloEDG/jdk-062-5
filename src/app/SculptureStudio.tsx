import { FramePanel } from '../features/frames';
import { FilmPanel } from '../features/membrane';
import { SurfaceView,ViewControls } from '../features/observer';
import { ExperimentPanel } from '../features/experiment';
import { ArchivePanel } from '../features/archive';
import { useSculpture } from './useSculpture';

export function SculptureStudio() {
  const s=useSculpture();
  return <main><header className="masthead"><div><span className="wordmark">MEMBRANE STUDIO</span><h1>膜间 <small>肥皂膜曲面雕塑台</small></h1></div><p>在边界之间，观察形态。</p></header>
    <div className="studio"><aside><FramePanel {...s}/><FilmPanel surface={s.surface} rewet={s.rewet}/></aside>
      <div className="canvas-column"><section className="viewport">
        <header><h2>曲面观察</h2><span>{s.comparison?'当前形态 / 保存形态':'拖动旋转 · 支点拖动'}</span></header>
        <div className={s.comparison?'compare-views':''}><SurfaceView {...s} change={s.changeView}/>
          {s.comparison&&<SurfaceView surface={s.comparison.surface} frames={s.comparison.frames} view={s.view} selected={s.selected} change={s.changeView} dragFrame={()=>{}}/>}
        </div><ViewControls view={s.view} change={s.changeView}/>
        {s.comparison&&<div className="comparison-note">{s.comparison.title} · 面积差 {(s.surface.area-s.comparison.surface.area).toFixed(3)}<button onClick={()=>s.compare(null)}>结束对比</button></div>}
      </section><p role="status">{s.notice}</p><ExperimentPanel {...s} kick={s.kick} toggle={()=>s.setRunning(!s.running)}/><ArchivePanel {...s}/></div>
    </div><footer>离散曲面实验 · 相对长度与面积 · 彩色用于观察几何，不作为膜厚测量</footer>
  </main>;
}
