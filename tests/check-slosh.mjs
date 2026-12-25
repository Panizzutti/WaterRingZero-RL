import { start } from '../src/continuous.js'
import { press, orient, step, fork, HZ } from '../src/physics/physics.js'
import { advanceAir, pocket } from '../src/physics/surface.js'
import { motorStroke } from '../src/control/delayed.js'
import assert from 'node:assert/strict'

// Stand a ring edge-on in each lower corner. Use no other moving bodies.
let trials = 0,
  pinned = 0,
  crowded = 0,
  vertical = 0,
  tipped = 0
for (let stroke = 1; stroke <= 8; stroke++) {
  const { side, power, rate } = motorStroke(stroke)
  for (const mirror of [false, true]) {
    const across = (x) => (mirror ? 160 - x : x)
    for (const x of [18, 25, 30, 40, 49])
      for (const z of [-10, 0, 10]) {
        const { e } = start(41)
        const r = e.rings[0]
        e.rings = [r]
        Object.assign(r, { x: across(x), y: 8, z, nx: 0, ny: 0, nz: 1 })
        orient(r)
        for (let t = 0; t < 100; t++) step(e)
        assert(press(e, side, power, rate))
        for (let t = 0; t < 450; t++) step(e)
        assert(Number.isFinite(r.ny + r.y + r.z))
        if (Math.abs(r.ny) < 0.28 && r.y < 18) pinned++
        trials++
      }
    // Two layers against opposing panes. Measure escape from the original
    // pose, not whether an unrelated ring later rolls into the same corner.
    for (const layer of [-1, 1]) {
      const { e } = start(41)
      e.rings.forEach((r, i) => {
        const x = across([27, 42.5, 31, 46, 22][i % 5])
        Object.assign(r, {
          x,
          y: [8, 8, 24, 24, 41][i % 5],
          z: layer * (i < 5 ? -10 : 10),
          nx: 0,
          ny: 0,
          nz: 1,
        })
        orient(r)
      })
      for (let t = 0; t < 100; t++) step(e)
      const standing = e.rings.filter((r) => Math.abs(r.ny) < 0.28 && r.y < 18)
      vertical += standing.length
      const moved = new Set()
      for (let t = 0; t < 540; t++) {
        if (t === 0 || t === 144 || t === 288) assert(press(e, side, power, rate))
        step(e)
        for (const r of standing) if (Math.abs(r.ny) > 0.28) moved.add(r)
      }
      tipped += moved.size
      crowded++
    }
  }
}
console.log({ trials, pinned, crowded, vertical, tipped })
assert.equal(pinned, 0)
assert(vertical >= 180 && tipped === vertical)
for (const side of [0, 1]) {
  const { e } = start(7)
  const rest = pocket(e)
  assert(press(e, side, 1))
  let peak = 0
  for (let t = 0; t < 4 * HZ; t++) {
    step(e)
    advanceAir(e)
    const b = pocket(e)
    peak = Math.max(peak, (b.x - rest.x) * (side ? -1 : 1))
    assert(Math.abs(b.rx * b.ry * b.rz - rest.rx * rest.ry * rest.rz) < 1e-8)
    if (t === 10) {
      const snapshot = JSON.stringify(e)
      step(fork(e))
      assert.equal(JSON.stringify(e), snapshot)
      const resume = JSON.parse(snapshot)
      step(resume)
      advanceAir(resume)
      const copy = structuredClone(e)
      step(copy)
      advanceAir(copy)
      assert.deepEqual(resume.air, copy.air)
      assert.deepEqual(resume.mount, copy.mount)
    }
  }
  assert(peak > 4 && peak < 13 && Math.abs(e.air.x - rest.x) < 0.02)
  assert(!e.mount && e.pitch === 0 && e.tilt === 0)
  console.log({ side, peak })
}
