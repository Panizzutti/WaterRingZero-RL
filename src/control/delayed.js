import { inputs, view } from './strategy.js'
import { loadValues } from './features.js'

export const dimensions = 152
export const loadActor = (weights) =>
  loadValues(
    weights,
    dimensions,
    256,
    weights.length === (dimensions + 1) * 256 + 257 * 256 + 257 * 9 ? 9 : 5,
  )
const mirror = [0, 2, 1, 4, 3, 6, 5, 8, 7]
// Pairs are L/R for full-fast, half-fast, full-slow and half-slow.
export const motorStroke = (code) =>
  code
    ? {
        side: (code - 1) % 2,
        power: code === 3 || code === 4 || code >= 7 ? 0.5 : 1,
        rate: code > 4 ? 0.4 : 1,
      }
    : null
export const stroke = (a) => (a ? { side: (a - 1) % 2, power: a > 2 ? 0.7 : 1 } : null)

// Projected centers and stack summaries are available at the decision boundary.
// Motor latency passes before the chosen stroke takes effect.
export function delayedPlayer(model, variable, random, memory = {}) {
  return (image, { age, motor, gap, filter, motorControl = false }, save = null) => {
    let { frame, last = 0, streak = 0, idle = 0 } = memory
    if (gap > 850) {
      frame = null
      last = streak = idle = 0
    }
    frame = view(image, frame)
    const size = motorControl ? 9 : 5
    const logits = Array(size).fill(0)
    const pair = []
    for (const flip of [false, true]) {
      const a = flip ? mirror[last] : last
      let x = inputs(frame, flip)
      if (motorControl) {
        // Slots 4 and 5 of the generic five-peg encoder were constant
        // zeros on this toy. Reuse those 12 columns in both actor and critic.
        if (x.length !== 144 || image.slots.length !== 3) throw Error('Expected three posts')
        let j = 132
        for (const p of flip ? [...image.slots].reverse() : image.slots) {
          x[j++] = p.count / p.capacity
          x[j++] = p.free / p.capacity
          x[j++] = Number(!p.free)
          x[j++] = Math.min(1, p.room / 20)
        }
      }
      x.push(
        // On this fixed toy the variable-mode flag and constant frame
        // gap carry the previous motor command. Wait maps to the old defaults.
        motorControl ? (motorStroke(a)?.power ?? 0) : Number(variable),
        age / 200,
        motor / 150,
        motorControl ? (motorStroke(a)?.rate ?? 1) : gap / 400,
        idle / 3,
        streak / 3,
        a % 2 ? 1 : 0,
        a && !(a % 2) ? 1 : 0,
      )
      pair.push(x)
      for (const layer of model) {
        x = layer.bias.map((b, k) => {
          const row = layer.weight[k]
          for (let j = 0; j < x.length; j++) b += x[j] * row[j]
          return layer === model.at(-1) ? b : Math.max(0, b)
        })
      }
      // A five-output seed has no trained depth or speed preference.
      if (motorControl && x.length === 5) x = [x[0], x[1], x[2], x[1], x[2], x[1], x[2], x[1], x[2]]
      for (let j = 0; j < size; j++) logits[j] += 0.5 * x[flip ? mirror[j] : j]
    }
    let mask = motorControl ? 511 : variable ? 31 : 7
    if (idle >= 3) mask &= ~1
    if (streak >= 3 && last) mask &= last % 2 ? ~170 : ~340
    const guidance = filter?.(mask)
    let control
    if (typeof guidance === 'number') mask = guidance
    else if (guidance) {
      mask = guidance.mask
      const valid = logits.filter((_, i) => mask & (1 << i))
      // Freeze this decision's temperature and physics prior in the PPO
      // batch. Reuse those exact values in every epoch of the update.
      const temp = Math.max(1, (Math.max(...valid) - Math.min(...valid)) / guidance.spread)
      control = [temp, ...guidance.bias]
      for (let j = 0; j < guidance.bias.length; j++) logits[j] = logits[j] / temp + guidance.bias[j]
    }
    for (let j = 0; j < size; j++) if (!(mask & (1 << j))) logits[j] = -Infinity
    const high = Math.max(...logits)
    let pick = logits.indexOf(high)
    if (random) {
      const probs = logits.map((x) => Math.exp(x - high)),
        total = probs.reduce((s, v) => s + v, 0)
      let t = random() * total
      for (let j = 0; j < size; j++)
        if ((t -= probs[j]) < 0) {
          pick = j
          break
        }
      save(
        pair,
        mask,
        pick,
        Math.log(probs[pick] / total),
        control,
        probs.map((v) => v / total),
      )
    }
    let action = motorControl ? motorStroke(pick) : stroke(pick)
    streak = pick ? (last && last % 2 === pick % 2 ? streak + 1 : 1) : 0
    idle = pick ? 0 : idle + 1
    last = pick
    Object.assign(memory, { frame: { ...frame, last: null }, last, streak, idle })
    return action
  }
}
