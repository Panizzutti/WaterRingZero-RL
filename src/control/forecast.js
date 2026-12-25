import { features } from './effects.js'
import { motorStroke } from './delayed.js'
import { step, press } from '../physics/physics.js'

// Copy the rigid body fields explicitly to keep a stable object shape
// for the solver on the preview path. All geometry is immutable.
function fork(env) {
  return {
    ...env,
    pumps: env.pumps.map((p) => ({ ...p })),
    rings: env.rings.map((r) => ({
      body: r.body,
      x: r.x,
      y: r.y,
      z: r.z,
      vx: r.vx,
      vy: r.vy,
      vz: r.vz,
      nx: r.nx,
      ny: r.ny,
      nz: r.nz,
      wx: r.wx,
      wy: r.wy,
      wz: r.wz,
      peg: r.peg,
      ax: r.ax,
      ay: r.ay,
      az: r.az,
      bx: r.bx,
      by: r.by,
      bz: r.bz,
    })),
  }
}
// Fork only the current decision. No other game or policy runs in parallel.
// The PPO sampler and optimizer both see the same allowed-action mask.
export function forecast(e, mask, delay, probes) {
  // The actual trajectory keeps all 20 contact iterations. Crowded
  // counterfactuals use a bounded contact solve at the same 180 Hz.
  const budget = e.rings.length >= 8 ? 1 : 4
  const before = fork(e)
  for (let i = 0; i < delay && !before.won; i++) step(before, budget)
  if (before.won) return mask
  // Forecast a loss relative to inaction, not just the highest immediate
  // count. A useful launch can take longer than one choice to pay off.
  let allowed = 0,
    wait = 0,
    best = -1,
    fallback = 0
  for (let code = 0; code < 9; code++) {
    if (code && !(mask & (1 << code))) continue
    const probe = fork(before)
    const stroke = motorStroke(code)
    if (stroke && !press(probe, stroke.side, stroke.power, stroke.rate)) continue
    // Evaluate the full stroke up to the next decision, then let the
    // plume coast without a second press to see where rising rings fall.
    for (let i = 0; i < 54 && !probe.won; i++) step(probe, budget)
    const near = routes(probe),
      first = probe.count
    const frames = e.rings.length <= 6 ? 72 : e.rings.length <= 10 ? 36 : 12
    const next = probe.rings.map((r) => [r.x, r.y, r.peg])
    for (let i = 0; i < frames && !probe.won; i++) step(probe, budget)
    const later = routes(probe)
    if (probes)
      probes[code] = {
        count: probe.count,
        first,
        next,
        lands: probe.rings.map((r) => r.peg >= 0),
        aim: 0.35 * near.aim + 0.65 * later.aim,
        blocked: Math.max(near.blocked, later.blocked),
        holding: probe.rest > 0,
      }
    if (!code) wait = Math.min(before.count, probe.count)
    if (!(mask & (1 << code))) continue
    if (probe.count >= wait) allowed |= 1 << code
    if (probe.count > best) {
      best = probe.count
      fallback = 0
    }
    if (probe.count === best) fallback |= 1 << code
  }
  return allowed || fallback || mask
}

// A stack can support another ring while its centre plane still clears
// the tip. Use this estimate for planning only, never for contact or scoring.
export function stacks(e) {
  const { T, LIP } = e.body
  return e.pegs.map((p, id) => {
    const capacity = Math.floor((p.tip - p.base - LIP + T) / (2 * T))
    let count = 0,
      top = p.base + LIP
    for (const r of e.rings)
      if (r.peg === id) {
        count++
        // A slanted ring can cover the tip before the nominal capacity.
        if (Number.isFinite(r.y))
          top = Math.max(top, r.y + T + e.body.R * Math.hypot(r.nx ?? 0, r.nz ?? 0))
      }
    const room = Math.max(0, p.tip - top)
    const free = Math.max(0, Math.min(capacity - count, Math.floor((room + 1.1 * T) / (2 * T))))
    return { count, capacity, free, room }
  })
}

// Evaluate where each stroke carries the free rings, independent of which
// hand made it. Only one approach per vacant slot is useful. A falling
// ring aligned with the spike matters more than a rising ring far above it.
export function opportunity(e) {
  return routes(e).aim
}
export function routes(e) {
  const posts = stacks(e)
  let aim = 0,
    blocked = 0
  for (const [id, p] of e.pegs.entries()) {
    const open = posts[id].free > 0
    let best = 0
    for (const r of e.rings) {
      const dy = r.y - p.tip
      if (r.peg >= 0 || dy < -2) continue
      const descending = r.vy < 0
      const t = descending ? Math.min(0.13, Math.max(0, dy) / (20 - r.vy)) : 0
      const x = r.x - p.x + t * r.vx,
        z = r.z + t * r.vz
      const aligned = Math.exp(-0.5 * ((x / 9) ** 2 + (dy / 23) ** 2 + (z / 6) ** 2))
      if (open) best = Math.max(best, aligned * (descending ? 1 : 0.4) * (0.55 + 0.45 * Math.abs(r.ny)))
      else if (descending && dy < 20) blocked = Math.max(blocked, aligned)
    }
    if (open) aim += best
  }
  return { aim, blocked }
}

// Do not ban a hand. Veto a predicted landing on a blocked tip only
// when another allowed stroke is clearly better and preserves progress.
export function avoidFull(mask, probes) {
  let keep = mask
  for (let i = 1; i < probes.length; i++) {
    const bad = probes[i]
    if (!(mask & (1 << i)) || !bad || bad.holding || bad.blocked < 0.55 || bad.aim >= 0.3) continue
    if (
      probes.some(
        (p, k) =>
          k &&
          p &&
          mask & (1 << k) &&
          p.count >= bad.count &&
          (p.holding || p.count > bad.count || (p.aim >= 0.35 && p.blocked < 0.3)),
      )
    )
      keep &= ~(1 << i)
  }
  return keep || mask
}
export function guidance(e, mask, delay, plateau, model) {
  const probes = []
  const safe = forecast(e, mask, delay, probes)
  const wait = probes[0]
  const bias = Array(9).fill(0)
  if (!wait) return { mask: safe, bias, spread: 4 }
  const close = e.count >= e.rings.length - 2
  const explore = plateau * (close ? 0.4 : 1)
  let allowed = safe
  const samples = [],
    posts = stacks(e)
  const ids = e.rings.flatMap((r, i) => (r.peg < 0 ? [i] : []))
  const value = probes.map((probe, code) => {
    if (!model || !probe) return 0
    const action = motorStroke(code)
    samples[code] = ids.map((i) => [i, features(e, i, action, probe, posts)])
    return samples[code].reduce((s, [, x]) => s + model.predict(x), 0)
  })

  for (let code = 0; code < 9; code++) {
    if (!probes[code] || !(mask & (1 << code))) continue
    const { count, aim } = probes[code]
    const gain = count - wait.count
    // A one-ring temporary setback can unlock a stalled stack. Never
    // override motor/streak constraints or risk a full stack to explore.
    if (!close && plateau >= 0.8 && count === Math.min(e.count, wait.count) - 1) allowed |= 1 << code
    // Compare each loose ring with itself under the no-press forecast.
    // Reward useful lifts off the floor, without chasing an already seated stack.
    let lift = 0,
      moved = 0
    e.rings.forEach((r, i) => {
      if (r.peg >= 0) return
      const [x, y] = probes[code].next[i],
        [u, v] = wait.next[i]
      moved = Math.max(moved, Math.hypot(x - u, y - v))
      if (r.y < 35) lift = Math.max(lift, Math.min(1, (y - v) / 55))
    })
    const inert = code && moved < 4 && ids.length
    const learned = (model?.weight ?? 0) * Math.tanh(2 * (value[code] - value[0]))
    const early = probes[code].first - wait.first
    bias[code] = Math.max(
      -6,
      Math.min(
        7,
        5.5 * gain +
          0.9 * early +
          3.4 * (aim - wait.aim) -
          2 * (probes[code].blocked - wait.blocked) +
          1.8 * lift -
          (inert ? 2.5 : 0) +
          learned,
      ),
    )
  }
  const prior = allowed
  allowed = avoidFull(allowed, probes)
  // Splitting each side into four variants must not quadruple its
  // prior probability relative to waiting. Normalize over safe variants.
  for (const first of [1, 2]) {
    const ids = [first, first + 2, first + 4, first + 6].filter((i) => allowed & (1 << i))
    for (const i of ids) bias[i] -= Math.log(ids.length)
  }
  return {
    samples,
    mask: allowed,
    avoided: prior !== allowed,
    bias,
    spread: (close ? 3.2 : 3) - 1.4 * explore,
  }
}
