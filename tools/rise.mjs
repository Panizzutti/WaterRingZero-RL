import { game } from '../src/physics/games.js'
import { step, press, fork, HZ } from '../src/physics/physics.js'
import assert from 'node:assert/strict'
// 30 fps reference clip, left plume at 2.933–3.067. Approximate center heights
// 10% and 90% of the wet column. Compare trajectories, not thumb onset.
const runs = Number(process.env.TRIALS || 10)
const launches = [[], []]
for (let i = 0; i < runs; i++) {
  const { e: start } = game('smoke', i)
  for (let n = 0; n < 2 * HZ; n++) step(start)
  for (const side of [0, 1]) {
    const e = fork(start),
      height = e.layout.height
    const bottom = e.rings.map(() => null),
      crossings = []
    assert(press(e, side, 1))
    for (let n = 1; n <= 1.6 * HZ; n++) {
      step(e)
      for (const [j, r] of e.rings.entries()) {
        if (r.y <= 0.1 * height) bottom[j] = n
        else if (r.y >= 0.9 * height && bottom[j] != null) {
          crossings.push((n - bottom[j]) / HZ)
          bottom[j] = null
        }
      }
    }
    if (crossings.length) launches[side].push(Math.min(...crossings))
  }
}
for (const [side, t] of launches.entries()) {
  t.sort((a, b) => a - b)
  const ms = (x) => (x == null ? null : Math.round(1000 * x))
  console.log({
    side: ['left', 'right'][side],
    runs,
    crossed: t.length,
    fastestMs: ms(t[0]),
    medianMs: ms((t[Math.floor((t.length - 1) / 2)] + t[Math.floor(t.length / 2)]) / 2 || null),
  })
}
