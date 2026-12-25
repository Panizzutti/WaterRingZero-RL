// Inputs are 144 x 144 RGBA camera crops. No game state, poses, or ring counts.
export function cpuMaps(layers) {
  const rgb = new Float32Array(144 * 144 * 3)
  const stages = layers.map(({ k, stride, n, w, b }) => {
    const weights = Float32Array.from(w)
    const bias = Float32Array.from(b)
    const out = new Float32Array(72 * 72 * n)
    const pad = k === 1 ? 0 : 1
    const width = 72 * stride
    const channels = w.length / (n * k * k)
    return (src) => {
      for (let y = 0, o = 0; y < 72; y++) {
        for (let x = 0; x < 72; x++, o += n) {
          for (let i = 0; i < n; i++) out[o + i] = bias[i]
          for (let dy = 0; dy < k; dy++) {
            const row = y * stride + dy - pad
            if (row < 0 || row >= width) continue
            const left = x * stride - pad
            const a = Math.max(0, -left),
              b = Math.min(k, width - left)
            let j = (dy * k + a) * channels * n
            const base = (row * width + left) * channels
            for (let c = a * channels; c < b * channels; c++) {
              const val = src[base + c]
              if (val === 0) {
                j += n
                continue
              }
              for (let i = 0; i < n; i++) out[o + i] += val * weights[j++]
            }
          }
        }
      }
      if (n !== 2) for (let i = 0; i < out.length; i++) if (out[i] < 0) out[i] = 0
      return out
    }
  })
  return (pixels) => {
    for (let i = 0, j = 0; i < pixels.length; i += 4) {
      rgb[j++] = pixels[i] / 127.5 - 1
      rgb[j++] = pixels[i + 1] / 127.5 - 1
      rgb[j++] = pixels[i + 2] / 127.5 - 1
    }
    return stages.reduce((a, layer) => layer(a), rgb)
  }
}
export function peaks(map) {
  const found = [[], []]
  for (let i = 0; i < map.length; i++) {
    if (map[i] <= 0) continue
    const x = (i >> 1) % 72,
      y = Math.floor(i / 144)
    let peak = true
    for (let v = Math.max(0, y - 1); v <= Math.min(71, y + 1); v++)
      for (let u = Math.max(0, x - 1); u <= Math.min(71, x + 1); u++)
        if (map[2 * (v * 72 + u) + (i & 1)] > map[i]) peak = false
    if (peak) found[i & 1].push([x * 2 + 1, y * 2 + 1])
  }
  return { rings: found[0], pegs: found[1] }
}

// A specular streak can look like a spike tip. Check for a narrow,
// warm, continuous shaft under each candidate using just the camera crop.
export function locate(map, pixels) {
  const found = peaks(map)
  const color = (x, y) => {
    const i = 4 * (y * 144 + x)
    return [pixels[i], pixels[i + 1], pixels[i + 2]]
  }
  found.pegs = found.pegs.filter(([x, y]) => {
    if (y < 8 || y > 128 || x < 6 || x > 137) return false
    // A real moulded peg has a straight centreline and warmer ridges
    // than the curved white highlights on the acrylic.
    let support = 0
    for (let j = x - 2; j <= x + 2; j++) {
      let shaft = 0
      for (let i = 2; i <= 20 && y + i < 144; i++) {
        const [r, g, b] = color(j, y + i)
        const left = color(j - 3, y + i),
          right = color(j + 3, y + i)
        if (r > 105 && r > b - 13 && r > (left[0] + right[0]) / 2 + 18 && g > 98) shaft++
      }
      support = Math.max(support, shaft)
    }
    return support >= 8
  })
  // Reject blue-grey shadows that have no colored rim.
  found.rings = found.rings.filter(([x, y]) => {
    let chroma = 0
    for (let j = Math.max(0, y - 5); j <= Math.min(143, y + 5); j++) {
      for (let i = Math.max(0, x - 5); i <= Math.min(143, x + 5); i++) {
        const [r, g, b] = color(i, j)
        if (r > g + 21 || r > b + 15 || g > b + 12 || b > g + 24) chroma++
      }
    }
    return chroma >= 2
  })
  return found
}
if (typeof self !== 'undefined' && typeof document === 'undefined') {
  const layers = await (await fetch('./detector.json')).json()
  const cpu = cpuMaps(layers)
  let run = cpu
  let checked = false
  self.onmessage = async ({ data }) => {
    if (!checked) {
      checked = true
      try {
        const { gpuMaps } = await import('./vision-gl.js')
        const accelerated = gpuMaps(layers)
        accelerated(data)
        cpu(data)
        const begin = performance.now()
        const baseline = cpu(data)
        const split = performance.now()
        let candidate,
          fastest = Infinity
        for (let i = 0; i < 4; i++) {
          const t = performance.now()
          candidate = accelerated(data)
          fastest = Math.min(fastest, performance.now() - t)
        }
        if (fastest < split - begin && candidate.every((x, i) => Math.abs(x - baseline[i]) < 0.02))
          run = accelerated
      } catch {
        /* WebGL2 and floating-point attachments are optional. */
      }
    }
    const start = performance.now()
    let map
    try {
      map = run(data)
    } catch {
      run = cpu
      map = cpu(data)
    }
    self.postMessage({
      ...locate(map, data),
      ms: performance.now() - start,
      backend: run === cpu ? 'CPU' : 'WebGL',
    })
  }
  self.postMessage({ ready: true })
}
