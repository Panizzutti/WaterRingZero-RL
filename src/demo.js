// Fixed load and neutral actor logits. Run the same short forecasts and
// online ring predictor as training, without a Python process or weights.
import { mkdirSync, writeFileSync, renameSync, appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { start, collect } from './continuous.js'
import { configure } from './clock.js'
import { loadActor } from './control/delayed.js'
const dir = fileURLToPath(new URL('../demo-run/', import.meta.url))
mkdirSync(dir + 'frames', { recursive: true })
const actor = loadActor(new Float32Array(153 * 256 + 257 * 256 + 257 * 9))
const session = start(725, 10)
const status = { demo: true, episodes: 0, continuousFrom: 1, curriculumRings: 10, history: [] }
writeFileSync(dir + 'rounds.jsonl', '')
for (let episode = 1; ; episode++) {
  writeFileSync(dir + 'status.tmp', JSON.stringify(status))
  renameSync(dir + 'status.tmp', dir + 'status.json')
  configure({ episode, frame: dir + 'frames/frame.json' })
  const { summary: r, data } = collect(session, actor, 725 + episode, 20)
  Object.assign(r, {
    episode,
    updated: Date.now() / 1000,
    reward: data.reduce((sum, row) => sum + row[307], 0),
  })
  status.episodes = episode
  status.history.push(r)
  if (status.history.length > 100) status.history.shift()
  appendFileSync(
    dir + 'rounds.jsonl',
    JSON.stringify([
      episode,
      r.seconds,
      +r.won,
      r.presses,
      r.landed,
      r.rings,
      3,
      r.reward,
      r.losses,
      r.updated,
    ]) + '\n',
  )
}
