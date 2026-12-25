import { configure, begin, advance } from '../src/clock.js'
import { game } from '../src/physics/games.js'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const dir = mkdtempSync(tmpdir() + '/wrz-grip-')
try {
  const frame = dir + '/test'
  for (const side of [0, 1]) {
    const { e } = game('train', 0, true)
    configure({ episode: 1, frame })
    begin(e, 0, false, 15120)
    const read = () => JSON.parse(readFileSync(frame))
    assert.deepEqual(read().grip, [0, 0, 0])
    assert.equal(read().limitSeconds, 84)
    let min = 0,
      rebound = 0,
      peak = 0
    for (let i = 0; i < 60; i++) {
      advance(e, i === 0 ? { side, power: 1 } : null, 3)
      const { grip, env } = read()
      assert.equal(env.pitch, 0)
      assert.equal(env.tilt, 0)
      min = Math.min(min, grip[2])
      rebound = Math.max(rebound, grip[2])
      peak = Math.max(peak, grip[0] * (side ? -1 : 1))
    }
    assert(min < -1 && min > -4 && rebound > 0.1 && peak > 0.4)
    assert(Math.hypot(...read().grip) < 0.002)
    console.log({ side, min, rebound, peak })
  }
} finally {
  rmSync(dir, { recursive: true })
}
