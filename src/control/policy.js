import { W, H, HZ } from '../physics/physics.js'
export const INTERVAL = HZ / 5

// This projection extracts a front view, with x and y measured as
// fractions of the tank from the bottom left. No simulator state or ring IDs.
export function observe(env, rng = null) {
  const noise = () => (rng ? (rng() - 0.5) * 0.012 : 0)
  return {
    posts: env.posts.map((x) => x / W),
    tip: env.tip / H,
    base: env.base / H,
    tilt: env.tilt,
    pitch: env.pitch,
    nozzles: [env.jets / W, 1 - env.rightJets / W],
    rings: env.rings.map((r) => ({ x: r.x / W + noise(), y: r.y / H + noise() })),
  }
}
