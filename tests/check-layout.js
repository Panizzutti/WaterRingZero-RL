import { game } from '../src/physics/games.js'
import { orient, step } from '../src/physics/physics.js'
import assert from 'node:assert/strict'
const shapes = new Set(),
  counts = new Set()
let minimum = Infinity,
  drops = 0,
  maxRoll = 0
for (let i = 0; i < Number(process.argv[2] || 10000); i++) {
  const { e, targets, kind, variable } = game('train', i, true)
  const { pegs, body: b } = e
  shapes.add(e.layout?.name ?? 'Classic')
  counts.add(pegs.length)
  assert.equal(variable, false)
  assert.deepEqual([e.gravity, e.drag, e.gain, e.bias, e.scale], [520, 0.25, 2, 0, 0.68])
  assert.equal(kind, 0)
  if (e.layout) {
    const sides = e.layout.walls.filter((w) => Math.abs(w.nx) > 0.999)
    assert.equal(sides.length, 2)
    for (const w of sides) assert(Math.abs(w.ny / Math.abs(w.nx) - 4 / 130) < 1e-8)
    assert.equal(e.outlets.length, 2)
    for (const q of e.outlets) {
      assert.equal(q.side, false)
      assert.equal(q.y, 0)
      assert.equal(q.angle, 0)
      assert(q.bore < q.rim && q.rim < 2 * (b.R + b.T))
    }
    assert(Math.abs(e.outlets[0].x - 38) < 1e-8)
    assert(Math.abs(e.outlets[1].x - 122) < 1e-8)
  }
  assert.equal(e.pitch, 0)
  assert.equal(e.tilt, 0)
  maxRoll = Math.max(maxRoll, (Math.abs(e.tilt) * 180) / Math.PI)
  assert.equal(pegs.length, targets)
  for (let j = 1; j < pegs.length; j++) {
    const a = pegs[j - 1],
      p = pegs[j]
    assert.equal(e.rings.length, 10)
    assert.equal(e.pegs.length, 3)
    const clear =
      Math.hypot(p.x - a.x, Math.max(0, p.base - a.tip, a.base - p.tip)) - 2 * b.LIP - 2 * (b.R + b.T)
    minimum = Math.min(clear, minimum)
    assert(clear > 5, 'seed ' + i + ' clearance ' + clear)
    if (i >= 100) continue
    // Release a single, full-width horizontal ring between adjacent transverse pins.
    const r = e.rings[0]
    Object.assign(r, {
      x: (p.x + a.x) / 2,
      y: Math.max(a.base, p.base) + 5 * e.scale,
      z: 0,
      vx: 0,
      vy: -30,
      vz: 0,
      wx: 0,
      wy: 0,
      wz: 0,
      nx: 0,
      ny: 1,
      nz: 0,
    })
    orient(r)
    const test = { ...e, rings: [r], tilt: 0 }
    for (let k = 0; k < 420 && r.y >= Math.min(a.base, p.base) - b.LIP; k++) step(test)
    assert(r.y < Math.min(a.base, p.base) - b.LIP, 'blocked ' + i)
    drops++
  }
}
console.log({ shapes: shapes.size, counts: [...counts], minimum, drops, maxRoll })
