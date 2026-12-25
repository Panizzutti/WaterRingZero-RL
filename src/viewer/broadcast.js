import { scoreboard } from './score.js'
import { moves } from './moves.js'
// Display-only overlays. No policy inputs or second game loop.
const clock = (seconds) =>
  Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
const number = (n) => n.toLocaleString('en-US')
export function createBroadcast(format, tank, camera) {
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = '/broadcast.css'
  document.head.append(style)
  document.title = 'Road to 15 rings'
  camera.dataset.labels = 'yes'
  camera.dataset.quality = '1080'
  const screen = matchMedia('(orientation: portrait)')
  function fit() {
    const shape = format === 'auto' ? (screen.matches ? 'vertical' : 'wide') : format
    document.body.dataset.cast = camera.dataset.broadcast = shape
  }
  fit()
  screen.addEventListener('change', fit)
  const hud = document.createElement('div')
  hud.id = 'cast'
  hud.innerHTML = `
    <div class="project-goal"><b>Road to <em>15 rings</em></b>
      <div>AI learns which button to press to land rings on 3 pegs.</div>
    </div>
    <div class="signal" id="airState" role="status"></div>
    <div class="objective"><div class="kicker" id="mission">Rings on pegs</div>
      <div class="scoreline"><b id="held">–</b><span id="load">–</span></div>
      <div id="segments"></div>
      <div class="hold" id="remaining"></div>
    </div>
    <div class="lap"><div class="kicker" id="lapName">Attempt</div><b id="lapTime">–</b>
      <div><strong id="strokeCount">–</strong> <span id="pressUnit">presses</span></div><div>Best <strong id="lapBest">–</strong></div>
    </div>
    <div class="results">
      <div class="kicker" id="finishes">Last 20 attempts</div>
      <div class="split"><div>Median<b id="median">–</b></div><div id="goal">Target<b id="target">–</b></div></div>
      <svg viewBox="0 0 240 80" preserveAspectRatio="none" role="img" aria-label="Recent finish times with a dashed target line">
        <path d="M0 4H240 M0 40H240 M0 76H240" stroke="#ffffff26"/>
        <path id="fill" fill="#73f5ce1a"/>
        <path id="line" stroke="#73f5ce" stroke-width="2.4" stroke-linejoin="round" fill="none"/>
        <path id="goalLine" stroke="#ffda3e" stroke-width="1.6" stroke-dasharray="5 4"/>
        <g id="dots"></g>
      </svg>
      <div class="axis"><span id="first">Oldest</span><span id="latest"></span></div>
      <div id="rule"></div>
    </div>
    <div class="trend"><div class="kicker">Stage wall time <span id="record"></span></div>
      <div id="times"></div>
    </div>
    <div class="predict"><div class="pump" id="pumpL">‹ &nbsp;Left</div><div class="pump" id="pumpR">Right&nbsp; ›</div></div>
    <div class="decisions"></div>`
  tank.append(hud)
  const fields = Object.fromEntries([...hud.querySelectorAll('[id]')].map((n) => [n.id, n]))
  function set(id, value) {
    const node = fields[id]
    if (node.textContent !== String(value)) node.textContent = value
  }
  let slots = [],
    stage,
    page = 0,
    completed = [],
    pendingStage
  const showMoves = moves(hud.querySelector('.decisions'), true)
  let cycle, count, press, phase
  function stages() {
    const pages = Math.max(1, Math.ceil(completed.length / 4))
    page %= pages
    set('record', pages > 1 ? page + 1 + ' / ' + pages : '')
    fields.times.replaceChildren(
      ...completed.slice(4 * page, 4 * page + 4).map((s) => {
        const row = document.createElement('div'),
          label = document.createElement('span'),
          time = document.createElement('b')
        label.textContent = s.rings + (s.rings === 1 ? ' ring' : ' rings')
        const d = s.durationSeconds
        time.textContent =
          d == null
            ? '–'
            : d >= 3600
              ? Math.floor(d / 3600) + 'h ' + Math.floor((d % 3600) / 60) + 'm'
              : Math.floor(d / 60) + 'm ' + (d % 60) + 's'
        row.append(label, time)
        return row
      }),
    )
  }
  setInterval(() => {
    if (completed.length > 4) {
      page++
      stages()
    }
  }, 7500)
  function history(rows, clears, best, m) {
    if (!m?.curriculumRings) return
    if (m.demo) {
      hud.querySelector('.project-goal div').textContent = 'Demo · Two pumps, three pegs, ten rings.'
      hud.querySelector('.trend').style.display = 'none'
      hud.querySelector('.results').style.display = 'none'
      hud.dataset.demo = 'true'
      return
    }
    if (slots.length && slots.length !== m.curriculumRings) {
      pendingStage = m
      return
    }
    stage = m.curriculumRings
    completed = m.curriculumStages ?? []
    stages()
    const times = m.curriculumClears ?? [],
      target = m.curriculumTargetSeconds
    const med = m.curriculumMedianSeconds
    set('finishes', times.length === 20 ? 'Last 20 attempts' : times.length + ' / 20 attempts finished')
    set('median', med == null ? '–' : clock(Math.floor(med)) + '.' + (Math.floor(med * 10) % 10))
    set('target', '< ' + clock(target))
    set('first', times.length ? 'Oldest' : '')
    set('latest', times.length ? 'Latest  ' + clock(Math.round(times.at(-1))) : '')
    set(
      'rule',
      stage < 15
        ? stage < 5
          ? 'Beat target → +1 ring'
          : 'Beat target → +1 ring, +12s'
        : 'Final stage · 15 rings',
    )
    const ceiling = Math.max(target, ...times) * 1.12
    const y = (t) => 76 - (72 * t) / ceiling
    fields.goalLine.setAttribute('d', 'M0 ' + y(target) + 'H240')
    fields.dots.replaceChildren()
    const points = times.map((time, i) => {
      const x = 4 + (232 * (i + 20 - times.length)) / 19
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      dot.setAttribute('cx', x)
      dot.setAttribute('cy', y(time))
      dot.setAttribute('r', i === times.length - 1 ? 4 : 2.5)
      dot.setAttribute('fill', time < target ? '#73f5ce' : '#fff')
      fields.dots.append(dot)
      return x + ',' + y(time)
    })
    const line = points.length ? 'M' + points.join(' L') : ''
    fields.line.setAttribute('d', line)
    fields.fill.setAttribute(
      'd',
      times.length > 1 ? line + ' V76 H' + points[0].split(',')[0] + ' Z' : '',
    )
  }
  function status(text, ok) {
    set('airState', ok ? '' : text)
    fields.airState.classList.toggle('on', ok)
  }
  let ringSound = () => {},
    victory = () => {},
    lastWin
  function audio(toggle) {
    const context = new AudioContext()
    const clips = {}
    const last = { gain: -1, loss: -1 }
    let enabled = false
    let loading
    function load() {
      return Promise.all(
        ['gain', 'loss', 'victory'].map(async (name) => {
          const res = await fetch('/media/' + name + '.wav')
          if (!res.ok) throw Error('Missing ring sound')
          clips[name] = await context.decodeAudioData(await res.arrayBuffer())
        }),
      )
    }
    ringSound = (gain) => {
      const name = gain ? 'gain' : 'loss'
      const t = context.currentTime
      if (!enabled || document.hidden || context.state !== 'running' || t - last[name] < 0.09) return
      last[name] = t
      const src = context.createBufferSource(),
        level = context.createGain()
      src.buffer = clips[name]
      level.gain.value = gain ? 0.34 : 0.32
      src.connect(level).connect(context.destination)
      src.start(t, 0.02)
    }
    victory = (offset) => {
      if (!enabled || document.hidden || !clips.victory || offset >= clips.victory.duration) return
      const src = context.createBufferSource(),
        gain = context.createGain()
      src.buffer = clips.victory
      gain.gain.value = 0.56
      src.connect(gain).connect(context.destination)
      src.start(context.currentTime, Math.max(0, offset))
    }
    function display(on) {
      enabled = on
      toggle.textContent = on ? 'Sound on' : 'Sound off'
      toggle.setAttribute('aria-pressed', String(on))
    }
    toggle.onclick = async () => {
      if (enabled) {
        display(false)
        await context.suspend()
        return
      }
      toggle.disabled = true
      try {
        await Promise.all([context.resume(), (loading ??= load())])
        display(true)
      } catch {
        loading = null
        display(false)
        toggle.textContent = 'Retry sound'
      } finally {
        toggle.disabled = false
      }
    }
    // Browser sources can autoplay. Regular browsers may need a tap.
    setTimeout(() => {
      if (!enabled && context.state === 'running') toggle.click()
    }, 150)
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const active = new Map()
  let previous, lastTick
  function pop(peg, index, delta, project) {
    const key = index + ':' + Math.sign(delta)
    const old = active.get(key)
    if (old) {
      delta += old.delta
      old.node.remove()
    }
    const node = document.createElement('div')
    const gain = delta > 0
    ringSound(gain)
    node.className = 'ring-pop ' + (gain ? 'gain' : 'loss') + (peg.x < 80 ? ' left' : ' right')
    node.textContent = (gain ? '+' : '−') + Math.abs(delta)
    const [, y] = project(peg.x, (peg.base + peg.tip) / 2)
    node.style.top = (100 * y) / camera.height + '%'
    hud.append(node)
    active.set(key, { node, delta })
    if (gain && !reduced.matches) {
      for (let i = 0; i < 8; i++) {
        const spark = document.createElement('i')
        node.append(spark)
        const angle = 'rotate(' + i * 45 + 'deg)'
        spark.animate(
          [
            { transform: angle + ' translateY(-.48em) scale(.3)', opacity: 0 },
            { transform: angle + ' translateY(-.8em)', opacity: 1, offset: 0.32 },
            { transform: angle + ' translateY(-1.22em) scale(.2)', opacity: 0 },
          ],
          { duration: 480, delay: 55, fill: 'both' },
        )
      }
    }
    const frames = reduced.matches
      ? [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }]
      : [
          { transform: 'scale(.42)', opacity: 0 },
          { transform: 'translateY(-.18em) scale(1.22)', opacity: 1, offset: 0.14 },
          { transform: 'translateY(-.32em)', opacity: 1, offset: 0.29 },
          { transform: 'translateY(-.5em)', opacity: 1, offset: 0.65 },
          { transform: 'translateY(-1.1em) scale(.88)', opacity: 0 },
        ]
    node.animate(frames, { duration: gain ? 980 : 820, fill: 'forwards' }).onfinish = () => {
      node.remove()
      if (active.get(key)?.node === node) active.delete(key)
    }
  }
  function frame(f, project) {
    const e = f.env,
      total = e.rings.length,
      { score: n, best } = scoreboard(e, f.best)
    const reset = f.phase === 'release',
      clear = e.won || f.phase === 'cleared' || f.phase === 'celebrate'
    const current = reset ? 'reset' : clear ? 'clear' : 'play'
    const key = f.seed + '-' + f.cycle
    if ((clear || reset) && lastWin !== key) {
      lastWin = key
      victory((e.tick - (f.winTick ?? e.tick)) / 180)
    }
    if (slots.length !== total) {
      fields.segments.replaceChildren(
        ...Array.from({ length: total }, () => document.createElement('i')),
      )
      slots = [...fields.segments.children]
      set('load', '/ ' + total)
      if (pendingStage?.curriculumRings === total) {
        history(null, null, null, pendingStage)
        pendingStage = null
      }
      count = -1
    }
    const changedCycle = cycle !== f.cycle
    if (changedCycle || reset || clear) {
      for (const effect of active.values()) effect.node.remove()
      active.clear()
      previous = null
    }
    if (!reset && !clear) {
      if (previous && project && e.tick > lastTick && e.tick - lastTick <= 180) {
        e.rings.forEach(({ peg }, i) => {
          const from = previous[i]
          if (from === peg) return
          if (from >= 0) pop(e.pegs[from], from, -1, project)
          if (peg >= 0) pop(e.pegs[peg], peg, 1, project)
        })
      }
      previous = e.rings.map((r) => r.peg)
      lastTick = e.tick
    }
    if (changedCycle || count !== n || phase !== current) {
      hud.dataset.phase = phase = current
      set(
        'mission',
        reset
          ? 'Resetting'
          : clear
            ? 'All rings landed!'
            : n === total - 1
              ? 'One ring left!'
              : 'Rings on pegs',
      )
      set('held', clear ? total : n)
      set(
        'remaining',
        hud.dataset.demo
          ? 'Fixed load demo'
          : 'Stage ' +
              total +
              ' of 15' +
              (total < 15 ? '  ·  Next ' + (total + 1) + ' rings' : '  ·  Final stage'),
      )
      slots.forEach((s, i) => s.classList.toggle('filled', i < n))
      cycle = f.cycle
      count = n
    }
    set('lapName', clear || reset ? 'Finished in' : 'Attempt ' + number(f.cycle))
    set('lapTime', clock(((f.winTick ?? e.tick) - f.startedAt) / 180))
    set('strokeCount', number(f.presses))
    set('pressUnit', f.presses === 1 ? 'press' : 'presses')
    set('lapBest', (clear || reset ? total : best) + ' / ' + total)
    if (press !== f.pressTick && f.side != null && e.tick >= f.pressTick && e.tick - f.pressTick < 40) {
      press = f.pressTick
      const node = f.side ? fields.pumpR : fields.pumpL
      node.animate(
        [
          { background: '#ffda38', color: '#101310', transform: 'scale(1.06)' },
          { background: '#ffda38', color: '#101310', offset: 0.46 },
          {},
        ],
        355,
      )
    }
    showMoves(f)
  }
  return { history, status, frame, audio }
}
