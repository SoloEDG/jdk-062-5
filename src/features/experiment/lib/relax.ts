import type { Sculpture } from '../../../shared/types';

export function decay(amplitude: number, tension: Sculpture['tension']) {
  const next = amplitude * Math.exp(-0.11 * tension);
  return Math.abs(next) < 0.002 ? 0 : next;
}
export function impulse(amplitude: number) {
  const kick = amplitude + 0.12;
  return Math.min(0.22, kick);
}
