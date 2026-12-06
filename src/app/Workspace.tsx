import { useState } from 'react';
import { SculptureStudio } from './SculptureStudio';
import { BeadLab } from '../features/bead/ui/BeadLab';

type Mode = 'bead' | 'sculpt';

export function Workspace() {
  const [mode, setMode] = useState<Mode>('bead');
  return (
    <>
      <div className="mode-bar">
        <span className="mode-brand">MEMBRANE STUDIO · 膜间</span>
        <div className="mode-switch" role="tablist" aria-label="作品模式">
          <button role="tab" aria-selected={mode === 'bead'} className={mode === 'bead' ? 'active' : ''} onClick={() => setMode('bead')}>
            微珠实验 · 缺口支架
          </button>
          <button role="tab" aria-selected={mode === 'sculpt'} className={mode === 'sculpt' ? 'active' : ''} onClick={() => setMode('sculpt')}>
            肥皂膜曲面雕塑台
          </button>
        </div>
      </div>
      {mode === 'bead' ? <BeadLab /> : <SculptureStudio />}
    </>
  );
}
