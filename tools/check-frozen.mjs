// Fixed, paired runs in separate temporary worlds. Never write the live log.
import { readFileSync } from 'node:fs'
import { loadActor } from '../src/control/delayed.js'
import { game } from '../src/physics/games.js'
import { collect } from '../src/continuous.js'
import { configure } from '../src/clock.js'
import { HZ } from '../src/physics/physics.js'
const [before, after, N = '8', length = '20', ...fixtures] = process.argv.slice(2)
if (!before || !after) throw Error('Use two exported actor files, then optional seeds and decisions')
const models = [before, after].map((path) => {
  const b = readFileSync(path)
  return loadActor(new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4))
})
const pairs = []
for (let i = 0; i < Number(N); i++) {
  const pair = models.map((net) => {
    const frame = fixtures.length ? JSON.parse(readFileSync(fixtures[i % fixtures.length])).last : null
    const { seed, e } = frame ? { seed: frame.seed, e: frame.env } : game('valid', 32150 + i)
    e.holdTicks = HZ
    configure({ episode: 1 })
    const progress = frame ? { best: e.count, at: e.tick - 30 * HZ } : null
    const { data, summary } = collect(
      { seed, e, progress, memory: {}, retention: {} },
      net,
      432150 + i,
      Number(length),
    )
    return {
      held: summary.threaded,
      mean: summary.rings * summary.area,
      presses: summary.presses,
      clear: Number(summary.won),
      slips: summary.losses,
      avoided: summary.avoided,
    }
  })
  console.log(i, JSON.stringify(pair))
  pairs.push(pair)
}
console.log(
  'Means before and after',
  Object.fromEntries(
    Object.keys(pairs[0][0]).map((k) => [
      k,
      [0, 1].map((j) => pairs.reduce((s, p) => s + p[j][k], 0) / pairs.length),
    ]),
  ),
)
