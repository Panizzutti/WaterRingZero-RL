import { start, collect, release, resumeOrStart } from '../src/continuous.js'
import { configure, attach } from '../src/clock.js'
import { orient } from '../src/physics/physics.js'
import { loadActor } from '../src/control/delayed.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const net = loadActor(new Float32Array(153 * 256 + 257 * 256 + 257 * 9))
const run = (s, i, n) => {
  configure({ episode: i })
  return collect(s, net, i, n)
}
for (const sizes of [
  [7, 2, 1],
  [3, 4, 3],
  [1, 2, 7],
]) {
  const s = start(31)
  const { e } = s
  let i = 0
  e.pegs.forEach((p, j) => {
    for (let k = 0; k < sizes[j]; k++) {
      const r = e.rings[i++]
      Object.assign(r, {
        x: p.x,
        y: p.base + e.body.LIP + e.body.T + 0.04 + 2 * k * e.body.T,
        z: 0,
        nx: 0,
        ny: 1,
        nz: 0,
      })
      orient(r)
    }
  })
  const end = run(s, 1, 2)
  assert.equal(e.tick, 180)
  assert.equal(e.won, true)
  assert.equal(end.data.length, 1)
  assert.equal(end.data[0][308], 1)
  assert.equal(end.bootstrap, null)
  assert.equal(end.summary.presses, 0)
  // Compare automatic release followed by training with a fresh controller
  // given only the post-release geometry, velocities and clock tick.
  const replica = JSON.parse(JSON.stringify(s))
  configure({ episode: 2 })
  const clock = attach(replica.e, replica)
  release(replica, clock)
  assert.equal(replica.e.count, 0)
  assert.deepEqual(clock.recent, [])
  assert.equal(clock.reward, 0)
  assert.equal(clock.presses, 0)
  assert.deepEqual(replica.memory, {})
  assert.deepEqual(replica.retention, {})
  const fresh = run({ seed: s.seed, e: replica.e, memory: {}, retention: {} }, 2, 2)
  const next = run(s, 2, 2)
  assert.deepEqual(next.controls, fresh.controls)
  assert.equal(s.clock.meta.recent.length, 2)
  assert.deepEqual(next.data, fresh.data)
  assert.deepEqual(next.bootstrap, fresh.bootstrap)
  assert.equal(s.clock.meta.resetPresses, next.summary.reset.strokes)
  assert.equal(
    s.clock.meta.reward,
    next.data.reduce((v, row) => v + row[307], 0),
  )
  const { strokes, ticks } = next.summary.reset
  console.log({ sizes, strokes, ticks, trainRows: next.data.length })
  assert(strokes >= 4 && strokes <= 5 && ticks === 483)
  const taps = next.summary.reset.sequence
  assert.equal(taps[0][0], 207)
  for (let j = 0; j < 3; j++) {
    assert.notEqual(taps[j][1], taps[j + 1][1])
    assert(taps[j + 1][0] - taps[j][0] >= 19 && taps[j + 1][0] - taps[j][0] <= (j === 2 ? 31 : 23))
  }
  assert.equal(next.data.length, 2)
  assert.equal(next.summary.firstTick, 180 + ticks)
  assert.equal(next.summary.segmentSeconds, 0.8)
  assert.equal(next.summary.cycle, 2)
  assert.equal(next.summary.presses, next.data.filter((r) => r[305]).length)
  assert.equal(next.summary.losses, 0)
  assert.equal(next.data[1][308], 0)
  assert.equal(next.bootstrap.length, 304)
}
const s = start(13)
const r = run(s, 3, 3)
const copy = JSON.parse(JSON.stringify(s))
const a = run(s, 4, 3),
  b = run(copy, 4, 3)
assert.equal(a.summary.firstTick, r.summary.tick)
assert.deepEqual(a.data, b.data)
assert.deepEqual(a.bootstrap, b.bootstrap)
assert.deepEqual(r.bootstrap, a.data[0].slice(0, 304))
console.log('Checkpoint, bootstrap and uninterrupted inputs match')

import { opportunity, stacks, guidance } from '../src/control/forecast.js'
const test = start(992)
const { e } = test
const extra = { peg: -1, vy: -50, vx: 0, vz: 0, z: 0, ny: 1 }
const above = (id) => ({ ...extra, x: e.pegs[id].x, y: e.pegs[id].tip + 3 })
const toy = { ...e, rings: [...Array(7).fill({ peg: 0 }), above(0)] }
assert.equal(stacks(toy)[0].free, 0)
assert(opportunity(toy) < 1e-5) // Gaussian tail at the distant right peg
toy.rings[7] = above(2)
assert(opportunity(toy) > 0.9)
assert(guidance(e, 7, 18, 1).spread < guidance(e, 7, 18, 0).spread)
const batch = run(test, 9, 21)
assert.equal(test.clock.meta.recent.length, 20)
assert.equal(test.clock.meta.recent[0][0], 144)
assert.deepEqual(
  test.clock.meta.recent.map((x) => x[4]),
  batch.data.slice(1).map((row) => +row[307].toFixed(5)),
)
assert.equal(batch.controls.length, batch.data.length)
assert(batch.controls.every((c) => c.length === 10))
assert.equal(
  batch.summary.strokes.reduce((n, x) => n + x),
  batch.summary.presses,
)
assert(batch.data.some((row) => row[305] > 4))
assert(batch.data.every((row) => row[304] & (1 << row[305])))
console.log('Full peg, available target, exploration, recent reward checks passed')

// Regression from cycle 6: the lone green ring was held sideways between
// the right stack and the tip. Start with geometry only and let contacts solve.
import { step, updateHold, fork } from '../src/physics/physics.js'
const jam = start(14)
// Keep the full right stack and two bottom centre rings from the original capture.
const positions = JSON.parse(readFileSync(new URL('./stack-contact.json', import.meta.url))).filter(
  (_, i) => ![3, 5, 7, 9].includes(i),
)
const loose = 3
jam.e.rings.forEach((r, i) => {
  ;[r.x, r.y, r.z, r.nx, r.ny, r.nz, r.vx, r.vy, r.vz, r.wx, r.wy, r.wz] = positions[i]
  orient(r)
})
const saved = fork(jam.e)
for (let i = 0; i < 179; i++) step(saved)
assert.equal(saved.count, 9)
assert.equal(saved.perch.ring, loose)
assert.equal(saved.perch.peg, 2)
assert.equal(saved.rest, 179)
assert.equal(saved.won, false)
const free = fork(saved)
free.rings[loose].y += 5
updateHold(free)
assert.equal(free.rest, 0)
assert.equal(free.perch, null)
const floor = fork(saved)
Object.assign(floor.rings[loose], { x: 38, y: 6, z: 0 })
for (let i = 0; i < 370; i++) step(floor)
assert.equal(floor.won, false)
assert.equal(floor.rest, 0)
const two = fork(saved)
two.rings[0].peg = -1
two.count--
updateHold(two)
assert.equal(two.rest, 0)
const restored = JSON.parse(JSON.stringify(saved))
step(restored)
assert.equal(restored.won, true)
assert.equal(restored.rings[loose].peg, -1)
// Reconstruct contact flags from geometry before taking the first input.
step(jam.e)
const done = run(jam, 1, 2)
assert.equal(done.summary.stackClear, true)
assert.equal(done.summary.threaded, 9)
assert.equal(done.summary.landed, 10)
assert.equal(done.summary.presses, 0)
assert.deepEqual(done.data[0].slice(304, 307), [1, 0, 0])
assert.equal(jam.memory.last, 0)
assert.equal(done.data.at(-1)[308], 1)
assert.equal(done.summary.tick, 180)
assert.equal(done.bootstrap, null)
const resumed = run(jam, 2, 2)
assert(resumed.summary.reset.strokes >= 4 && resumed.summary.reset.strokes <= 5)
assert.equal(resumed.summary.cycle, 2)
assert(!resumed.summary.won)
assert.equal(jam.clock.meta.recent.length, 2)
console.log('Cycle 6 support, separation, loose ring, two loose rings, hold, restore and release OK')

import { avoidFull, routes } from '../src/control/forecast.js'
const posts = stacks(saved)
assert.deepEqual(
  posts.map((p) => p.count),
  [0, 2, 7],
)
assert.equal(posts[2].free, 0)
const left = { ...above(0), y: e.pegs[0].tip + 5 },
  right = { ...above(2), y: e.pegs[2].tip + 5 }
const candidate = (r) => ({
  count: 9,
  ...routes({ ...saved, rings: saved.rings.map((a, i) => (i === loose ? r : a)) }),
})
const blocked = candidate(right),
  open = candidate(left)
assert(blocked.blocked > 0.8 && open.aim > 0.8)
assert.equal(avoidFull(7, [null, blocked, open]), 5)
assert.equal(avoidFull(7, [null, open, blocked]), 3)
assert.equal(avoidFull(7, [null, blocked, { ...open, count: 8 }]), 7)
assert.equal(avoidFull(7, [null, { ...blocked, holding: true }, open]), 7)
assert.equal(avoidFull(3, [null, blocked, open]), 3)
assert.equal(avoidFull(11, [null, blocked, null, open]), 9)
assert.equal(done.data[0][142], 1)
assert.equal(done.data[0][152 + 134], 1)
assert.equal(done.data[0][134], 0)
console.log('Full peg, mirrored slots, alternate trajectories and safe fallback OK')

import { points, scoreboard } from '../src/viewer/score.js'
const old = { e: { rings: Array(14), won: false }, seed: 10000055, clock: { meta: { cycle: 48 } } }
const fresh = resumeOrStart(old, 55)
assert.equal(fresh.e.rings.length, 10)
assert.equal(fresh.e.count, 0)
assert.deepEqual(scoreboard(fresh.e), { score: 0, best: 0 })
assert.equal(points(8, 14), 8)
assert.equal(points(8, 10), 8)
assert.equal(scoreboard(saved).score, 9)
assert.equal(scoreboard(restored).score, 10)
assert.equal(scoreboard(fresh.e, 8).best, 8)
assert.equal(resumeOrStart(fresh, 55), fresh)
const opening = run(fresh, 55, 1)
assert.equal(opening.summary.cycle, 48)
assert.equal(opening.summary.rings, 10)
assert.equal(opening.summary.landed, 0)
assert(opening.data[0][307] < 0)
assert.equal(old.e.rings.length, 14)
const stage1 = resumeOrStart(fresh, 56, 1)
assert.equal(stage1.e.rings.length, 1)
assert.deepEqual(scoreboard(stage1.e), { score: 0, best: 0 })
assert.equal(points(0, 1), 0)
assert.equal(points(1, 1), 1)
assert.equal(points(0, 2), 0)
Object.assign(stage1.e.rings[0], {
  x: stage1.e.pegs[0].x,
  y: stage1.e.pegs[0].base + stage1.e.body.LIP + stage1.e.body.T + 0.04,
  z: 0,
  nx: 0,
  ny: 1,
  nz: 0,
})
orient(stage1.e.rings[0])
const win1 = run(stage1, 56, 2)
assert.equal(win1.summary.won, true)
assert.equal(win1.summary.rings, 1)
assert.equal(scoreboard(stage1.e).score, 1)
const rel1 = run(stage1, 57, 1)
assert.equal(rel1.summary.cycle, 49)
assert(rel1.summary.reset.strokes >= 4 && rel1.summary.firstTick === 180 + rel1.summary.reset.ticks)
const stage2 = resumeOrStart(stage1, 58, 2)
assert.equal(stage2.e.rings.length, 2)
assert.equal(stage2.initialCycle, 49)
assert.deepEqual(scoreboard(stage2.e), { score: 0, best: 0 })
console.log('Curriculum load transitions, actual ring counts, preserved cycle and no bonus reward OK')

for (let n = 1; n <= 15; n++) {
  const { e } = start(94, n)
  assert.equal(e.rings.length, n)
  assert.equal(e.pegs.length, 3)
  assert.equal(e.holdTicks, 180)
}
