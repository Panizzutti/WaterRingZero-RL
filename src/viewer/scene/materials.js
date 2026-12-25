import * as T from './three.module.min.js'

// All scene dimensions, including the optical path through the water, are in mm.
export function studio(renderer, scene) {
  const key = new T.DirectionalLight(0xfff0de, 1.54)
  key.target.position.set(80, 40, 0)
  key.position.set(-212, 379, 340)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  Object.assign(key.shadow.camera, {
    left: -162,
    right: 162,
    bottom: -150,
    top: 150,
    near: 200,
    far: 880,
  })
  key.shadow.normalBias = 0.095
  key.shadow.bias = -0.00015
  key.shadow.radius = 1.95
  scene.add(key, key.target)
  const fill = new T.DirectionalLight(0xa6dbff, 0.34)
  fill.position.set(230, 23, -60)
  scene.add(fill)
}

// Procedural wood follows the solid through bevels, including its end grain.
export function timber(base, table = false) {
  const m = new T.MeshStandardMaterial({ color: base, roughness: table ? 0.7 : 0.4 })
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 woodP;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n woodP=position;')
    s.fragmentShader =
      `varying vec3 woodP;
    float hashWood(vec2 p){return fract(sin(dot(mod(p,1000.),vec2(12.99,76.37)))*43758.546);}
    float noiseWood(vec2 p){
      vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);
      return mix(mix(hashWood(i),hashWood(i+vec2(1,0)),u.x),mix(hashWood(i+vec2(0,1)),hashWood(i+vec2(1,1)),u.x),u.y);
    }
    ` +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec3 p=woodP;
      float v=p.y+.08*p.z+1.9*sin(.032*p.x+.02*p.y)+noiseWood(vec2(p.x*.035,p.y*.16));
      float u=length(vec2(v*1.14, p.z-39.)) + 2.4*noiseWood(vec2(p.x*.013,v*.085));
      float grain=noiseWood(vec2(p.x*.038,u*3.));
      float fiber=noiseWood(vec2(p.x*.25,v*4.));
      float pores=pow(.5+.5*sin(u*3.8+grain*1.5),12.);
      diffuseColor.rgb*=vec3(.69+.40*grain+.25*fiber-.27*pores+.18*sin(u*.23));
    `,
      )
  }
  return m
}

// Project equal-energy rays through the simulated free surface. The two
// incident directions approximate a wide overhead strip. Snell refraction
// concentrates the rays in moving bands across the submerged back plate.
export function tankBack(e) {
  const width = 96,
    height = 48
  const pixels = new Uint8Array(width * height)
  const rays = new Float32Array(width * height)
  const map = new T.DataTexture(pixels, width, height, T.RedFormat)
  map.minFilter = map.magFilter = T.LinearFilter
  const halfWidth = Math.max(...e.layout.points.map(([x]) => x)) - 80,
    H = e.layout.height
  function illuminate({ heights, span, x, y }) {
    rays.fill(0)
    const step = span / 64
    for (let i = 0; i < 384; i++) {
      const u = (i + 0.5) / 6,
        j = Math.floor(u),
        f = u - j
      const slope = (k) => (heights[Math.max(0, k - 1)] - heights[Math.min(64, k + 1)]) / (2 * step)
      const normal = Math.atan(slope(j) * (1 - f) + slope(j + 1) * f)
      const start = ((x + u * step - 80 + halfWidth) * width) / (2 * halfWidth)
      for (const angle of [0.1, 0.18]) {
        const theta = normal + Math.asin(Math.sin(angle - normal) / 1.333)
        const drift = (Math.tan(theta) * width) / (2 * halfWidth)
        for (let k = 0; k < height; k++) {
          const depth = y - ((k + 0.5) / height) * H
          if (depth < 0) continue
          const xx = start + depth * drift
          const ix = Math.floor(xx)
          if (ix < 0 || ix >= width - 1) continue
          const off = k * width + ix
          rays[off] += 1 - (xx - ix)
          rays[off + 1] += xx - ix
        }
      }
    }
    for (let i = 0; i < pixels.length; i++) pixels[i] = Math.min(255, rays[i] * 13)
    map.needsUpdate = true
  }
  const m = new T.MeshStandardMaterial({ color: 0x79bbca, roughness: 0.5 })
  m.addEventListener('dispose', () => map.dispose())
  m.onBeforeCompile = (s) => {
    s.uniforms.flux = { value: map }
    s.uniforms.bounds = { value: new T.Vector2(halfWidth, H * 0.5) }
    s.vertexShader =
      'varying vec3 tray;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n tray=position;')
    s.fragmentShader =
      'varying vec3 tray; uniform sampler2D flux; uniform vec2 bounds;\n' +
      s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec2 uv=tray.xy/vec2(2.*bounds.x,2.*bounds.y)+vec2(.5-40./bounds.x,0.);
      float intensity=texture2D(flux,uv).r;
      vec2 d=abs(tray.xy-vec2(80.,bounds.y))-bounds+8.;
      float edge=max(0.,8.-length(max(d,vec2(0.)))-min(0.,max(d.x,d.y)));
      float shading=1.-.52*exp(-edge*.27)-.22*exp(-edge*.065);
      float textureNoise=fract(52.982*fract(dot(tray.xy,vec2(.34578,.6864))));
      diffuseColor.rgb*=shading*(.44+.0033*tray.y+.20*intensity+.027*textureNoise);
    `,
      )
  }
  return { material: m, illuminate }
}

// Orange peel in the lacquer, flow lines and fine tool marks in mould space.
export function mould(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 localP;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlocalP=position;')
    s.fragmentShader =
      `varying vec3 localP;
    float grain(vec2 p){
      vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      a+=dot(a,a.yzx+33.33);
      return fract((a.x+a.y)*a.z);
    }
    float mottling(vec2 p){
      vec2 i=floor(p),u=fract(p);
      u=u*u*(3.-2.*u);
      return mix(mix(grain(i),grain(i+vec2(1,0)),u.x),mix(grain(i+vec2(0,1)),grain(i+vec2(1,1)),u.x),u.y);
    }
   ` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
     vec2 mp=localP.xy+.4*localP.z;
     float grit=mottling(mp*3.5)-.5;
     float ageing=mottling(mp*.13)-.5;
     float tool=pow(mottling(vec2(mp.x*.12,mp.y*2.+mp.x*.64)),26.);
     diffuseColor.rgb*=1.+.065*grit+.053*ageing+.2*tool;
   `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
     roughnessFactor=clamp(roughnessFactor+.1*ageing+.08*grit+.23*tool,.1,.9);
   `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
     normal=normalize(normal+vec3(.009*grit,.012*(mottling(mp*2.7)-.5)+.012*tool,0.));
   `,
        )
  }
  return m
}

// Surface oxidation, pits and grinding marks stay attached to each rigid body.
// Use separate local origins on the two castings so their wear never mirrors.
export function brushed(color, roughness) {
  const metal = new T.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.78,
    envMapIntensity: 1.21,
  })
  metal.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 millP;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      millP=position+vec3(sign(determinant(mat3(modelMatrix)))*38.4,0.,0.);`,
      )
    s.fragmentShader =
      `varying vec3 millP;
    float hashS(vec2 p){
       vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
       a+=dot(a,a.yzx+33.33);
       return fract((a.x+a.y)*a.z);
    }
    float stain(vec2 p){
       vec2 i=floor(p),u=fract(p);
       u=u*u*(3.-2.*u);
       return mix(mix(hashS(i),hashS(i+vec2(1,0)),u.x),mix(hashS(i+vec2(0,1)),hashS(i+vec2(1)),u.x),u.y);
    }\n` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
    vec2 patchP=millP.xy+vec2(.39,.65)*millP.z;
    float clouds=stain(.128*patchP);
    float spots=stain(patchP*.54);
    float pore=stain(patchP*1.77);
    float grit=hashS(floor(patchP*3.1));
    float corrosion=clouds*.32+spots*.25+pore*.23+grit*.20;
    float stainMask=smoothstep(.587,.726,corrosion);
    float pits=smoothstep(.654,.795,corrosion);
    vec2 track=vec2(.15*patchP.x,4.7*(patchP.y+patchP.x*.17));
    float stria=(hashS(floor(track))-.5)*min(1.,1./max(.1,fwidth(track.y)));
    float scuff=smoothstep(.77,.958,stain(vec2(patchP.x*.16,patchP.y*2.47-patchP.x*1.8)))*clouds;
    diffuseColor.rgb*=1.08+stria*.14-.19*spots-.12*grit-.18*scuff;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.136,.068,.036)*(.35+spots),stainMask*.18);
    diffuseColor.rgb*=1.-pits*.17;
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor+.117*stria+.15*(clouds-.5)+.1*(grit-.5)+.38*stainMask-.13*scuff,.095,.85);
    `,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `#include <metalnessmap_fragment>
    metalnessFactor*=1.-.78*stainMask;
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
    normal=normalize(normal+vec3((pore-.5)*(.027+.042*pits),stria*.05+(grit-.5)*(.018+.17*stainMask)+.04*scuff,0.));
    `,
        )
  }
  return metal
}
