import { useEffect } from 'react';
import type { Sculpture } from '../../../shared/types';

export function useOscillation(running: boolean, tick: () => void) {
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(tick, 75);
    return () => window.clearInterval(timer);
  }, [running, tick]);
}
export type ExperimentParameters = Pick<Sculpture, 'amplitude' | 'tension'>;
