import { upright } from './upright.js'
import { create, random } from './physics.js'
// Happy Hour has one physical layout across all seed splits.
const offsets = { train: 10000000, valid: 12000000, test: 13000000, smoke: 14000000 }
export function game(split, i, _vertical = true, count) {
  const seed = offsets[split] + i
  if (!Number.isSafeInteger(seed) || !Number.isInteger(i) || i < 0 || i >= 1e6)
    throw Error('unknown trial')
  const config = upright(seed)
  if (count !== undefined) config.count = count
  return {
    e: create(seed, config),
    seed,
    variable: false,
    kind: 0,
    targets: 3,
    classic: false,
    rng: random(Math.imul(seed, 2654435761)),
  }
}
