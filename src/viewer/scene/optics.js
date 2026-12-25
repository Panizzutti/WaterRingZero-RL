import * as T from './three.module.min.js'

// Resolve the actual scene colour and depth together. The clear face does
// not write depth, so the water chamber occludes light behind the window.
export function optics(renderer, scene, camera) {
  const film = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: 4,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  const post = new T.Scene()
  const u = {
    rgb: { value: film.texture },
    depthMap: { value: film.depthTexture },
    px: { value: new T.Vector2() },
    clip: { value: new T.Vector2(camera.near, camera.far) },
    sensor: { value: new T.Vector2() },
    time: { value: 0 },
    focusDepth: { value: 0 },
  }
  const screen = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
    varying vec2 v;
    uniform sampler2D rgb,depthMap;
    uniform vec2 px,clip,sensor;
    uniform float time,focusDepth;
    float noise(vec2 p){
      vec3 n=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      n+=dot(n,n.yzx+33.33);
      return fract((n.x+n.y)*n.z);
    }
    float depth(vec2 uv){
      return clip.x*clip.y/(clip.y-texture2D(depthMap,uv).r*(clip.y-clip.x));
    }
    uniform sampler2D cavities;
    float filteredAO(vec2 uv, float z){
      vec2 tap=px*1.45;
      vec2 sum=vec2(0.);
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
        vec2 q=uv+vec2(float(i),float(j))*tap;
        vec2 sampleAO=texture2D(cavities,q).rg;
        float w=1./(1.+abs(sampleAO.y-z)*.6);
        sum+=w*vec2(sampleAO.x,1.);
      }
      return sum.x/max(.00001,sum.y);
    }
    void main(){
      vec2 p=v-.5;
      float radius=dot(p,p);
      vec2 uv=.5+p*(.993-.009*radius);
      float z=depth(uv);
      float k=noise(gl_FragCoord.xy);
      vec2 delta=p*px*(.48+radius);
      vec3 center=texture2D(rgb,uv).rgb;
      vec3 fringing=vec3(texture2D(rgb,uv+delta).r,center.g,texture2D(rgb,uv-delta).b);
      vec3 nearby=texture2D(rgb,uv+px*vec2(.64,.64)).rgb
                 +texture2D(rgb,uv+px*vec2(-.64,.64)).rgb
                 +texture2D(rgb,uv+px*vec2(.64,-.64)).rgb
                 +texture2D(rgb,uv-px*.64).rgb;
      vec3 col=mix(fringing,.25*nearby,.19+.35*radius);
      // Near the far lip of the bench a shallow viewing angle makes the
      // depth estimator see the plane as its own occluder. Fade beyond focus.
      float occlusion=mix(filteredAO(uv,z),1.,smoothstep(75.,340.,z-focusDepth));
      col*=occlusion*(1.-.49*radius)*vec3(1.05,.99,.96);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      float grain=noise(gl_FragCoord.xy+time)-.5;
      gl_FragColor.rgb+=grain*.018+(k-.5)*.004;
    }`,
    }),
  )
  screen.frustumCulled = false
  post.add(screen)
  const cavities = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  })
  u.cavities = { value: cavities.texture }
  const shadowPass = new T.Scene()
  const shadowQuad = new T.Mesh(
    screen.geometry,
    new T.ShaderMaterial({
      uniforms: { depthMap: u.depthMap, clip: u.clip, sensor: u.sensor },
      vertexShader: screen.material.vertexShader,
      fragmentShader: `
    varying vec2 v;
    uniform sampler2D depthMap;
    uniform vec2 clip,sensor;
    float depth(vec2 uv){
      return clip.x*clip.y/(clip.y-texture2D(depthMap,uv).r*(clip.y-clip.x));
    }
    // Estimate obscurance within 11 mm, using depth in camera space.
    float cavity(vec2 uv,float z,float seed){
      if(z>=clip.y*.98)return 1.;
      vec2 m=vec2(cos(seed),sin(seed));
      float ao=0.;
      for(int i=0;i<16;i++){
        float r=.32+.45*float(i);
        vec2 d=m*r;
        float dz=z-depth(uv+d/(sensor*z));
        float inv=inversesqrt(dot(d,d)+dz*dz+.01);
        float amount=max(0.,(dz-.22)*inv-.09);
        ao+=amount*max(0.,1.-(.0038*(dot(d,d)+dz*dz)));
        m=mat2(-.73737,.67549,-.67549,-.73737)*m;
      }
      return exp(-ao*.234);
    }

    void main(){
      float z=depth(v);
      float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      gl_FragColor=vec4(cavity(v,z,seed*6.283185),z,0.,1.);
    }`,
    }),
  )
  shadowQuad.frustumCulled = false
  shadowPass.add(shadowQuad)
  const size = new T.Vector2()
  return (tick) => {
    renderer.getDrawingBufferSize(size)
    if (film.width !== size.x || film.height !== size.y) {
      film.setSize(size.x, size.y)
      // Occlusion is low-frequency. Limit only this auxiliary buffer, keeping
      // the film, transmitted light, depth and final resolve at full resolution.
      const aoScale = Math.min(0.75, 970 / Math.max(size.x, size.y))
      cavities.setSize(Math.ceil(size.x * aoScale), Math.ceil(size.y * aoScale))
      u.px.value.set(1 / size.x, 1 / size.y)
      const h = 2 * Math.tan((camera.fov * Math.PI) / 360)
      u.sensor.value.set(h * camera.aspect, h)
    }
    u.focusDepth.value = camera.position.z
    u.time.value = tick % 71
    renderer.setRenderTarget(film)
    renderer.render(scene, camera)
    renderer.setRenderTarget(cavities)
    renderer.render(shadowPass, camera)
    renderer.setRenderTarget(null)
    renderer.render(post, camera)
  }
}
