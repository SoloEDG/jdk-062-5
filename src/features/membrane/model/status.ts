import type { Surface } from '../../../shared/types';
export function filmStatus(surface:Surface) {
  return surface.state==='joined'?'连接膜':'双盘膜';
}
export function surfaceMetrics(surface:Surface) {
  return {area:surface.area.toFixed(3),neck:surface.neck?surface.neck.toFixed(3):'—',facets:surface.triangles.length};
}
