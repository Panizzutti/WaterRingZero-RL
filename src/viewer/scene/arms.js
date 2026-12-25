import * as T from './three.module.min.js'
import { mould, brushed } from './materials.js'
import { solid, disc, loop, resin, slab, rounded } from './housing.js'

// The buffered stream already contains the upcoming press. Use its actual tick
// for the 15-tick motor approach. Never predict a policy action.
export function stroke(e, side, next) {
  const smooth = (x) => x * x * (3 - 2 * x)
  const reload = e.pumps[side].reload
  if (reload > 0) {
    const t = (36 - reload) / 36
    return { reach: 1, depth: 8.4 * (e.pumps[side].depth ?? Math.sin(Math.PI * t) ** 1.35) }
  }
  const until = next?.side === side ? next.pressTick - e.tick : Infinity
  return { reach: smooth(T.MathUtils.clamp(1 - until / 15, 0, 1)), depth: 0 }
}

const V = T.Vector3
const axis = new V(0, 1, 0)
const pi = Math.PI
function joint(parent, x, y, z) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
function ball(g, x, y, z, w, h, d, m) {
  const o = solid(g, new T.SphereGeometry(1, 24, 16), m, x, y, z)
  o.scale.set(w, h, d)
  return o
}
function sleeve(g, a, b, width, m) {
  const v = new V(...a),
    w = new V(...b)
  const o = solid(g, new T.CylinderGeometry(width, width, v.distanceTo(w), 24), m)
  o.position.lerpVectors(v, w, 0.5)
  o.quaternion.setFromUnitVectors(axis, w.sub(v).normalize())
  return o
}

// Wrap a sheet of steel round a joint. Each cross-section specifies the
// distance along the bone, the two radii and the open angle on either side
// of the centre line. The edges of each access slot have a real thickness.
function armour(parent, rows, wall, mat) {
  const N = 32,
    xyz = [],
    idx = []
  const pairs = rows.length
  for (let layer = 0; layer <= 1; layer++) {
    for (const [y, w, h, gap = 0, edge = pi] of rows) {
      for (let j = 0; j <= N; j++) {
        const a = gap + ((edge - gap) * j) / N
        xyz.push((w - layer * wall) * Math.sin(a), y, (h - layer * wall) * Math.cos(a))
      }
    }
  }
  const step = N + 1,
    off = step * pairs
  function quad(a, b, c, d) {
    idx.push(a, b, c, a, c, d)
  }
  for (let i = 0; i < pairs; i++) {
    for (let j = 0; j <= N; j++) {
      const n = i * step + j
      if (i + 1 < pairs && j < N) {
        quad(n, n + 1, n + 1 + step, n + step)
        quad(off + n, off + n + step, off + n + 1 + step, off + n + 1)
      }
      if (j < N && !i) quad(n, n + off, n + off + 1, n + 1)
      if (j < N && i === pairs - 1) quad(n, n + 1, n + off + 1, n + off)
      if (i + 1 < pairs && !j && (rows[i][3] || rows[i + 1][3]))
        quad(n, n + step, n + step + off, n + off)
      if (i + 1 < pairs && j === N && (rows[i][4] !== undefined || rows[i + 1][4] !== undefined))
        quad(n, n + off, n + off + step, n + step)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  solid(parent, geo, mat)
  const other = geo.clone()
  other.scale(-1, 1, 1)
  const order = other.index.array
  for (let j = 0; j < order.length; j += 3) {
    const v = order[j]
    order[j] = order[j + 1]
    order[j + 1] = v
  }
  solid(parent, other, mat)
}
// Orient the open slot in the plane of the hand, with its normal facing out.
function orient(g, a, b) {
  const y = new V().subVectors(b, a).normalize()
  const x = new V(y.y, -y.x, 0).normalize()
  const z = new V().crossVectors(x, y)
  g.position.copy(a)
  g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z))
}

export function actuators(parent, rig) {
  const shell = brushed(0xe4e9ec, 0.29),
    steel = brushed(0xc0c7ca, 0.21),
    dark = brushed(0x424e57, 0.36),
    hinge = brushed(0x889198, 0.35),
    bronze = brushed(0xb5905a, 0.32),
    black = resin(0x12161a, 0.51, 0.36),
    rubber = mould(resin(0x202428, 0.74))
  const half = rig.bodyWidth / 2
  // Flush bearing, radial chamfers, isolation gap, socket screw.
  function bearing(g, x, y, z, r) {
    const base = joint(g, x, y, z)
    disc(base, 0, 0, 0, r, 2.4, black)
    disc(base, 0, 0, 1.2, r * 0.91, 0.72, steel)
    disc(base, 0, 0, 1.65, r * 0.75, 0.6, dark)
    loop(base, 0, 0, 1.99, r * 0.64, 0.22, bronze)
    disc(base, 0, 0, 2, r * 0.45, 0.45, hinge)
    const hole = solid(base, new T.CylinderGeometry(r * 0.225, r * 0.22, 0.3, 6), black, 0, 0, 2.18)
    hole.rotation.x = pi / 2
  }
  function screw(g, x, y, z) {
    disc(g, x, y, z, 1.32, 0.42, dark)
    const cap = solid(g, new T.CylinderGeometry(0.76, 0.7, 0.45, 6), black, x, y, z + 0.08)
    cap.rotation.x = pi / 2
  }
  function cable(g, pts, r, m) {
    solid(g, new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new V(...p))), 18, r, 9), m)
  }
  function link(g, a, b, r, m) {
    const bone = joint(g, 0, 0, 0)
    const A = new V(...a),
      B = new V(...b),
      len = A.distanceTo(B)
    orient(bone, A, B)
    sleeve(bone, [0, 0, 0], [0, len, 0], 0.72 * r, black)
    armour(
      bone,
      [
        [2, 0.76 * r, 0.81 * r, 0.17],
        [4, r, r, 0.06],
        [len * 0.5, 0.99 * r, 1.01 * r, 0],
        [len - 4, 0.89 * r, 0.94 * r, 0.04],
        [len - 2, 0.72 * r, 0.78 * r, 0.25],
      ],
      0.85,
      m,
    )
    return bone
  }
  function hand(g, target, y, side) {
    const tilt = side === 0 ? -1.5 : 1.5
    // Four bent fingers. Each digit wraps around the side wall at a
    // different height and reach. Palm width tapers toward the little finger.
    for (let i = 0; i < 4; i++) {
      const radius = [8.9, 9.3, 8.5, 7.3][i]
      const h = [12, -9, -30, -49][i] + tilt
      const root = [
        [30, 4, 12],
        [32, -14, 11],
        [30, -31, 10],
        [25, -46, 7],
      ][i]
      const pip = [i === 0 ? 1 : 10, h, i === 0 ? -7 : -11]
      const dip = [i === 0 ? -10 : 0, h + 3, -34.8]
      const tip = [
        [-29, 11, -32],
        [-35, -13, -33],
        [target, y, -34],
        [-29, -52, -32],
      ][i]
      link(g, root, pip, radius, shell)
      link(g, pip, dip, radius * 0.92, hinge)
      link(g, dip, tip, radius * 0.85, dark)
      ball(g, ...root, radius * 1.1, radius * 1.14, radius * 1.06, black)
      ball(g, ...pip, radius * 0.92, radius * 0.98, radius * 0.96, dark)
      ball(g, ...dip, radius * 0.84, radius * 0.84, radius * 0.84, black)
      bearing(g, pip[0], h, pip[2] + radius * 0.81, radius * 0.71)
      ball(g, ...tip, radius * 0.81, radius * 0.82, 6, rubber)
      if (i === 2) {
        const pad = disc(g, target, y, -rig.front - 8.75, 7.4, 3.5, rubber)
        pad.name = 'rear-shoe'
      }
    }
    const palm = joint(g, 43, -23, 10)
    palm.rotation.z = -pi * 0.63
    ball(palm, 0, 0, 0, 38, 27, 17, black)
    armour(
      palm,
      [
        [-21, 30, 11, 0, 2.7],
        [-19, 38, 16, 0, 2.7],
        [-14, 39, 19, 0, 2.65],
        [2, 35, 22, 0.015, 2.6],
        [13, 30, 21, 0, 2.5],
        [21, 26, 17, 0, 2.5],
      ],
      1.35,
      dark,
    )
    // Floating knuckle plates fan over the metacarpals.
    for (let j = 0; j < 4; j++) {
      const x = (j - 1.5) * 16.4
      const plate = joint(palm, x, -4, Math.sqrt(1 - (x / 37) ** 2) * 19.5)
      plate.rotation.y = x / 48
      plate.rotation.z = x * 0.009
      const len = 31 - Math.abs(j - 1.5) * 3
      slab(plate, rounded(-5.6, -14, 11.2, len, 4.6), -1.4, 4.4, 1.6, shell)
      for (const dy of [-7, -4, -1])
        slab(plate, rounded(-4, dy, 8, 0.78, 0.39), 2.94, 0.37, 0.11, hinge)
      screw(plate, 0, len - 18, 3.08)
    }
    // Ball wrist and telescoping tendons point back toward the camera.
    const wrist = joint(g, 0, 0, 0)
    orient(wrist, new V(54, -28, 13), new V(132, -66, 208))
    ball(wrist, 0, 1, 0, 24, 24, 23, black)
    for (const [at, r, w, m] of [
      [10, 23, 9, steel],
      [16, 21, 3, dark],
      [19, 20, 1.7, bronze],
      [24, 18, 8, black],
      [42, 22, 6, dark],
      [47, 24, 3, steel],
      [51, 24, 2, black],
    ]) {
      solid(wrist, new T.CylinderGeometry(r, r - 0.4, w, 48), m, 0, at, 0)
    }
    sleeve(wrist, [0, 18, 0], [0, 158, 0], 14, black)
    for (let j = 0; j < 6; j++) {
      const a = (j * pi) / 3,
        x = Math.cos(a) * 16,
        z = Math.sin(a) * 16
      sleeve(wrist, [x, 19, z], [x, 43, z], 2.65, steel)
      sleeve(wrist, [x, 35, z], [x, 56, z], 3.7, hinge)
    }
    armour(
      wrist,
      [
        [53, 24, 24, 0.4],
        [57, 27, 27, 0.45],
        [94, 32, 31, 0.27],
        [133, 35, 32, 0.15],
        [189, 31, 34, 0.08],
      ],
      1.9,
      shell,
    )
    for (const sign of [-1, 1]) {
      cable(
        g,
        [
          [25, 5, 16],
          [39, 3, 29],
          [51, -11, 32],
          [66, -22, 27],
          [81, -33, 58],
        ].map(([x, y, z]) => [x, y + sign * 2, z]),
        1.42,
        sign === 1 ? black : hinge,
      )
    }
    bearing(g, 53, -25, 32, 10)
  }
  function thumbLink(g, len, r) {
    const bone = joint(g, 0, 0, 0)
    sleeve(bone, [0, 0, 0], [0, len, 0], r * 0.72, black)
    for (const s of [-1, 1]) {
      sleeve(bone, [s * r * 0.69, 3, 2], [s * r * 0.69, len - 4, 2], r * 0.16, steel)
      sleeve(bone, [s * r * 0.69, 8, 2], [s * r * 0.69, len * 0.56, 2], r * 0.22, dark)
    }
    armour(
      bone,
      [
        [5, 0.96 * r, 0.85 * r, 0.31, 2.43],
        [8, 1.04 * r, r, 0.23, 2.6],
        [len * 0.55, 0.96 * r, 0.96 * r, 0.19, 2.66],
        [len - 9, 0.88 * r, 0.9 * r, 0.2, 2.56],
        [len - 5, 0.74 * r, 0.74 * r, 0.48, 2.3],
      ],
      1,
      shell,
    )
    for (const sign of [-1, 1]) screw(bone, sign * r * 0.48, 10, r * 0.89)
    return bone
  }
  const arms = rig.buttons.map((cap, i) => {
    const sign = i ? 1 : -1
    const g = joint(parent, 80 + sign * half, 0, 0)
    g.name = 'hand'
    g.scale.x = sign
    const target = (cap.position.x - 80) * sign - half,
      y = cap.position.y
    hand(g, target, y, i)
    const start = new V(30, -29 + i * 2, 36)
    ball(g, start.x, start.y, start.z, 15, 16, 13, dark)
    bearing(g, start.x, start.y, start.z + 11, 8.5)
    const a = 43,
      b = 37
    const proximal = thumbLink(g, a, 12.6),
      distal = thumbLink(g, b, 11.4)
    proximal.name = 'first-link'
    distal.name = 'last-link'
    const elbow = joint(g, 0, 0, 0)
    elbow.name = 'knuckle'
    ball(elbow, 0, 0, 0, 10.4, 10.8, 10.5, black)
    bearing(elbow, 0, 0, 8.5, 7.35)
    const thumb = joint(g, 0, 0, 0)
    thumb.name = 'thumb'
    const pad = ball(thumb, 0, 0, -4, 8.7, 9.5, 5.3, rubber)
    pad.name = 'thumb-pad'
    ball(thumb, 0, 0, 1, 11, 10.1, 7.8, dark)
    const tip = joint(thumb, 0, 0, 0)
    tip.rotation.z = pi / 2
    armour(
      tip,
      [
        [-6, 10, 7.2, 0.15, 1.96],
        [-3, 11, 9, 0, 2],
        [4, 10.8, 9.2, 0, 2],
        [10, 9, 8, 0, 2],
        [13, 6, 6, 0, 2],
        [14, 2, 3, 0, 2],
      ],
      1.1,
      steel,
    )
    for (const dir of [-1, 1]) screw(thumb, 1, dir * 5.2, 8.14)
    const end = new V(),
      mid = new V(),
      dir = new V(),
      bend = new V()
    let released = -100
    return (e, f, next) => {
      if (f.side === i) released = f.pressTick + (e.pumps[i].down ?? 18) + 18
      const { reach, depth } = stroke(e, i, next)
      const lift = e.tick >= released ? 1 - T.MathUtils.smoothstep(e.tick - released, 0, 17) : 0
      const gap = 1 - Math.max(lift, reach)
      cap.position.z = rig.front + 2.9 - depth
      end.set(target + 13.6 * gap, y - 2.4 * gap, cap.position.z + cap.userData.tipZ + 9.3 + gap * 8)
      dir.subVectors(end, start)
      const len = dir.length()
      dir.normalize()
      const u = (a * a + len * len - b * b) / (2 * len)
      bend.set(0, 0.62, 1)
      bend.addScaledVector(dir, -bend.dot(dir)).normalize()
      mid
        .copy(start)
        .addScaledVector(dir, u)
        .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - u * u)))
      elbow.position.copy(mid)
      thumb.position.copy(end)
      thumb.rotation.z = Math.atan2(mid.y - end.y, mid.x - end.x) + 0.07
      orient(proximal, start, mid)
      orient(distal, mid, end)
    }
  })
  return (e, f, next) => arms.forEach((update) => update(e, f, next))
}

// A palm, each thumb link and each joint are separate rigid bodies. Bake
// their fixed parts in local space once, retaining the movable joint roots.
export function batchHands(group) {
  const moving = new Set(['first-link', 'last-link', 'knuckle', 'thumb'])
  function batch(root) {
    const pieces = new Map(),
      dynamic = []
    function visit(node, parentMatrix) {
      node.updateMatrix()
      const matrix = new T.Matrix4().multiplyMatrices(parentMatrix, node.matrix)
      if (moving.has(node.name)) {
        dynamic.push(node)
        return
      }
      if (node.isMesh) {
        const mat = node.material
        if (!pieces.has(mat)) pieces.set(mat, [])
        pieces.get(mat).push({ geom: node.geometry, matrix })
      }
      for (const child of node.children) visit(child, matrix)
    }
    for (const child of root.children) visit(child, new T.Matrix4())
    root.clear()
    for (const [mat, parts] of pieces) {
      let vertices = 0,
        indices = 0
      for (const { geom } of parts) {
        vertices += geom.attributes.position.count
        indices += geom.index?.count ?? geom.attributes.position.count
      }
      const xyz = new Float32Array(vertices * 3),
        normals = new Float32Array(vertices * 3)
      const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices)
      let offset = 0,
        i = 0
      for (const { geom, matrix } of parts) {
        geom.applyMatrix4(matrix)
        const pos = geom.attributes.position
        xyz.set(pos.array, 3 * offset)
        normals.set(geom.attributes.normal.array, 3 * offset)
        const count = geom.index?.count ?? pos.count
        for (let j = 0; j < count; j++) index[i++] = offset + (geom.index ? geom.index.array[j] : j)
        offset += pos.count
        geom.dispose()
      }
      const merged = new T.BufferGeometry()
      merged.setAttribute('position', new T.BufferAttribute(xyz, 3))
      merged.setAttribute('normal', new T.BufferAttribute(normals, 3))
      merged.setIndex(new T.BufferAttribute(index, 1))
      solid(root, merged, mat)
    }
    for (const child of dynamic) {
      root.add(child)
      batch(child)
    }
  }
  for (const g of group.children) if (g.name === 'hand') batch(g)
}
