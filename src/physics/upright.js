import { chamber } from './layout.js'

// Normalized to the solver's coordinate system. Estimated from the
// four Happy Hour photographs, not a physical millimetre calibration.
// Provisional calibration against full strokes and the gently flared sides.
export const pumpGain = 2
export function upright(seed) {
  const points = []
  for (const [k, x, y, r] of [
    [-1, 132, 18, 18],
    [0, 146, 126, 4],
    [1, 14, 126, 4],
    [2, 28, 18, 18],
  ]) {
    for (let i = 0; i <= 6; i++) {
      const a = ((k + i / 6) * Math.PI) / 2
      points.push([x + r * Math.cos(a), y + r * Math.sin(a)])
    }
  }
  points.unshift(points.pop())
  const flare = 4,
    height = 130
  const layout = chamber(
    points.map(([x, y]) => [x + (Math.sign(x - 80) * flare * y) / height, y]),
    'Happy Hour',
    seed,
  )
  layout.flare = flare
  layout.bridge = { half: 32, rise: 11 }
  layout.mountRadius = 5.1
  layout.waterDepth = 23
  const pegs = [
    [56, 38, 64],
    [80, 84, 110],
    [104, 31, 57],
  ].map(([x, base, tip]) => ({ x, base, tip, spike: true }))
  // ~0.6 ring diameters across the inner opening. The initial half-width
  // includes entrainment across the flush rim. Both ports aim straight up.
  const bore = 8.8
  const outlets = [38, 122].map((x) => ({
    x,
    y: 0,
    side: false,
    angle: 0,
    bore,
    rim: 12,
    width: bore * 0.68,
  }))
  return {
    layout,
    scale: 0.68,
    pegs,
    count: 10,
    outlets,
    jets: 38,
    rightJets: 38,
    pitch: 0,
    tilt: 0,
    gravity: 520,
    drag: 0.25,
    gain: pumpGain,
    bias: 0,
  }
}
