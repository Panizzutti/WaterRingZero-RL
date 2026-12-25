import * as T from './three.module.min.js'

// One fixed panel for all cycles and cameras. Store height and haze in
// material coordinates, not viewport pixels. Mipmaps keep hairlines stable.
let map
function relief() {
  if (map) return map
  const c = document.createElement('canvas')
  c.width = 1600
  c.height = 1340
  const g = c.getContext('2d', { alpha: false })
  g.fillStyle = 'black'
  g.fillRect(0, 0, c.width, c.height)
  g.scale(10, 10)
  let state = 746610
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  g.globalCompositeOperation = 'lighter'
  g.lineCap = 'round'
  function nick(x, y, angle, length, bow, width, a) {
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    const edge = g.createLinearGradient(-length / 2, 0, length / 2, 0)
    for (const [k, v] of [
      [0, 0],
      [0.18, 0.54],
      [0.46, 1],
      [0.7, 0.45],
      [0.8, 0.67],
      [1, 0],
    ])
      edge.addColorStop(k, 'rgba(255,60,0,' + a * v + ')')
    g.strokeStyle = edge
    g.lineWidth = width
    g.beginPath()
    g.moveTo(-length / 2, 0)
    g.quadraticCurveTo(0, bow, length / 2, 0)
    g.stroke()
    g.restore()
  }
  // Wispy wiping arcs and occasional small bundles of parallel abrasions.
  for (let i = 0; i < 165; i++) {
    const x = 8 + rand() * 144,
      y = 2 + rand() * 129
    const a = rand() * Math.PI,
      l = 1 + rand() ** 3 * 16
    const strength = (Math.abs(x - 80) > 40 ? 0.68 : 0.32) * (0.25 + 0.75 * rand())
    nick(x, y, a, l, (rand() - 0.5) * l * 0.26, 0.08 + 0.14 * rand(), strength)
  }
  for (const [x, y, a, l, b] of [
    [22, 91, 0.58, 20, 1.4],
    [137, 76, -0.28, 14, 0.43],
    [118, 24, 0.7, 12, -0.2],
    [32, 42, -0.33, 9, 0.5],
    [64, 117, -0.75, 9, 0.35],
    [109, 99, 0.9, 7, 0.3],
    [19, 19, 0.25, 6, 0.1],
  ]) {
    nick(x, y, a, l, b, 0.225, 0.95)
    for (let i = 0; i < 11; i++)
      nick(
        x + rand() * 3 - 1.5,
        y + rand() * 2 - 1,
        a + 0.12 * (rand() - 0.5),
        l * (0.2 + 0.65 * rand()),
        b * rand(),
        0.105,
        0.14 + rand() * 0.32,
      )
  }
  // Small pits, plus rub marks around the mouth and bottom corners.
  for (let i = 0; i < 460; i++) {
    g.fillStyle = 'rgba(255,125,0,' + (0.1 + 0.65 * rand()) + ')'
    g.beginPath()
    g.arc(8 + rand() * 144, rand() * 130, 0.035 + 0.16 * rand() ** 5, 0, Math.PI * 2)
    g.fill()
  }
  for (let i = 0; i < 100; i++) {
    const x = rand() < 0.5 ? 11 + rand() * 11 : 138 + rand() * 11,
      y = rand() * 131
    const r = 1 + rand() * 5
    const smear = g.createRadialGradient(x, y, 0, x, y, r)
    smear.addColorStop(0, 'rgba(0,255,0,.24)')
    smear.addColorStop(1, 'rgba(0,255,0,0)')
    g.fillStyle = smear
    g.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  map = new T.CanvasTexture(c)
  map.flipY = false
  map.anisotropy = 4
  return map
}
export function finishPanel(material) {
  const wear = relief()
  material.onBeforeCompile = (s) => {
    s.uniforms.abrasion = { value: wear }
    s.vertexShader =
      'varying vec3 panelP;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n panelP=position;')
    s.fragmentShader =
      'varying vec3 panelP; uniform sampler2D abrasion;\n' +
      s.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        vec2 px=panelP.xy;
        vec2 coord=px/vec2(160.,134.);
        vec2 marks=texture2D(abrasion,coord).rg;
        vec2 slope=vec2(dFdx(marks.r),dFdy(marks.r));
        vec2 bow=(px-vec2(80.,60.))*.00067+.005*sin(px.yx*.125+cos(px.xy*.09))+.0015*sin(px*2.);
        normal=normalize(normal+vec3(bow+.21*slope,0.));
        roughnessFactor=clamp(roughnessFactor+.52*marks.r+.24*marks.g,.009,.68);
      `,
        )
        .replace(
          '#include <transmission_fragment>',
          `
        #include <transmission_fragment>
        // Scatter on the abraded facets, modulated by view and illumination.
        vec3 ledge=normalize(normal+vec3(.46*slope,0.));
        vec3 glint=getIBLRadiance(normalize(vViewPosition),ledge,.19);
        vec3 scatter=.24*reflectedLight.indirectDiffuse+.34*min(glint,vec3(2.));
        totalDiffuse=mix(totalDiffuse,scatter,clamp(.65*marks.r+.1*marks.g,0.,.75));
      `,
        )
  }
}

// Air adhering to the inside of the front panel. One batch of spherical
// caps, fixed in tank space and entirely separate from the moving headspace.
export function attachedAir(group, d) {
  const anchors = [
    [19, 106],
    [20, 104],
    [127, 90],
    [142, 75],
    [24, 54],
    [114, 20],
    [45, 86],
    [65, 33],
    [134, 47],
    [37, 117],
    [129, 117],
    [88, 70],
    [18, 26],
    [69, 116],
  ]
  const caps = []
  let seed = 903
  const rand = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  for (const [x, y] of anchors) {
    const count = 1 + Math.floor(rand() * 5)
    for (let i = 0; i < count; i++) {
      const radius = i === 0 ? 0.34 + rand() * 0.45 : 0.13 + rand() * 0.23
      caps.push([x + (i ? rand() * 7 - 3.5 : 0), y + (i ? rand() * 8 - 4 : 0), radius])
    }
  }
  const mat = new T.MeshPhysicalMaterial({
    transparent: true,
    depthWrite: false,
    roughness: 0.08,
    metalness: 0.85,
    envMapIntensity: 1.55,
  })
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float mu=abs(dot(normal,normalize(vViewPosition)));
      float rim=1.-smoothstep(.48,.83,mu);
      float glint=pow(max(0.,dot(normal,normalize(vec3(-.44,.58,.68)))),18.);
      outgoingLight=outgoingLight*.48+vec3(1.7*glint+.014);
      diffuseColor.a=clamp(.06+.62*rim+.78*glint,0.,.9);
      #include <opaque_fragment>
    `,
    )
  }
  const bubbles = new T.InstancedMesh(new T.SphereGeometry(1, 16, 10), mat, caps.length)
  const m = new T.Matrix4()
  for (const [i, [x, y, r]] of caps.entries())
    bubbles.setMatrixAt(i, m.makeScale(r, r * 0.98, r * 0.74).setPosition(x, y, d - 0.74 * r))
  bubbles.name = 'adhered-air'
  group.add(bubbles)
}
