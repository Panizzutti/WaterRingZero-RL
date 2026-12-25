import { effects } from '../src/control/effects.js'
import { resumeOrStart } from '../src/continuous.js'
import assert from 'node:assert/strict'
const s = resumeOrStart(null, 44, 5),
  model = effects(s),
  e = s.e
const x = Array(21).fill(0)
x[0] = 1
const sample = [[0, x]]
const p = model.predict(x)
model.record(sample, e)
model.record(null, e)
assert.equal(model.stats().examples, 0)
e.rings[0].peg = 1
model.record(null, e)
assert(model.predict(x) > p)
assert.equal(model.stats().examples, 1)
e.won = true
model.record(null, e)
assert.equal(model.stats().examples, 1)
const next = resumeOrStart(s, 45, 6)
assert.equal(next.effects.pending.length, 0)
assert.equal(effects(next).predict(x), model.predict(x))
assert.ok(Number.isFinite(model.stats().brier))
console.log('PASS delayed per-ring label, no phantom training and stage transfer')
