import { effects } from './control/effects.js'
import { upright } from './physics/upright.js'
import { game } from './physics/games.js'
import { delayedPlayer } from './control/delayed.js'
import { objective } from './control/objective.js'
import { guidance, stacks } from './control/forecast.js'
import { random, HZ, fork, step, press } from './physics/physics.js'
import { attach, advance, decision, saveClock } from './clock.js'

// A change of load starts a fresh attempt. Never truncate a saved stack,
// award a phantom win or reuse retention/actor inputs from another load.
export function resumeOrStart(saved, index, rings = upright(saved?.seed ?? 1).count) {
  if (!saved) return start(index, rings)
  if (saved.e.rings.length === rings) return saved
  const next = start(index, rings)
  if (saved.effects) next.effects = { ...saved.effects, pending: [] }
  next.initialCycle = (saved.clock?.meta.cycle ?? 1) + Number(saved.e.won)
  return next
}

export function start(index, rings) {
  const { seed, e } = game('train', index, undefined, rings)
  e.holdTicks = HZ
  return { seed, e, memory: {}, retention: {} }
}

// The robot keeps its grip and actuates the original two pumps. Do not
// sample the actor, advance the reward meter or create optimizer rows here.
export function release(session, meta) {
  const e = session.e
  if (!e.won || e.rest < HZ) throw Error('Release before stable clear')
  meta.recent = []
  meta.phase = 'celebrate'
  meta.winTick = e.tick
  meta.stackClear = !!e.perch
  meta.action = 'Cleared'
  e.releasing = true
  e.won = false
  const start = e.tick
  // The cue and the entire reset overlap. Let the stack show for 1.15 s.
  advance(e, null, 207)
  meta.phase = 'release'
  // Private jitter keeps policy sampling and checkpoint replay stable.
  const rng = random(Math.imul(session.seed ^ start ^ meta.cycle, 0x9e3779b1))
  const sequence = []
  const first = rng() < 0.5 ? 0 : 1
  function tap(side) {
    sequence.push([e.tick - start, side])
    advance(e, { side, power: 1, rate: 1 }, 19 + Math.floor(rng() * 5))
  }
  // Alternate so each 36-tick pump has time to refill. The two plumes
  // overlap, lifting the stack without a second burst as rings descend.
  for (let i = 0; i < 3; i++) tap(first ^ (i & 1))
  // Check whether a ring will fall back on a peg. Vary only the fourth
  // tap's timing, using the same contact solver as the physical stroke.
  const fourth = 1 - first
  let needsExtra = true
  for (const delay of [0, 4, 8]) {
    const probe = fork(e)
    for (let i = 0; i < delay; i++) step(probe)
    press(probe, fourth)
    while (probe.tick < start + 483) step(probe)
    if (!probe.count) {
      needsExtra = false
      advance(e, null, delay)
      break
    }
  }
  tap(fourth)
  advance(e, null, start + 378 - e.tick)
  if (e.count && needsExtra) {
    const pinned = e.rings.find((r) => r.peg >= 0)
    const x = e.pegs[pinned.peg].x
    tap(x === 80 ? first : Number(x > 80))
  }
  advance(e, null, start + 483 - e.tick)
  delete meta.winTick
  e.releasing = false
  e.rest = 0
  session.progress = null
  if (session.effects) session.effects.pending = []
  session.memory = {}
  // A rethread during reset belongs to the initial state, never a new gain.
  session.retention = e.count
    ? {
        age: e.rings.map((r) => (r.peg >= 0 ? HZ / 2 : 0)),
        secured: e.count / e.rings.length,
      }
    : {}
  Object.assign(meta, {
    phase: 'play',
    stackClear: false,
    action: 'Wait',
    startedAt: e.tick,
    cycle: meta.cycle + 1,
    presses: 0,
    reward: 0,
    best: e.count,
    side: null,
    pressTick: -999,
    power: 0,
  })
  return { strokes: sequence.length, sequence, ticks: e.tick - start, remaining: e.count }
}

const timing = { motorControl: true, age: 1000 / 60, motor: 1000 / 12, gap: 400 }
function image(e) {
  return { ...e, slots: stacks(e), rings: e.rings.map(({ x, y }) => ({ x, y })) }
}
export function collect(session, model, index, size = 60) {
  const { e, seed } = session
  const meta = attach(e, session)
  const reset = e.won ? release(session, meta) : null
  const predictor = effects(session)
  const first = e.tick,
    priorPresses = meta.presses
  const goal = objective(e, session.retention)
  const choose = delayedPlayer(model, false, random(Math.imul(10000000 + index, 907)), session.memory)
  const data = [],
    controls = []
  const progress = (session.progress ??= { best: e.count, at: e.tick })
  const occupancy = () => stacks(e).map((p) => p.count)
  let alternatives = 0,
    entropy = 0
  const pressesBySide = [0, 0],
    strokes = Array(8).fill(0)
  let avoided = 0,
    filtered = 0,
    area = 0,
    finalDecisionLive = true
  while (data.length < size && !e.won) {
    const t = e.tick,
      count = e.count,
      losses = goal.stats().losses
    let row, samples
    const action = choose(
      image(e),
      {
        ...timing,
        filter: (mask) => {
          const plateau = Math.min(1, Math.max(0, ((e.tick - progress.at) / HZ - 6) / 18))
          const guide = guidance(e, mask, 18, plateau, predictor)
          samples = guide.samples
          if (guide.mask !== mask) filtered++
          if (guide.avoided) avoided++
          return guide
        },
      },
      (pair, mask, pick, lp, control, prob) => {
        controls.push(control)
        const valid = prob.filter((p) => p > 0)
        if (valid.length > 1) {
          alternatives++
          entropy -= valid.reduce((sum, p) => sum + p * Math.log(p), 0) / Math.log(valid.length)
        }
        row = [...pair[0], ...pair[1], mask, pick, lp]
      },
    )
    advance(e, null, 18, goal.observe)
    // Let rings settle undisturbed when the last one threads during travel.
    const play = e.rest > 0 ? null : action
    finalDecisionLive = e.rest === 0
    if (!finalDecisionLive) {
      // A motor veto is a forced wait, including if the hold later slips.
      // No policy gradient or fictional previous press for this decision.
      row[304] = 1
      row[305] = 0
      row[306] = 0
      session.memory.last = 0
      session.memory.streak = 0
      session.memory.idle = 0
    }
    advance(e, play, 54, goal.observe)
    if (e.rest > 0) {
      meta.phase = 'holding'
      meta.action = 'Holding'
      while (!e.won && e.rest > 0 && e.tick - t < 72 + HZ) advance(e, null, 1, goal.observe)
      meta.phase = e.won ? 'cleared' : 'play'
    }
    if (play) {
      pressesBySide[play.side]++
      strokes[row[305] - 1]++
    }
    if (e.count > progress.best) {
      progress.best = e.count
      progress.at = e.tick
    }
    predictor.record(finalDecisionLive ? samples?.[row[305]] : null, e)
    const reward = goal.finish(!!play)
    const lost = goal.stats().losses - losses
    meta.recent.push([
      e.tick,
      play ? play.side + 1 : 0,
      e.count - count,
      lost,
      +reward.toFixed(5),
      play?.power ?? 0,
      play?.rate ?? 0,
    ])
    while (meta.recent.length > 20 || meta.recent[0][0] <= e.tick - 8 * HZ) meta.recent.shift()
    decision(e, reward, play, false)
    data.push([...row, reward, Number(e.won)])
    area += ((e.tick - t) * e.count) / e.rings.length
  }
  // Estimate the critic at the next actual observation. This lookahead uses
  // a private copy of the input history and never issues a motor command.
  let bootstrap = null
  if (!e.won) {
    const preview = delayedPlayer(model, false, () => 0.5, { ...session.memory })
    preview(image(e), timing, (pair) => {
      bootstrap = [...pair[0], ...pair[1]]
    })
  }
  session.retention = goal.save()
  session.clock = saveClock()
  const summary = {
    effects: predictor.stats(),
    seed,
    index,
    continuous: true,
    cycle: meta.cycle,
    hybrid: true,
    filtered,
    avoided,
    reset,
    firstTick: first,
    tick: e.tick,
    seconds: (e.tick - meta.startedAt) / HZ,
    segmentSeconds: (e.tick - first) / HZ,
    presses: meta.presses,
    segmentPresses: meta.presses - priorPresses,
    landed: e.won ? e.rings.length : e.count,
    threaded: e.count,
    stackClear: !!(e.won && e.perch),
    area: area / (e.tick - first),
    won: e.won,
    targets: 3,
    family: 'Happy Hour',
    rings: e.rings.length,
    occupancy: occupancy(),
    free: stacks(e).map((p) => p.free),
    pressesBySide,
    strokes,
    exploration: alternatives ? entropy / alternatives : null,
    finalDecisionLive,
    available: [1, 170, 340].map((bit) => data.filter((r) => r[304] & bit).length),
    choices: data.filter((r) => r[304] & (r[304] - 1)).length,
    ...goal.stats(),
  }
  return { data, summary, bootstrap, controls }
}
