import { flow, H, HZ } from './physics.js'

// One trapped air lens at the lid. Integrate with the live clock, so a
// viewer opening halfway through a stroke sees the same pose as everyone else.
const current = {}
export function advanceAir(e) {
  const b = (e.air ??= { x: 66, vx: 0, stretch: 1 })
  flow(e, b.x, e.layout.height - 6, current)
  // Current along the lid plus the short recoil of the case. Air and
  // water move relative to the tank while the gripped toy stays upright.
  const recoil = e.mount?.vel
  const target = 0.045 * current.u - 1.8 * (b.x - 66) - 0.35 * (recoil?.[0] ?? 0)
  b.z = (b.z ?? 0) + (-0.32 * (recoil?.[2] ?? 0) - 6 * (b.z ?? 0)) / HZ
  b.vx += (target - b.vx) * (8 / HZ)
  b.x = Math.min(125, Math.max(35, b.x + b.vx / HZ))
  if ((b.x === 35 && b.vx < 0) || (b.x === 125 && b.vx > 0)) b.vx = 0
  b.stretch += (1 + Math.min(0.13, Math.abs(current.u) / 2800) - b.stretch) * (12 / HZ)
}

export function pocket(e) {
  const { x, stretch } = e.air ?? { x: 66, stretch: 1 }
  // The product of the semi-axes stays constant as the current deforms the lens.
  return {
    x,
    y: e.layout.height,
    z: 0.6 + (e.air?.z ?? 0),
    rx: 9.6 * stretch,
    ry: 7.6 / stretch,
    rz: 6.4,
  }
}

export function drawPocket(ctx, e) {
  const { x, y, rx, ry } = pocket(e)
  ctx.save()
  ctx.translate(x, H - y)
  ctx.scale(rx, ry)
  const lens = ctx.createRadialGradient(0, 0, 0.03, 0, 0, 1)
  lens.addColorStop(0, '#fed58455')
  lens.addColorStop(0.63, '#fed58425')
  lens.addColorStop(0.78, '#24344487')
  lens.addColorStop(0.95, '#f1ffffbb')
  lens.addColorStop(1, '#243444aa')
  ctx.fillStyle = lens
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, Math.PI)
  ctx.fill()
  ctx.restore()
}
