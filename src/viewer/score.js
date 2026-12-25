// The live counter always shows the actual load.
export const points = (held) => held
export function scoreboard(e, best = e.count) {
  const count = e.rings.length
  // A perched final ring only gets the last point after the full hold.
  const score = points(e.won ? count : e.count, count)
  return { score, best: Math.max(score, points(best, count)) }
}
