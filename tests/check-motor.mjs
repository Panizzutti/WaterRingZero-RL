import { start } from '../src/continuous.js'
import { press, step, HZ } from '../src/physics/physics.js'
import { motorStroke } from '../src/control/delayed.js'
import { stroke } from '../src/viewer/scene/arms.js'
import assert from 'node:assert/strict'
const trials = []
for (let code = 1; code <= 8; code++) {
  const { side, power, rate } = motorStroke(code)
  const { e } = start(41)
  const p = e.pumps[side]
  assert(press(e, side, power, rate))
  const down = p.down
  assert(!press(e, side, 1))
  let amount = 0,
    net = 0,
    peak = 0,
    flow = 0,
    travel = 0
  for (let i = 1; i <= 72; i++) {
    step(e)
    const cap = stroke(e, side, null)
    travel = Math.max(travel, cap.depth)
    assert.equal(cap.depth, 8.4 * p.depth)
    amount += Math.max(0, p.flow) / HZ
    net += p.flow / HZ
    peak = Math.max(peak, p.speed)
    flow = Math.max(flow, p.outletSpeed)
    assert(Math.abs(p.outletSpeed * p.area - p.flow) < 1e-8)
    assert(!e.pumps[1 - side].speed)
  }
  assert(Math.abs(net) < 1e-7 && p.reload === 0 && p.depth === 0)
  assert(Math.abs(amount - Math.PI * 100 * 8.4 * power) < 1e-7)
  assert.equal(travel, 8.4 * power)
  assert(press(e, side))
  trials.push({ code, amount, peak, flow, down })
}
for (const i of [0, 1, 2, 3]) {
  assert(Math.abs(trials[i].amount - trials[i + 4].amount) < 1e-7)
  assert(trials[i].down < trials[i + 4].down)
  assert(trials[i].peak > trials[i + 4].peak && trials[i].flow > trials[i + 4].flow)
}
for (const i of [0, 1, 4, 5]) assert(trials[i].peak > trials[i + 2].peak)
console.log('Eight strokes, plunger travel, flow, jet speed, return and refill OK')
