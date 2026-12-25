// Play recorded effects only for presses present in the buffered game stream.
// All timing is relative to simulation ticks. There is no autonomous soundtrack.
export function sounds(toggle) {
  let context,
    master,
    clips,
    pending,
    lastSeed,
    lastPress = -1
  const names = ['motor', 'switch', 'water']
  const playing = new Set()
  function clear() {
    for (const node of playing) node.stop()
    playing.clear()
  }
  async function load() {
    const data = await Promise.all(
      names.map(async (name) => {
        const response = await fetch(new URL(name + '.wav', import.meta.url))
        if (!response.ok) throw Error('Missing effect ' + name)
        return context.decodeAudioData(await response.arrayBuffer())
      }),
    )
    clips = Object.fromEntries(names.map((name, i) => [name, data[i]]))
  }
  function mute() {
    toggle.textContent = 'Sound off'
    toggle.setAttribute('aria-pressed', 'false')
    clear()
    if (context) context.suspend()
  }
  toggle.onclick = async () => {
    if (toggle.getAttribute('aria-pressed') === 'true') return mute()
    toggle.disabled = true
    try {
      if (!context) {
        context = new AudioContext({ latencyHint: 'interactive' })
        master = context.createGain()
        master.gain.value = 0.84
        master.connect(context.destination)
      }
      await context.resume()
      if (!clips) await (pending ??= load())
      toggle.textContent = 'Sound on'
      toggle.setAttribute('aria-pressed', 'true')
    } catch (err) {
      pending = null
      mute()
      toggle.textContent = 'Retry sound'
      console.error(err)
    } finally {
      toggle.disabled = false
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clear()
  })
  function cue(name, at, offset, volume, pan, rate) {
    const src = context.createBufferSource(),
      gain = context.createGain(),
      stereo = context.createStereoPanner()
    src.buffer = clips[name]
    src.playbackRate.value = rate
    stereo.pan.value = pan
    gain.gain.value = volume
    src.connect(gain).connect(stereo).connect(master)
    playing.add(src)
    src.onended = () => playing.delete(src)
    const start = at - offset / rate
    const late = Math.max(0, context.currentTime - start)
    if (late * rate < src.buffer.duration) src.start(Math.max(start, context.currentTime), late * rate)
    else playing.delete(src)
  }
  return (frame, next) => {
    if (
      !clips ||
      context.state !== 'running' ||
      document.hidden ||
      toggle.getAttribute('aria-pressed') !== 'true'
    )
      return
    if (lastSeed !== frame.seed) {
      clear()
      lastSeed = frame.seed
      lastPress = -1
    }
    const event = frame.pressTick > lastPress && frame.env.tick - frame.pressTick <= 6 ? frame : next
    if (!event || event.pressTick <= lastPress || event.side == null) return
    const delta = (event.pressTick - frame.env.tick) / 180
    if (delta > 0.17 || delta < -0.034) return
    lastPress = event.pressTick
    const pan = event.side ? 0.34 : -0.34
    const rate = (event.side ? 1.015 : 0.98) + 0.022 * Math.sin(lastPress)
    const at = context.currentTime + delta - (context.outputLatency || 0)
    cue('motor', at - 0.078, 0.063, 0.76, pan, rate)
    cue('switch', at + 0.014, 0.049, 0.35, pan, rate)
    cue('water', at + 0.045, 0.106, 1.53, pan * 0.59, rate)
  }
}
