import { finishPanel, attachedAir } from './acrylic.js'
import { print } from './print.js'
import { bridgeHeight } from '../../physics/hydraulics.js'
import { optics } from './optics.js'
import { workshop, focus } from './workshop.js'
import { actuators, batchHands } from './arms.js'
import * as T from './three.module.min.js'
import { studio } from './materials.js'
import { solid, slab, disc, loop, resin, contour, housing, turned } from './housing.js'
import { pocket } from '../../physics/surface.js'

const [r, o, gold, green] = [0xbc0511, 0xff4810, 0xffdb00, 0x00a74a]
const palette = [r, green, o, gold, green, r, gold, green, o, r, green, gold, r, o]
const V = T.Vector3
function chamber(g, e, phase) {
  const { path, h } = contour(e)
  const b = e.body
  const d = b.DEPTH / 2
  const wall = new T.MeshPhysicalMaterial({
    color: 0xbfcad0,
    transparent: true,
    opacity: 0.23,
    ior: 1.49,
    roughness: 0.1,
    metalness: 0.53,
    clearcoat: 0.35,
    envMapIntensity: 1.5,
    depthWrite: false,
  })
  print(g, d)
  // The lens closes the water volume. Clear curved returns and the
  // moulded foot catch light around the injected rear/front seam.
  for (const x of [10, 150]) {
    const sign = x < 80 ? -1 : 1
    const flare = sign * e.layout.flare
    const angle = -Math.atan2(flare, h)
    const post = solid(
      g,
      new T.CylinderGeometry(8, 8, h + 2, 48),
      wall,
      x + flare / 2 - sign * 4,
      h / 2,
      0,
      false,
    )
    post.scale.z = 1.69
    post.rotation.z = angle
    const seam = solid(
      g,
      new T.CylinderGeometry(0.56, 0.56, h, 12),
      wall,
      x + flare / 2 + sign * 4,
      h / 2,
      -2,
      false,
    )
    seam.rotation.z = angle
  }
  const sill = new T.Shape()
  sill.moveTo(48, -1)
  for (let x = 48; x <= 112; x++) sill.lineTo(x, bridgeHeight(e.layout.bridge, x))
  sill.lineTo(112, -1)
  sill.closePath()
  slab(g, sill, -d, 2 * d, 0.38, wall).castShadow = false
  disc(g, 80, 2.4, 0, 6.6, 2 * d + 1, wall).castShadow = false
  loop(g, 80, 2.4, d, 6.1, 0.72, wall).castShadow = false
  const liner = path(1.7)
  liner.holes.push(new T.Path(path(0).getPoints().reverse()))
  slab(g, liner, -d, 2 * d, 0, wall).castShadow = false
  // Immersion depth multiplies the ray length. Use one front interface to avoid
  // stacking two independent screen-space transmission passes in the rasterizer.
  const acrylic = new T.MeshPhysicalMaterial({
    color: 0xf9ffff,
    transmission: 0.976,
    ior: 1.49,
    depthWrite: false,
    roughness: 0.044,
    thickness: d * 1.28 + 2.3,
    attenuationColor: 0xe1faff,
    attenuationDistance: 145,
    clearcoat: 0.08,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.22,
  })
  finishPanel(acrylic)
  attachedAir(g, d)
  const lens = slab(g, path(0.12), d, 2.1, 0.55, acrylic)
  lens.castShadow = false
  lens.receiveShadow = false
  // At a water-to-air interface light beyond the critical angle reflects
  // almost completely. Keep the centre clear and reflect the lab at the rim.
  const air = new T.MeshPhysicalMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 0.045,
    metalness: 0.94,
    color: 0xf4f8ff,
    envMapIntensity: 1.04,
    opacity: 1,
  })
  air.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float incidence=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      float critical=sqrt(1.-1./(1.333*1.333));
      diffuseColor.a *= .085+.88*(1.-smoothstep(critical-.09,critical+.065,incidence));
      #include <opaque_fragment>
    `,
    )
  }
  const lensAir = solid(
    g,
    new T.SphereGeometry(1, 56, 28, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2),
    air,
    0,
    0,
    0,
    false,
  )
  lensAir.name = 'trapped-air'
  // Spikes and round transverse pins share dimensions with pegContact().
  const moulded = new T.MeshPhysicalMaterial({ color: 0xff467c, roughness: 0.29, clearcoat: 0.26 })
  const socket = resin(0xf46292, 0.32)
  for (const p of e.pegs) {
    const R = b.PEG,
      end = 0.22 * R,
      len = p.tip - p.base
    const profile = [
      [0, 0],
      [R, 0],
      [R, len - 4 * R],
      [end, len],
      [end * 0.7, len + end * 0.7],
      [0, len + end],
    ]
    solid(
      g,
      new T.LatheGeometry(
        profile.map(([x, y]) => new T.Vector2(x, y)),
        32,
      ),
      moulded,
      p.x,
      p.base,
      0,
    )
    disc(g, p.x, p.base, 0, b.LIP, 2 * d, moulded)
    disc(g, p.x, p.base, -d + 0.3, 1.04 * b.LIP, 0.6, socket)
    solid(g, new T.SphereGeometry(b.LIP, 32, 20), moulded, p.x, p.base, d - 0.1).scale.z = 0.3
  }
  // Clear floor moulding. Recess each throat through the floor to its
  // dark pump chamber. The outlet centre is level with the collision plane.
  const floor = new T.Shape()
  floor.moveTo(9, -d)
  floor.lineTo(151, -d)
  floor.lineTo(151, d)
  floor.lineTo(9, d)
  floor.closePath()
  for (const q of e.outlets) {
    const hole = new T.Path()
    hole.absarc(q.x, 0, q.bore / 2, 0, Math.PI * 2, true)
    floor.holes.push(hole)
  }
  const floorPart = slab(g, floor, -3, 3, 0.18, wall)
  floorPart.rotation.x = -Math.PI / 2
  floorPart.position.y = floorPart.position.z
  floorPart.position.z = 0
  floorPart.castShadow = false
  const bore = resin(0x8e4508, 0.46)
  const jets = e.outlets
  for (const q of jets) {
    const a = q.bore / 2,
      b = q.rim / 2
    turned(
      g,
      [
        [a, -2.72],
        [a, 0.04],
        [a + 0.15, 0.25],
        [b - 0.36, 0.25],
        [b, 0],
        [b, -2.72],
      ],
      wall,
      q.x,
      q.y,
      0,
    ).castShadow = false
    solid(g, new T.CylinderGeometry(a, a, 0.2, 48), bore, q.x, -2.72, 0)
    loop(g, q.x, 0.1, 0, a, 0.23, wall).rotation.x = Math.PI / 2
  }
  const ringGeo = new T.TorusGeometry(b.R, b.T, 16, 56)
  const rings = e.rings.map((_, i) =>
    solid(
      g,
      ringGeo,
      new T.MeshPhysicalMaterial({
        color: palette[i % palette.length],
        roughness: 0.255,
        clearcoat: 0.32,
        clearcoatRoughness: 0.19,
        sheen: 0.08,
        sheenColor: 0xb8edfe,
      }),
      0,
      0,
      0,
    ),
  )
  const a = new V(),
    v = new V(),
    n = new V(),
    m = new T.Matrix4()
  function update() {
    const { x, y, z, rx, ry, rz } = pocket(e)
    lensAir.position.set(x, y, z)
    lensAir.scale.set(rx, ry, rz)
    for (const [i, r] of e.rings.entries()) {
      const ring = rings[i]
      a.set(r.ax, r.ay, r.az)
      v.set(r.bx, r.by, r.bz)
      n.crossVectors(a, v)
      ring.quaternion.setFromRotationMatrix(m.makeBasis(a, v, n))
      ring.position.set(r.x, r.y, r.z)
    }
  }
  return update
}

function disposeGroup(group) {
  const geometries = new Set(),
    mats = new Set()
  group.traverse((o) => {
    if (o.geometry) geometries.add(o.geometry)
    if (o.material) mats.add(o.material)
    if (o.isInstancedMesh) o.dispose()
  })
  geometries.forEach((g) => g.dispose())
  mats.forEach((m) => {
    if (m.map?.isCanvasTexture) m.map.dispose()
    m.dispose()
  })
  group.removeFromParent()
}
export async function cameraView(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.transmissionResolutionScale = 1
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(31, 1, 8, 1800)
  studio(renderer, scene)
  const desk = await workshop(scene)
  const background = focus(renderer, scene, camera)
  const expose = optics(renderer, scene, camera)
  const phase = { value: 0 }
  let group, casework, refresh, seed, lastFinish, activeEnv, width, height, moveArms
  function pose() {
    if (!casework) return
    const { bodyWidth: w, foot, top } = casework
    const span = 2 * (Math.max(...activeEnv.layout.points.map((p) => p[0])) - 80)
    const cy = (top - foot) / 2
    const distance =
      (Math.max((top + foot) * 1.08, (w + 182 - span) / camera.aspect) * 0.5) /
        Math.tan((camera.fov * Math.PI) / 360) +
      32
    // Fixed extrinsics across toy changes for camera experiments.
    if (canvas.dataset.sensor === 'yes') camera.position.set(80, 46, 505)
    else if (canvas.dataset.broadcast) {
      // Fixed front lens with room for telemetry and the hand stroke.
      const vertical = canvas.dataset.broadcast === 'vertical'
      camera.position.set(80, cy + (vertical ? -10 : -11), vertical ? 934 : 522)
    } else camera.position.set(80, cy - 7, distance + 34)
    camera.rotation.set(0, 0, 0)
  }
  let previousScale
  function size() {
    const sensor = canvas.dataset.sensor === 'yes'
    const vertical = canvas.dataset.broadcast === 'vertical'
    const broadcast = !!canvas.dataset.broadcast
    const w = broadcast
        ? vertical
          ? 1080
          : 1920
        : sensor && canvas.dataset.quality !== 'auto'
          ? 1920
          : canvas.clientWidth,
      h = broadcast
        ? vertical
          ? 1920
          : 1080
        : sensor && canvas.dataset.quality !== 'auto'
          ? 1080
          : canvas.clientHeight
    if (!w || !h) return
    const resolution = canvas.dataset.quality
    const target = resolution === '720' ? 720 : 1080
    // Keep the entire scene in the frame and respect the selected pixel budget.
    // A wide 16:9 camera renders 1920 x 1080 even on a smaller CSS viewport.
    const cap = Math.min((target * 16) / (9 * Math.max(w, h)), target / Math.min(w, h))
    const widescreen = resolution !== 'auto' && Math.abs(w / h - 16 / 9) < 0.004
    const scale = resolution === 'auto' ? Math.min(window.devicePixelRatio, cap) : cap
    if (w === width && h === height && previousScale === scale) return
    previousScale = scale
    width = w
    height = h
    camera.aspect = widescreen ? 16 / 9 : w / h
    camera.updateProjectionMatrix()
    renderer.setDrawingBufferSize(
      widescreen ? (target * 16) / 9 : w,
      widescreen ? target : h,
      widescreen ? 1 : scale + 1e-8,
    )
    background()
    pose()
  }
  return (e, f, dt, style, next) => {
    size()
    const finish = 'happy-hour'
    const previous = group
    if (seed !== f.seed || finish !== lastFinish || activeEnv !== e) {
      if (group) group.removeFromParent()
      group = new T.Group()
      scene.add(group)
      seed = f.seed
      activeEnv = e
      lastFinish = finish
      casework = housing(group, e, finish)
      refresh = chamber(group, e, phase)
      moveArms = actuators(group, casework)
      batchHands(group)
      desk.position.y = -casework.foot - 1.7 - 5.5
      desk.userData.pad.position.set(80, desk.position.y, 2)
      pose()
    }
    // Gripped parts share a rigid translation. The lens, bench and lights stay put.
    if (f.grip) group.position.fromArray(f.grip)
    else group.position.set(0, 0, 0)
    phase.value = e.tick / 180
    refresh(dt)
    moveArms(e, f, next)
    if (casework.spin) casework.spin.rotation.z = phase.value * 2
    expose(e.tick)
    // Optional label projection for offline supervised captures and validation.
    // The RGB detector never receives the scene or this projection.
    if (canvas.dataset.labels === 'yes') {
      return (x, y, z = 0) => {
        const p = new V(x, y, z).add(group.position).project(camera)
        const scale = 0.5 / (0.993 - 0.00225 * (p.x ** 2 + p.y ** 2))
        return [(0.5 + scale * p.x) * canvas.width, (0.5 - scale * p.y) * canvas.height]
      }
    }
    // Let the new rig acquire the shared shader programs before releasing the old one.
    if (previous && previous !== group) disposeGroup(previous)
  }
}
