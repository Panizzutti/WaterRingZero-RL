// Execute a small image-to-heatmap CNN in a worker. Each RGBA texel holds
// four channels. Blocks of four are adjacent tiles in the same texture.
export function gpuMaps(layers) {
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2', { antialias: false })
  if (!gl?.getExtension('EXT_color_buffer_float')) throw Error('Float buffers unavailable')
  const shader = (type, src) => {
    const s = gl.createShader(type)
    gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s))
    return s
  }
  const vertex = shader(
    gl.VERTEX_SHADER,
    'void main(){ gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.); }',
  )
  function texture(w, h, bytes = null, format = gl.RGBA32F) {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      format,
      w,
      h,
      0,
      gl.RGBA,
      bytes instanceof Uint8Array ? gl.UNSIGNED_BYTE : gl.FLOAT,
      bytes,
    )
    return t
  }
  const input = texture(144, 144, new Uint8Array(144 * 144 * 4), gl.RGBA8)
  let src = input
  const passes = layers.map(({ k, n, w, b, stride }, index) => {
    const cin = w.length / (k * k * n),
      groups = Math.ceil(cin / 4),
      blocks = Math.ceil(n / 4)
    const span = k * k * groups * 4 + 1,
      values = new Float32Array(span * blocks * 4)
    for (let o = 0; o < n; o++) {
      const row = Math.floor(o / 4) * span * 4 + (o % 4)
      values[row] = b[o]
      for (let j = 0; j < k * k; j++)
        for (let c = 0; c < cin; c++)
          values[row + 4 * (1 + j * groups * 4 + c)] = w[(j * cin + c) * n + o]
    }
    const weights = texture(span, blocks, values)
    const dst = texture(72 * blocks, 72)
    const target = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('FBO unsupported')
    const program = gl.createProgram()
    gl.attachShader(program, vertex)
    const fragment = `
      uniform highp sampler2D x;
      uniform highp sampler2D weights;
      out vec4 result;
      void main(){
        ivec2 pixel=ivec2(gl_FragCoord.xy);
        int group=pixel.x/72;
        ivec2 pos=ivec2(pixel.x%72,pixel.y)*${stride}-${k === 1 ? 0 : 1};
        vec4 sum=texelFetch(weights,ivec2(0,group),0);
        for(int j=0;j<${k * k};j++){
          ivec2 q=pos+ivec2(j%${k},j/${k});
          if(any(lessThan(q,ivec2(0)))||any(greaterThanEqual(q,ivec2(${stride * 72}))))continue;
          for(int g=0;g<${groups};g++){
            vec4 value=texelFetch(x,q+ivec2(g*72,0),0)${index === 0 ? '*2.-1.' : ''};
            int base=1+4*(j*${groups}+g);
            for(int c=0;c<4;c++)sum+=value[c]*texelFetch(weights,ivec2(base+c,group),0);
          }
        }
        result=${n === 2 ? 'sum' : 'max(vec4(0.),sum)'};
      }`
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment))
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    gl.uniform1i(gl.getUniformLocation(program, 'x'), 0)
    gl.uniform1i(gl.getUniformLocation(program, 'weights'), 1)
    const source = src
    src = dst
    return () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target)
      gl.viewport(0, 0, 72 * blocks, 72)
      gl.useProgram(program)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, source)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, weights)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
  })
  const output = new Float32Array(72 * 72 * 4),
    result = new Float32Array(72 * 72 * 2)
  return (pixels) => {
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, input)
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      0,
      144,
      144,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    )
    for (const pass of passes) pass()
    gl.readPixels(0, 0, 72, 72, gl.RGBA, gl.FLOAT, output)
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw Error('GPU readback failed')
    for (let j = 0; j < result.length; j += 2) {
      result[j] = output[2 * j]
      result[j + 1] = output[2 * j + 1]
    }
    return result
  }
}
