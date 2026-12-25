import { W, H } from './physics.js'

// Five slots preserve the feature layout. Two store clearance and capacity.
export const MAX_PEGS = 5

// The glass mask and contact planes share a convex polygon in solver units.
export function chamber(points, name = 'Custom', seed = 0) {
  const walls = []
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      [u, v] = points[(i + 1) % points.length]
    const len = Math.hypot(u - x, v - y)
    if (!len || !(x >= 0 && x <= W && y >= 0 && y <= H)) throw Error('Invalid glass vertex')
    const nx = (y - v) / len,
      ny = (u - x) / len,
      offset = nx * x + ny * y
    if (points.some(([a, b]) => nx * a + ny * b - offset < -1e-6))
      throw Error('Use convex counterclockwise glass')
    if ((offset === 0 && (nx === 1 || ny === 1)) || (nx === -1 && x === W) || (ny === -1 && y === H))
      continue
    walls.push({ nx, ny, offset })
  }
  return { seed, name, points, walls, height: Math.max(...points.map((p) => p[1])) }
}

export function bounds(layout, y) {
  let l = 0,
    r = W
  for (const w of layout?.walls ?? []) {
    if (Math.abs(w.nx) < 1e-8) continue
    const x = (w.offset - y * w.ny) / w.nx
    if (w.nx > 0) l = Math.max(l, x)
    else r = Math.min(r, x)
  }
  return [l, r]
}
