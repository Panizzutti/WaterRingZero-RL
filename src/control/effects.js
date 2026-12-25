// Online prediction of a free ring being threaded three decisions later.
// The labels come only from the action actually played, never a forecast.
// Mirroring relative to the active pump shares evidence between both hands.
export function features(e, i, stroke, preview, posts) {
  const r = e.rings[i],
    side = stroke?.side ?? Number(r.x > 80)
  const [x, y, peg] = preview.next[i]
  const sign = side ? -1 : 1,
    norm = (x) => Math.tanh(x)
  const nearJet = Math.exp(-((r.x - e.outlets[side].x) ** 2) / 400 - r.y / 60)
  const power = stroke?.power ?? 0,
    speed = stroke?.rate ?? 0
  let opening = 0,
    blocked = 0
  e.pegs.forEach((p, k) => {
    const score = Math.exp(-((x - p.x) ** 2 / 225 + (y - p.tip) ** 2 / 1200))
    if (posts[k].free) opening = Math.max(opening, score)
    else blocked = Math.max(blocked, score)
  })
  return [
    1,
    Number(!stroke),
    power,
    speed,
    nearJet,
    nearJet * power,
    nearJet * speed,
    (sign * (r.x - 80)) / 80,
    r.y / 130,
    Math.abs(r.z) / 12,
    Math.abs(r.ny),
    norm((sign * r.vx) / 100),
    norm(r.vy / 100),
    norm((sign * (x - r.x)) / 50),
    norm((y - r.y) / 50),
    y / 130,
    opening,
    blocked,
    Number(peg >= 0),
    Number(preview.lands[i]),
    e.count / e.rings.length,
  ]
}
export function effects(session) {
  const m = (session.effects ??= { w: [], pending: [], examples: 0, hits: 0 })
  let error = 0,
    baseError = 0,
    n = 0
  function predict(x) {
    if (!m.w.length) {
      m.w = x.map(() => 0)
      m.w[0] = -3
    }
    return 1 / (1 + Math.exp(-x.reduce((s, v, j) => s + v * m.w[j], 0)))
  }
  function record(examples, e) {
    // Motor vetoes have no chosen action. They still advance prior outcomes.
    m.pending.push(
      (examples ?? []).map(([i, x]) => [i, x, predict(x), (m.hits + 1) / (m.examples + 20)]),
    )
    while (m.pending.length >= 3 || (e.won && m.pending.length)) {
      for (const [i, x, p, base] of m.pending.shift()) {
        const y = Number(e.rings[i].peg >= 0)
        error += (p - y) ** 2
        baseError += (base - y) ** 2
        n++
        const delta = 0.08 * (y - predict(x))
        for (let j = 0; j < x.length; j++) m.w[j] = m.w[j] * (j ? 0.99998 : 1) + delta * x[j]
        m.examples++
        m.hits += y
      }
    }
  }
  // Restrict learned advice to a small logit adjustment. It cannot
  // override the safety mask or earn a reward for a predicted landing.
  return {
    record,
    predict,
    weight: Math.min(1, m.examples / 1000),
    stats: () => ({
      examples: m.examples,
      labeled: n,
      brier: n ? error / n : null,
      baseline: n ? baseError / n : null,
    }),
  }
}
