import * as T from './three.module.min.js'
import { rounded, slab } from './housing.js'
import { HDRLoader } from './HDRLoader.js'

// University Workshop HDRI (CC0), https://polyhaven.com/a/university_workshop
export async function workshop(scene) {
  const url = (file) => new URL(file, import.meta.url).href
  const hdr = await new HDRLoader().loadAsync(url('studio.hdr'))
  hdr.mapping = T.EquirectangularReflectionMapping
  scene.environment = hdr
  scene.background = hdr
  scene.backgroundBlurriness = 0.048
  scene.backgroundIntensity = 0.94
  scene.environmentIntensity = 0.65
  scene.backgroundRotation.y = scene.environmentRotation.y = 5.855
  // A low non-slip pad keeps the case off the bare laminate.
  const pad = new T.Group()
  scene.add(pad)
  const rubber = new T.MeshStandardMaterial({ color: 0x303940, roughness: 0.82 })
  const layer = slab(pad, rounded(-100, -44, 200, 88, 7), 0, 5.5, 0.75, rubber)
  layer.rotation.x = -Math.PI / 2
  layer.castShadow = false
  const desk = new T.Mesh(
    new T.PlaneGeometry(1900, 1450),
    new T.MeshStandardMaterial({ roughness: 0.46, color: 0x939fa7 }),
  )
  desk.userData.pad = pad
  desk.position.set(80, 0, -180)
  desk.rotation.x = -Math.PI / 2
  desk.receiveShadow = true
  // The bench, including its fine stipple, stays fixed as the toy recoils.
  desk.material.onBeforeCompile = (shader) => {
    shader.uniforms.distant = { value: scene.background }
    shader.vertexShader =
      'varying vec3 bench; varying vec4 projected;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      projected = gl_Position;
      bench = (modelMatrix * vec4(transformed, 1.)).xyz;`,
      )
    // A broad source softens the shadows on the bench. Fade at the
    // shadow camera boundary so the forearms never cast a square cutoff.
    const deskLight = T.ShaderChunk.lights_fragment_begin
      .replace(
        'directionalLightShadow.shadowIntensity,',
        `directionalLightShadow.shadowIntensity *
        .56 * (1.-smoothstep(.34,.495,max(abs(vDirectionalShadowCoord[i].x-.5),
                                             abs(vDirectionalShadowCoord[i].y-.5)))),`,
      )
      .replace('directionalLightShadow.shadowRadius,', '9.,')
    shader.fragmentShader =
      `varying vec3 bench; varying vec4 projected;
      uniform sampler2D distant;
    ` +
      shader.fragmentShader
        .replace('#include <lights_fragment_begin>', deskLight)
        .replace(
          '#include <map_fragment>',
          `
      vec2 speck=floor(bench.xz*2.7);
      float grain=fract(52.982*fract(dot(speck,vec2(.06711056,.00583715))));
      diffuseColor.rgb*=1.+.085*(grain-.5)*(1.-smoothstep(70.,350.,abs(bench.z)));
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec2 p = abs(bench.xz - vec2(80., 2.));
      vec2 rim = max(p - vec2(100., 44.), vec2(0.));
      float contact = exp(-length(rim)*.13);
      vec2 wrist = (p - vec2(165., 55.))/vec2(65., 85.);
      outgoingLight *= (1.-.86*contact)*(1.-.52*exp(-dot(wrist,wrist)));
      // In this fixed frontal shot, integrate the far lip against the same
      // defocused room as the background, including in the transmission pass.
      if(bench.z < -440.) {
        vec2 st = .5 + .5 * projected.xy / projected.w;
        outgoingLight = mix(outgoingLight, texture2D(distant, st).rgb,
                             smoothstep(440., 842., -bench.z));
      }
      #include <opaque_fragment>
    `,
        )
  }
  scene.add(desk)
  return desk
}

// Integrate a circular aperture into the distant field once per lens aspect.
// Lighting still uses the original full-dynamic-range spherical radiance.
export function focus(renderer, scene, camera) {
  const target = new T.WebGLRenderTarget(768, 512, { type: T.HalfFloatType, depthBuffer: false })
  const aperture = new T.Scene()
  const plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: {
        radiance: { value: scene.environment },
        rot: { value: scene.backgroundRotation.y },
        aspect: { value: 1 },
      },
      vertexShader: 'varying vec2 p;void main(){p=position.xy;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 p;uniform sampler2D radiance;uniform float rot;uniform float aspect;
   void main(){
    vec3 col=vec3(0.);
    vec2 samplePoint=vec2(.2773*aspect,.2773)*p;
    // The bench is below the panorama capture height.
    samplePoint.y-=.107;
    vec2 v=vec2(1.,0.);
    for(int i=0;i<96;i++){
      vec3 ray=normalize(vec3(samplePoint+.0019*sqrt(float(i)+.5)*v,-1.));
      vec2 uv=vec2((atan(ray.z,ray.x)+rot)*.15915494+.5,asin(ray.y)*.31830989+.5);
      vec3 incident=texture2D(radiance,vec2(fract(uv.x),uv.y)).rgb;
      col+=incident/(1.+.27*max(incident.r,max(incident.g,incident.b)));
      v=mat2(-.73737,.67549,-.67549,-.73737)*v;
    }
    gl_FragColor=vec4(col*vec3(.69,.94,1.22)*(.34/96.),1.);
   }`,
    }),
  )
  plane.frustumCulled = false
  aperture.add(plane)
  return () => {
    plane.material.uniforms.aspect.value = camera.aspect
    renderer.setRenderTarget(target)
    renderer.render(aperture, camera)
    renderer.setRenderTarget(null)
    scene.background = target.texture
    scene.backgroundIntensity = 1
  }
}
