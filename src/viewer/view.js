import { points, scoreboard } from './score.js'
import { moves } from './moves.js'
import { renderer } from './render.js'
const el = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const vision = params.has('vision')
const sensor = vision || params.has('sensor')
let optics, play, detect, broadcast
const format = !sensor && params.get('broadcast')
if (params.get('view') === '3d') {
  try {
    const { cameraView } = await import('./scene/camera.js')
    const quality = el('quality')
    const preset = params.get('quality')
    if (['auto', '720', '1080'].includes(preset)) quality.value = preset
    if (sensor) {
      quality.value = preset === '720' ? '720' : '1080'
      el('camera').dataset.sensor = 'yes'
    }
    el('camera').dataset.quality = quality.value
    quality.onchange = () => {
      el('camera').dataset.quality = quality.value
      const u = new URL(location.href)
      u.searchParams.set('quality', quality.value)
      history.replaceState(null, '', u)
    }
    if (['vertical', 'wide', 'auto'].includes(format)) {
      const { createBroadcast } = await import('./broadcast.js')
      broadcast = createBroadcast(format, el('tank'), el('camera'))
    }
    optics = await cameraView(el('camera'))
    if (broadcast) broadcast.audio(el('sound'))
    else {
      const { sounds } = await import('./scene/sound.js')
      play = sounds(el('sound'))
    }
    document.body.classList.add('optics')
    const tank = el('tank')
    let controlsTimer
    function reveal() {
      clearTimeout(controlsTimer)
      tank.classList.remove('idle')
      if (document.body.classList.contains('feed') || document.fullscreenElement === tank) {
        controlsTimer = setTimeout(() => tank.classList.add('idle'), 2500)
      }
    }
    for (const ev of ['pointermove', 'pointerdown', 'focusin']) tank.addEventListener(ev, reveal)
    document.addEventListener('fullscreenchange', reveal)
    function cameraOnly(on) {
      if (broadcast && !on) return location.assign('/?view=3d')
      document.body.classList.toggle('feed', on)
      reveal()
      const u = new URL(location.href)
      if (on) u.searchParams.set('feed', '')
      else u.searchParams.delete('feed')
      history.replaceState(null, '', u)
    }
    if (sensor) {
      document.body.classList.add('sensor', 'feed')
      if (vision) {
        document.body.classList.add('vision')
        detect = (await import('./vision.js')).inspectCamera(el('camera'))
      }
    } else if (broadcast || params.has('feed')) cameraOnly(true)
    el('show').onclick = () => cameraOnly(false)
    el('hide').onclick = () => cameraOnly(true)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sensor) location.assign('/?view=3d')
      else if (e.key === 'Escape' && document.body.classList.contains('feed')) cameraOnly(false)
    })
    el('mode').textContent = 'Lightweight'
    el('mode').href = '/'
    el('expand').onclick = () =>
      el('tank')
        .requestFullscreen?.()
        .catch(() => cameraOnly(true)) ?? cameraOnly(true)
  } catch (err) {
    console.error(err)
    el('mode').textContent = '3D unavailable'
  }
}
const draw = optics ? null : renderer(el('water'), el('objects'))
const fmt = (x) => x.toLocaleString('en-US')
let env,
  seed,
  tick,
  last = 0
const stream = new EventSource('/events?fps=60')
function put(id, value) {
  const node = el(id)
  if (node.textContent !== String(value)) node.textContent = value
}
function label(value, ok = false) {
  broadcast?.status(value, ok)
  put('live', value)
  el('live').classList.toggle('on', ok)
}
// Each archived point represents a completed update. Live metrics
// fill any gap between loading the archive and subscribing to the stream.
const results = new Map(),
  canvas = el('plot'),
  ctx = canvas.getContext('2d')
let kind = 'landed',
  focus = -1,
  policyStart,
  continuousStart,
  stageStart,
  curriculum,
  activeRings,
  rows = [],
  frame,
  loading = false
function ingest(row) {
  const [id, time, won, presses, landed, rings, pegs, reward, losses, updated] = row
  results.set(id, {
    id,
    time,
    won: !!won,
    presses,
    landed: points(landed, rings),
    physicalRings: rings,
    rings,
    pegs,
    reward,
    losses,
    updated,
  })
}
async function archive() {
  if (loading) return
  loading = true
  try {
    const res = await fetch('/rounds.jsonl')
    if (!res.ok) return
    // A damaged record or an incomplete append must not hide later clears.
    for (const line of (await res.text()).split('\n')) {
      if (!line) continue
      try {
        const row = JSON.parse(line.replace(/^\0+/, ''))
        if (
          !Array.isArray(row) ||
          row.length < 8 ||
          !Number.isSafeInteger(row[0]) ||
          !row.slice(1, 8).every(Number.isFinite) ||
          ![0, 1].includes(row[2])
        )
          continue
        ingest(row)
      } catch {
        // The next metrics refresh retries gaps. Keep live entries in results.
      }
    }
  } finally {
    loading = false
    refreshChart()
  }
}
function duration(seconds) {
  const s = Math.round(seconds)
  return Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'
}
stream.addEventListener('metrics', ({ data }) => {
  if (sensor) return
  const m = JSON.parse(data)
  if (m.demo) {
    el('policy').textContent = 'Demo · Physics preview + online predictor'
    el('learning').textContent =
      'Fixed ten-ring demo. Each point summarizes up to 20 decisions. Start training to unlock the 15-ring curriculum.'
    el('steps').parentElement.firstChild.textContent = 'Intervals'
    document.title = 'WaterRingZero · Demo'
  }
  put('steps', fmt(m.episodes))
  continuousStart = m.continuousFrom
  stageStart = m.curriculumStageFrom ?? m.curriculumFrom
  curriculum = m
  activeRings = m.curriculumRings
  policyStart =
    stageStart ??
    m.tenRingFrom ??
    m.stackHoldFrom ??
    m.fullStrokeFrom ??
    m.balanceFrom ??
    continuousStart
  el('range').options[1].disabled = !policyStart
  for (const r of m.history)
    ingest([
      r.episode,
      r.seconds,
      r.won,
      r.presses,
      r.landed,
      r.rings,
      r.targets,
      r.reward,
      r.losses,
      r.updated,
    ])
  if (results.size < m.episodes) archive().catch(console.warn)
  refreshChart()
})
function refreshChart() {
  const range = el('range').value
  const historyStart = stageStart ?? continuousStart ?? 0
  const ordered = [...results.values()]
    .filter((r) => r.id >= historyStart && (!activeRings || r.physicalRings === activeRings))
    .sort((a, b) => a.id - b.id)
  const average = (a, k) => a.reduce((sum, r) => sum + r[k], 0) / Math.max(1, a.length)
  // An optimizer update is a sample of an ongoing attempt. Only the
  // one-second hold records a finish. Never count updates as attempts.
  let clears = 0,
    fastest = Infinity,
    start = 0,
    held = 0
  ordered.forEach((r, i) => {
    if (r.id === historyStart || r.id === policyStart) {
      start = i
      held = 0
    }
    held += r.landed
    if (i - start >= 50) held -= ordered[i - 50].landed
    r.rate = held / Math.min(50, i - start + 1)
    if (r.won) {
      r.finish = ++clears
      fastest = Math.min(fastest, r.time)
    }
  })
  broadcast?.history(ordered, clears, fastest, curriculum)
  put('wins', fmt(clears))
  put('fastest', Number.isFinite(fastest) ? duration(fastest) : '—')
  let selected = ordered
  if (range === '-1') selected = ordered.filter((r) => r.id >= policyStart)
  else if (range.startsWith('h')) {
    const since = Date.now() / 1000 - 3600 * Number(range.slice(1))
    selected = ordered.filter((r) => r.updated >= since)
  } else if (Number(range)) selected = ordered.slice(-Number(range))
  const finishes = kind === 'wins'
  if (finishes) selected = selected.filter((r) => r.finish)
  const best = selected.reduce((a, r) => Math.min(a, r.time), Infinity)
  // Preserve every finish even on long timeframes.
  const span =
    !finishes && selected.length > 200 ? Math.max(50, Math.ceil(selected.length / 5000) * 50) : 1
  rows = []
  for (let i = 0; i < selected.length; i += span) {
    if (span === 1) {
      rows.push(selected[i])
      continue
    }
    const group = selected.slice(i, i + span)
    rows.push({
      id: group.at(-1).id,
      first: group[0].id,
      reward: average(group, 'reward'),
      landed: average(group, 'landed'),
      rate: group.at(-1).rate,
    })
  }
  const title = {
    landed: 'Rings held per update',
    wins: 'Time to clear all ' + activeRings + ' rings',
    rate: 'Average rings held',
    reward: 'Reward per update',
  }[kind]
  put('chartTitle', title)
  canvas.setAttribute('aria-label', title + '. Use arrow keys to inspect results.')
  const summary = finishes
    ? fmt(selected.length) +
      (selected.length === 1 ? ' clear' : ' clears') +
      '  ·  Fastest ' +
      duration(best)
    : kind === 'rate'
      ? 'Rolling average over 50 updates  ·  ' +
        (rows.at(-1)?.rate ?? 0).toFixed(1) +
        ' / ' +
        activeRings
      : kind === 'landed'
        ? 'Mean ' +
          average(selected, 'landed').toFixed(1) +
          ' / ' +
          activeRings +
          '  ·  Best ' +
          selected.reduce((m, r) => Math.max(m, r.landed), 0) +
          ' / ' +
          activeRings
        : 'Mean ' + average(selected, 'reward').toFixed(2)
  put(
    'legend',
    rows.length
      ? summary + (span > 1 ? '  ·  Grouped by ' + span + ' updates' : '')
      : finishes
        ? 'Waiting for the first finish.'
        : 'No updates in this range',
  )
  const empty = finishes && !rows.length
  el('empty').hidden = !empty
  canvas.hidden = empty
  if (empty) {
    put('emptyTitle', clears ? 'No clears in this range' : 'No clears yet')
    put(
      'emptyDesc',
      clears
        ? 'Choose a longer timeframe to see earlier finishes.'
        : 'The first finish time will appear here.',
    )
  }
  if (!rows.length) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    el('tip').hidden = true
    frame = null
  }
  focus = -1
  drawPlot()
}
function drawPlot() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (!w || !h || !rows.length) return
  const dpr = Math.min(devicePixelRatio, 2)
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.font = '11px ui-monospace,Menlo,monospace'
  const a = kind === 'wins' ? 59 : 35,
    b = w - 14,
    top = 10,
    bottom = h - 27
  const x = (i) => a + ((b - a) * i) / Math.max(1, rows.length - 1)
  const ticks =
    kind === 'landed'
      ? Array.from({ length: Math.min(4, activeRings) + 1 }, (_, i) =>
          Math.round((i * activeRings) / Math.min(4, activeRings)),
        )
      : kind === 'wins'
        ? rows.some((r) => r.won && r.time > 30)
          ? Array.from(
              { length: 5 },
              (_, i) => i * Math.ceil(rows.reduce((m, r) => (r.won ? Math.max(m, r.time) : m), 0) / 4),
            )
          : [0, 10, 20, 30]
        : kind === 'rate'
          ? Array.from({ length: Math.min(4, activeRings) + 1 }, (_, i) =>
              Math.round((i * activeRings) / Math.min(4, activeRings)),
            )
          : [-15, -8, 0, 8, 15, 20]
  const y = (value) => bottom - ((bottom - top) * (value - ticks[0])) / (ticks.at(-1) - ticks[0])
  const mint = '#6ce3be',
    muted = '#989fa9',
    accent = '#ffab89'
  function line(x1, y1, x2, y2, c, weight = 1) {
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.strokeStyle = c
    ctx.lineWidth = weight
    ctx.stroke()
  }
  function dot(x, y, r, c) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = c
    ctx.fill()
  }
  ctx.textAlign = 'right'
  for (const t of ticks) {
    const yy = Math.round(y(t)) + 0.5
    line(a, yy, b, yy, t === 0 ? '#40464f' : '#2b3038')
    ctx.fillStyle = muted
    ctx.fillText(kind === 'wins' ? duration(t) : String(t), a - 9, yy + 3)
  }
  const steps = Math.min(w < 500 ? 4 : 9, rows.length - 1)
  for (let j = 0; j <= steps; j++) {
    const k = Math.round((j * (rows.length - 1)) / Math.max(steps, 1))
    ctx.textAlign = j === 0 ? 'left' : j === steps ? 'right' : 'center'
    ctx.fillStyle = muted
    ctx.fillText('#' + fmt(kind === 'wins' ? rows[k].finish : rows[k].id), x(k), h - 5)
  }
  if (kind === 'reward') {
    const i = rows.findIndex((r) => r.id >= policyStart)
    if (i > 0) {
      ctx.setLineDash([3, 3])
      line(x(i), top, x(i), bottom, '#f9d599')
      ctx.setLineDash([])
    }
  }
  if (kind === 'rate' || kind === 'landed') {
    ctx.beginPath()
    rows.forEach((r, i) => ctx.lineTo(x(i), y(r[kind])))
    ctx.strokeStyle = mint
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.lineTo(x(rows.length - 1), bottom)
    ctx.lineTo(a, bottom)
    ctx.closePath()
    const fill = ctx.createLinearGradient(0, top, 0, bottom)
    fill.addColorStop(0, '#52d7ae50')
    fill.addColorStop(1, '#52d7ae03')
    ctx.fillStyle = fill
    ctx.fill()
  }
  rows.forEach((r, i) => {
    const xx = x(i)
    if ((kind === 'landed' || kind === 'rate') && rows.length < 100) dot(xx, y(r[kind]), 3, mint)
    if (kind === 'wins' && r.won) {
      const yy = y(r.time)
      line(xx, yy, xx, bottom, '#65e2bd43', 1.25)
      dot(xx, yy, i === focus ? 5 : w < 500 ? 2.45 : 3.5, mint)
    } else if (kind === 'reward') {
      line(
        xx,
        y(0),
        xx,
        y(r.reward),
        r.reward >= 0 ? mint : accent,
        Math.max(1, Math.min(11, ((b - a) * 0.64) / rows.length)),
      )
    }
  })
  frame = { a, b }
  const tip = el('tip'),
    r = rows[focus]
  tip.hidden = !r
  if (r) {
    let xx = x(focus)
    line(xx, top, xx, bottom, '#afb7c4a0')
    if (kind !== 'wins' || r.won)
      dot(
        xx,
        y(
          kind === 'landed'
            ? r.landed
            : kind === 'rate'
              ? r.rate
              : kind === 'reward'
                ? r.reward
                : r.time,
        ),
        4,
        r.won ? mint : accent,
      )
    if (kind === 'wins') {
      tip.textContent =
        'Clear #' + fmt(r.finish) + ' · ' + duration(r.time) + '\n' + fmt(r.presses) + ' presses'
    } else if (r.first) {
      tip.textContent =
        'Updates ' +
        fmt(r.first) +
        '–' +
        fmt(r.id) +
        '\n' +
        (kind === 'rate'
          ? 'Rolling mean ' + r.rate.toFixed(1) + ' / ' + activeRings + ' rings'
          : kind === 'reward'
            ? 'Mean reward ' + r.reward.toFixed(2)
            : 'Mean held ' + r.landed.toFixed(1) + ' / ' + activeRings + ' rings')
    } else {
      tip.textContent =
        'Update ' +
        fmt(r.id) +
        ' · ' +
        (r.won
          ? 'Clear in ' + duration(r.time)
          : r.id >= continuousStart
            ? 'In progress'
            : 'Timed round') +
        '\n' +
        r.landed +
        ' / ' +
        r.rings +
        ' rings held' +
        (kind === 'rate' ? ' · Mean ' + r.rate.toFixed(1) : ' · Reward ' + r.reward.toFixed(2)) +
        (r.id === policyStart ? '\nCurrent training starts here' : '')
    }
    tip.style.left =
      Math.max(0, Math.min(w - tip.offsetWidth, xx > w / 2 ? xx - tip.offsetWidth - 12 : xx + 12)) +
      'px'
  }
}
new ResizeObserver(drawPlot).observe(canvas)
el('range').onchange = refreshChart
for (const button of document.querySelectorAll('[data-plot]')) {
  button.onclick = () => {
    kind = button.dataset.plot
    for (const other of el('tabs').children)
      other.setAttribute('aria-pressed', String(other === button))
    refreshChart()
  }
}
function hover(event) {
  if (!frame) return
  const { a, b } = frame
  const i = Math.round(
    ((event.clientX - canvas.getBoundingClientRect().left - a) / (b - a)) * (rows.length - 1),
  )
  const next = Math.min(rows.length - 1, Math.max(0, i))
  if (next !== focus) {
    focus = next
    drawPlot()
  }
}
canvas.onpointerdown = canvas.onpointermove = hover
canvas.onpointerleave = canvas.onblur = () => {
  focus = -1
  drawPlot()
}
canvas.onkeydown = (e) => {
  if (!['ArrowLeft', 'ArrowRight', 'Escape'].includes(e.key)) return
  e.preventDefault()
  focus =
    e.key === 'Escape'
      ? -1
      : focus < 0
        ? rows.length - 1
        : Math.max(0, Math.min(rows.length - 1, focus + (e.key === 'ArrowRight' ? 1 : -1)))
  drawPlot()
}
// Pace actual snapshots on the display clock, steering the jitter cushion
// smoothly across 24-second PPO checkpoint saves without 620 ms re-anchor freezes.
const queue = []
let base,
  playDue = 0,
  round,
  arrivalTick,
  primed
const bufferMs = sensor ? 145 : broadcast ? 360 : 520
stream.addEventListener('game', ({ data }) => {
  const f = JSON.parse(data)
  last = performance.now()
  if (f.env.pegs) base = f.env
  if (!base) return
  if (round !== f.seed || f.env.tick < arrivalTick || queue.length > 96) {
    queue.length = 0
    round = f.seed
    playDue = last + 40
  } else {
    const simDt = Math.min(120, ((f.env.tick - arrivalTick) * 1000) / 180)
    const ahead = playDue - last
    if (ahead < 0) playDue = last + 25
    else playDue += simDt * (ahead < bufferMs - 20 ? 1.07 : ahead > bufferMs + 60 ? 0.94 : 1)
  }
  arrivalTick = f.env.tick
  if (!f.env.pegs) f.env = { ...base, ...f.env }
  queue.push({ f, due: playDue })
  // Compile the initial rig while the real stream is buffering. Do not
  // advance the simulation or emit sound from the warm-up draw.
  if (optics && !env && !primed && !document.hidden) {
    primed = { seed: f.seed, env: { ...f.env } }
    optics(primed.env, f, 0, 'happy-hour')
  }
})
function animate(now) {
  requestAnimationFrame(animate)
  if (!queue.length || queue[0].due > now + 2 || document.hidden) return
  // Skip overdue frames on slow clients rather than falling behind live play.
  while (queue.length > 1 && queue[1].due <= now + 2) queue.shift()
  paint(queue.shift().f)
}
requestAnimationFrame(animate)
const showRecent = moves(el('recent'))

function paint(f) {
  const e = f.env
  if (seed !== f.seed || tick > e.tick || env?.rings.length !== e.rings.length) {
    env = primed?.seed === f.seed ? Object.assign(primed.env, e) : { ...e }
    primed = undefined
    seed = f.seed
    tick = e.tick
    el('family').textContent = e.layout?.name ?? 'Classic'
    el('desc').textContent =
      e.pegs.length +
      ' peg' +
      (e.pegs.length === 1 ? '' : 's') +
      '  ·  ' +
      (f.variable ? '2 depths × 2 speeds' : 'Fixed pressure')
    el('game').textContent = 'Cycle ' + fmt(f.cycle ?? 1)
    if (!optics)
      el('tank').style.clipPath = e.layout
        ? 'polygon(' +
          e.layout.points.map(([x, y]) => x / 1.6 + '% ' + (100 - y / 1.34) + '%').join(',') +
          ')'
        : ''
  } else Object.assign(env, e)
  const dt = Math.min(0.12, (e.tick - tick) / 180)
  if (optics) {
    const next = queue.find(({ f: upcoming }) => upcoming.pressTick > e.tick)?.f
    const project = optics(env, f, dt, 'happy-hour', next)
    broadcast?.frame(f, project)
    if (sensor) {
      detect?.()
      el('camera').dispatchEvent(new Event('cameraframe'))
    } else if (!broadcast) play(f, next)
  } else draw(env, dt)
  tick = e.tick
  const board = scoreboard(e, f.best)
  const resetting = f.phase === 'release' || f.phase === 'celebrate'
  const holding = f.phase === 'holding' || !!e.perch
  label(
    resetting
      ? f.stackClear
        ? 'Stack clear · Reset'
        : 'Auto reset'
      : e.won
        ? 'Cleared'
        : e.perch
          ? 'Supported'
          : holding
            ? 'Holding'
            : curriculum?.demo
              ? 'Live demo'
              : 'Live training',
    true,
  )
  put('game', 'Cycle ' + fmt(f.cycle ?? 1))
  put(
    'attempt',
    'Cycle ' +
      fmt(f.cycle ?? 1) +
      ' · ' +
      (resetting ? 'Releasing rings' : board.score + ' of ' + e.rings.length + ' rings on pegs'),
  )
  put('score', board.score + ' / ' + e.rings.length)
  put('best', resetting ? '—' : board.best + ' / ' + e.rings.length)
  const pegs = [0, 0, 0]
  for (const r of e.rings) if (r.peg >= 0) pegs[r.peg]++
  put(
    'desc',
    pegs.map((n, i) => ['Left', 'Top', 'Right'][i] + ' ' + n + (n >= 7 ? ' full' : '')).join('  ·  '),
  )
  showRecent(f)
  const seconds = Math.floor((tick - (f.startedAt ?? 0)) / 180)
  put(
    'time',
    resetting
      ? 'Outside training'
      : Math.floor(seconds / 60) + 'm ' + String(seconds % 60).padStart(2, '0') + 's',
  )
  document.querySelector('progress').max = e.rings.length
  document.querySelector('progress').value = board.score
  put('action', resetting ? 'Release' : holding ? 'Hold' : f.action)
  put('presses', f.presses)
  el('seed').textContent = 'Update ' + fmt(f.episode) + ' · Tick ' + tick
}
stream.onerror = () => label('Reconnecting')
setInterval(() => {
  if (last && performance.now() - last > 3500) label('Paused · no signal')
}, 500)
