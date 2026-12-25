import assert from 'node:assert/strict'
import { objective } from '../src/control/objective.js'
const score = (n, frames, active, press, won) => {
  const env = { rings: Array.from({ length: n }, () => ({ peg: -1 })) }
  const meter = objective(env)
  let raw = 0,
    discounted = 0,
    k = 0
  for (let t = 0; t < frames; t++) {
    env.rings.forEach((r, i) => (r.peg = active(t, i) ? 0 : -1))
    meter.observe()
    if ((t + 1) % 72 === 0 || t + 1 === frames) {
      env.won = won && t + 1 === frames
      const r = meter.finish(press(k))
      raw += r
      discounted += r * 0.995 ** k++
    }
  }
  return { raw, discounted, ...meter.stats() }
}
for (let n = 3; n <= 15; n++) {
  const end = 6 * n * 180
  const holding = (_, i) => i < n - 1,
    all = () => true,
    none = () => false
  const win = (t, p) => score(n, t, (tick, i) => holding(tick, i) || tick >= t - 90, p, true)
  const held = score(n, end, holding, none, false)
  const fast = win(1800, none),
    slow = win(2700, none),
    wasteful = win(1800, all)
  const slipping = score(n, end, (t, i) => holding(t, i) && (i || t % 144 !== 17), none, false)
  const cycle = score(n, end, (t, i) => holding(t, i) && (i || t % 216 < 126), none, false)
  const failed = score(n, end, (t, i) => holding(t, i) || t >= end - 89, none, false)
  assert(slipping.losses >= 20 && cycle.losses >= 15)
  for (const key of ['raw', 'discounted']) {
    assert(fast[key] > slow[key] && fast[key] > wasteful[key])
    assert(held[key] > slipping[key] && held[key] > cycle[key])
    assert(win(end, all)[key] > failed[key])
    assert(score(n, end, (t, i) => t >= end - 90, all, true)[key] > failed[key])
  }
  assert(Math.abs(fast.raw - wasteful.raw - 0.015 * 25) < 1e-8)
  assert(Math.abs(score(n, end, none, none, false).raw + 0.135 * n * 6) < 1e-8)
}
console.log(
  '3 to 15 rings: retention, slips, repeated cycles, time, real presses, terminal priority, raw and PPO-discounted returns OK',
)
