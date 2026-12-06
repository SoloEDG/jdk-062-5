import type { Surface, Vec3 } from '../../../shared/types';
import { cross, length, sub } from '../../../shared/vector';

export function meshArea(vertices: Vec3[], triangles: Surface['triangles']) {
  return triangles.reduce((sum, [a, b, c]) => {
    const edge1 = sub(vertices[b], vertices[a]);
    const edge2 = sub(vertices[c], vertices[a]);
    return sum + length(cross(edge1, edge2)) / 2;
  }, 0);
}
