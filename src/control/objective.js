import { HZ } from '../physics/physics.js'

// Carry per-ring retention through updates. Only a clear terminates credit.
// Automatic release runs outside this objective.
export function objective(e, prior = {}) {
  const count = e.rings.length,
    settle = HZ / 2
  const age = new Uint16Array(prior.age ?? count)
  let secured = prior.secured ?? 0,
    previous = secured,
    seconds = 0,
    unsecured = 0,
    losses = 0
  function observe() {
    let ticks = 0
    for (let i = 0; i < count; i++) {
      if (e.rings[i].peg >= 0) age[i] = Math.min(age[i] + 1, settle)
      else {
        if (age[i]) losses++
        age[i] = 0
      }
      ticks += age[i]
    }
    secured = ticks / (count * settle)
    seconds += 1 / HZ
    unsecured += (1 - secured) / HZ
  }
  function finish(pressed) {
    // Potential difference telescopes. A dislodged ring must earn its
    // previous progress back, including a slip entirely between decisions.
    const delta =
      6 * (secured - previous) -
      0.1 * seconds -
      0.035 * unsecured -
      0.015 * Number(pressed) +
      24 * Number(e.won)
    previous = secured
    seconds = unsecured = 0
    return delta
  }
  return {
    observe,
    finish,
    save: () => ({ age: Array.from(age), secured }),
    stats: () => ({ secured, losses, objective: 'happy-hour-v2' }),
  }
}
