// Fixed lens calibration for a 200 mm square crop. Draw predictions on the
// exact frame examined by the detector, even on slower devices.
export function inspectCamera(camera) {
  const panel = document.getElementById('detections')
  const ctx = panel.getContext('2d')
  const crop = document.createElement('canvas')
  crop.width = crop.height = 144
  const rgb = crop.getContext('2d', { willReadFrequently: true })
  const frame = document.createElement('canvas')
  frame.width = panel.width
  frame.height = panel.height
  const capture = frame.getContext('2d')
  const size = (frame.height * 200) / (2 * 505 * Math.tan((31 * Math.PI) / 360))
  const left = (frame.width - size) / 2,
    top = frame.height / 2 - size * 0.6
  const worker = new Worker('/scene/vision-worker.js', { type: 'module' })
  const status = document.getElementById('detectorStatus')
  let ready = false,
    started = 0
  worker.onerror = () => {
    status.textContent = 'Detector unavailable'
  }
  worker.onmessage = ({ data }) => {
    ready = true
    if (data.ready) return
    ctx.drawImage(frame, 0, 0)
    for (const [points, color, radius] of [
      [data.rings, '#65f4c3', 5.5],
      [data.pegs, '#ffce67', 3],
    ]) {
      for (const [u, v] of points) {
        const x = left + (u * size) / 144,
          y = top + (v * size) / 144
        ctx.beginPath()
        ctx.arc(x, y, (radius * size) / 144, 0, 2 * Math.PI)
        ctx.lineWidth = 4
        ctx.strokeStyle = '#0a1a22aa'
        ctx.stroke()
        ctx.lineWidth = 2
        ctx.strokeStyle = color
        ctx.stroke()
      }
    }
    status.textContent = data.backend + ' · ' + Math.round(data.ms) + ' ms'
    document.getElementById('seenRings').textContent =
      data.rings.length + (data.rings.length === 1 ? ' ring' : ' rings')
    document.getElementById('seenPegs').textContent =
      data.pegs.length + (data.pegs.length === 1 ? ' peg tip' : ' peg tips')
    panel.dispatchEvent(new CustomEvent('detections', { detail: { ...data, capturedAt: started } }))
  }
  return () => {
    const now = performance.now()
    if (!ready || now - started < 65) return
    ready = false
    started = now
    capture.drawImage(camera, 0, 0, frame.width, frame.height)
    rgb.drawImage(frame, left, top, size, size, 0, 0, 144, 144)
    const pixels = rgb.getImageData(0, 0, 144, 144).data
    worker.postMessage(pixels, [pixels.buffer])
  }
}
