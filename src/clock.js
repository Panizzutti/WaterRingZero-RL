import { advanceAir } from './physics/surface.js'
import { press, step, HZ } from './physics/physics.js'
import { writeFileSync, renameSync, linkSync, rmSync } from 'node:fs'
const sleep = new Int32Array(new SharedArrayBuffer(4))
let origin,
  meta,
  dest,
  seq = 0
const stride = HZ / 60
export function configure(request) {
  meta = { episode: request.episode, steps: request.episode - 1 }
  dest = request.frame
}
function frame(e) {
  if (!dest) return
  const path = dest + '.tmp'
  // A bounded frame history lets the viewer recover coalesced file events.
  const slot = dest + '.' + (++seq % 64)
  writeFileSync(path, JSON.stringify({ ...meta, seq, at: Date.now(), env: e }))
  rmSync(slot, { force: true })
  linkSync(path, slot)
  renameSync(path, dest)
}
export function begin(e, seed, variable, limit) {
  Object.assign(meta, {
    seed,
    limitSeconds: limit / HZ,
    grip: [0, 0, 0],
    variable,
    presses: 0,
    reward: 0,
    action: 'Wait',
    side: null,
    pressTick: -999,
    power: 0,
  })
  origin = performance.now() - (e.tick * 1000) / HZ
  frame(e)
}
export function advance(e, action, ticks, onStep) {
  if (action) {
    if (!press(e, action.side, action.power, action.rate)) throw Error('Stroke during refill')
    if (e.releasing) meta.resetPresses++
    else meta.presses++
    meta.side = action.side
    meta.pressTick = e.tick
    meta.power = action.power
    meta.rate = action.rate ?? 1
    meta.action =
      (action.side ? 'Right' : 'Left') +
      ' ' +
      Math.round(action.power * 100) +
      (meta.rate === 1 ? '% fast' : '% slow')
  }
  for (let j = 0; j < ticks && !e.won; j++) {
    step(e)
    advanceAir(e)
    if (meta.continuous && !e.releasing) meta.best = Math.max(meta.best, e.count)
    meta.grip = e.mount?.pos ?? [0, 0, 0]
    onStep?.()
    if (dest && (e.tick % stride === 0 || e.won)) {
      const ms = origin + (e.tick * 1000) / HZ - performance.now()
      if (ms > 0) Atomics.wait(sleep, 0, 0, ms)
      // Let the next idle interval absorb forecast cost within the viewer buffer.
      if (ms < -550) origin -= ms
      // Decision boundaries get their reward in decision(), once per tick.
      if (!e.won && (meta.continuous || e.tick % 72 !== 0)) frame(e)
    }
  }
}
export function decision(e, reward, action, drop) {
  meta.reward += reward
  if (!action) meta.action = drop ? 'Frame lost' : 'Wait'
  if (!meta.continuous || e.won) frame(e)
}
export function attach(e, session) {
  const first = !session.clock
  // Resume the previous display-only spring on the first upgraded tick.
  if (e.mount === undefined && session.clock?.velocity) {
    e.mount = { pos: session.clock.meta.grip, vel: session.clock.velocity, acc: [0, 0, 0] }
  }
  Object.assign(
    meta,
    {
      continuous: true,
      seed: session.seed,
      variable: true,
      phase: 'play',
      recent: [],
      best: e.count,
      grip: [0, 0, 0],
      presses: 0,
      resetPresses: 0,
      reward: 0,
      action: 'Wait',
      side: null,
      pressTick: -999,
      power: 0,
      cycle: session.initialCycle ?? 1,
      startedAt: e.tick,
    },
    session.clock?.meta,
  )
  origin = performance.now() - (e.tick * 1000) / HZ
  meta.variable = true
  if (first) frame(e)
  return meta
}
export function saveClock() {
  const { episode, steps, ...info } = meta
  return { meta: info }
}
