import * as T from './three.module.min.js'
import { timber, mould } from './materials.js'
export function solid(parent, geom, mat, x = 0, y = 0, z = 0, shadow = true) {
  const o = new T.Mesh(geom, mat)
  o.position.set(x, y, z)
  parent.add(o)
  o.castShadow = shadow
  o.receiveShadow = true
  return o
}
export function resin(color, roughness = 0.29, metalness = 0) {
  return new T.MeshStandardMaterial({ color, roughness, metalness })
}
export function slab(parent, shape, z, thickness, bevel, material) {
  const g = new T.ExtrudeGeometry(shape, {
    depth: thickness - 2 * bevel,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: bevel > 1 ? 4 : 2,
    curveSegments: bevel > 2 ? 10 : 5,
  })
  // Smooth the bevel bands across the moulded seams.
  if (bevel > 0) {
    const attr = g.attributes.position
    const points = new Map()
    for (let i = 0; i < attr.count; i++) {
      const tag = [attr.getX(i), attr.getY(i), attr.getZ(i)].map((x) => Math.round(x * 1e4)).join()
      if (!points.has(tag)) points.set(tag, [])
      points.get(tag).push(i)
    }
    const a = g.attributes.normal
    for (const ids of points.values()) {
      const v = new T.Vector3()
      for (const i of ids) v.add(new T.Vector3().fromBufferAttribute(a, i))
      v.normalize()
      for (const i of ids) a.setXYZ(i, v.x, v.y, v.z)
    }
  }
  return solid(parent, g, material, 0, 0, z + bevel)
}
export function rounded(x, y, w, h, r) {
  const path = new T.Shape()
  path.moveTo(x + r, y)
  path.lineTo(x + w - r, y)
  path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0)
  path.lineTo(x + w, y + h - r)
  path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2)
  path.lineTo(x + r, y + h)
  path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI)
  path.lineTo(x, y + r)
  path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5)
  return path
}
export function disc(group, x, y, z, r, h, mat) {
  const o = solid(group, new T.CylinderGeometry(r * 0.995, r, h, r > 8 ? 48 : 24), mat, x, y, z)
  o.rotation.x = Math.PI / 2
  return o
}
export function loop(g, x, y, z, r, t, m) {
  return solid(g, new T.TorusGeometry(r, t, 9, r > 8 ? 56 : 28), m, x, y, z)
}
export function contour(e) {
  const h = e.layout?.height ?? 134
  const pts =
    e.layout?.points ??
    rounded(0, 0, 160, 134, 6)
      .getPoints(6)
      .map((v) => [v.x, v.y])
  const path = (d) =>
    new T.Shape(
      pts.map(
        ([x, y]) =>
          new T.Vector2(80 + (x - 80) * (1 + d / 68), h / 2 + (y - h / 2) * (1 + (2 * d) / h)),
      ),
    )
  return { h, path, span: Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])) }
}
export const finishes = ['happy-hour']
// Axially turned injection moulds. Profiles are [radius, height].
export function turned(group, profile, mat, x, y, z) {
  return solid(
    group,
    new T.LatheGeometry(
      profile.map((p) => new T.Vector2(...p)),
      64,
    ),
    mat,
    x,
    y,
    z,
  )
}
export function housing(group, e) {
  const yellow = mould(
    new T.MeshPhysicalMaterial({
      color: 0xffb400,
      roughness: 0.28,
      clearcoat: 0.27,
      clearcoatRoughness: 0.22,
    }),
  )
  const orange = mould(
    new T.MeshPhysicalMaterial({ color: 0xff4205, roughness: 0.26, clearcoat: 0.24 }),
  )
  const h = e.layout.height,
    front = 20,
    foot = 63,
    top = h + 13
  // Horizontal stadium-shaped cap, flange and fill plug.
  function cap(width, depth, y, height, r, bevel, mat) {
    const part = slab(
      group,
      rounded(
        80 - width / 2 + bevel,
        -depth / 2 + bevel,
        width - 2 * bevel,
        depth - 2 * bevel,
        r - bevel,
      ),
      0,
      height,
      bevel,
      mat,
    )
    part.rotation.x = -Math.PI / 2
    part.position.set(0, y + bevel, 0)
    return part
  }
  // Match the glass returns at the roof (4 units outside each liquid wall).
  const rimWidth = 140 + 2 * (e.layout.flare + 4)
  const lidWidth = rimWidth + 10
  cap(lidWidth, 41, h - 1, 11, 20, 1.6, yellow)
  cap(rimWidth + 4, 36, h - 2, 2.5, 17, 0.7, yellow)
  turned(
    group,
    [
      [0, 0],
      [11, 0],
      [10.5, 1.5],
      [10, 2.4],
      [9, 2.9],
      [2.5, 2.9],
      [1.9, 1.95],
      [0, 1.95],
    ],
    resin(0xfff9df, 0.45),
    80 + lidWidth * 0.335,
    h + 9.95,
    2,
  )
  cap(154, 35, -8, 5, 16, 1.65, yellow)
  // The foot flares towards the desk. Leave a stationary flat rear
  // contact patch on the vertical back, opposite each moving plunger.
  const base = slab(group, rounded(-8, -foot + 3, 176, 53, 4), -27, 53, 3, yellow)
  const pos = base.geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const t = T.MathUtils.clamp((pos.getY(i) + foot) / 59, 0, 1)
    const z = pos.getZ(i) + base.position.z
    pos.setX(i, 80 + (pos.getX(i) - 80) * (1 - 0.099 * t))
    if (z > 0) pos.setZ(i, z + 5 - 12 * t - base.position.z)
  }
  base.geometry.computeVertexNormals()
  for (const x of [0, 160]) capFoot(x)
  function capFoot(x) {
    slab(group, rounded(x - 6, -foot - 1.3, 12, 2, 1), -24, 53, 0.42, yellow)
  }
  const buttons = [31, 129].map((x) => {
    const y = -36
    slab(group, rounded(x - 16, y - 13, 32, 28, 13), 14, 12, 1.9, yellow)
    disc(group, x, y, 25, 11.3, 0.8, resin(0xb46704, 0.55))
    loop(group, x, y, 25, 11.8, 0.6, yellow)
    const button = new T.Group()
    group.add(button)
    button.position.set(x, y, front + 2.9)
    button.userData.tipZ = 17
    const cap = turned(
      button,
      [
        [0, -6],
        [10.55, -6],
        [10.45, 14.7],
        [10.23, 15.7],
        [9.6, 16.5],
        [8.6, 16.93],
        [0, 17],
      ],
      orange,
      0,
      0,
      0,
    )
    cap.rotation.x = Math.PI / 2
    return button
  })
  return { buttons, bodyWidth: 182, width: 182, foot, top, front }
}
