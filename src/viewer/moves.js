// The trainer emits one row per completed decision, including waits.
// Row = end tick, hand, net change, slips, reward, travel, speed.
const size = 20,
  interval = 72,
  hz = 180
const signed = (n, d = 0) => (n > 0 ? '+' : '') + n.toFixed(d)
const keyHTML =
  '<span class="moveKey"><span class="heightKey">Depth</span><i></i>Fast<i class="slow"></i>Slow</span>'

export function moves(root, cast = false) {
  root.classList.add('moves')
  root.innerHTML = `
    ${cast ? '' : '<div class="moveHead"><b>Robot moves</b><span class="spanTime"></span><span class="reward"></span></div>'}
    <div class="moveGraph">
      <div class="handLabels"><span>Left</span><span>Right</span>${cast ? '' : '<span>Rings</span>'}</div>
      <div class="movePlot" role="group" aria-label="Recent robot moves, oldest to newest">
        ${Array.from({ length: size }, () => '<div class="moveStep"><i></i><i></i></div>').join('')}
        ${cast ? '' : '<svg class="moveLine" viewBox="0 0 400 24" preserveAspectRatio="none" aria-hidden="true"><path/></svg>'}
      </div>
    </div>
    <div class="moveFoot">
      ${cast ? '<span class="spanTime" id="recentSpan"></span>' : ''}
      ${keyHTML}
      <span class="moveNet" ${cast ? 'id="net"' : ''}></span>
      ${cast ? '<span id="points" class="reward"></span>' : ''}
    </div>
    ${cast ? '' : '<div class="moveTip" hidden></div>'}`
  const get = (s) => root.querySelector(s)
  const plot = get('.movePlot'),
    steps = [...plot.children].slice(0, size)
  const tip = get('.moveTip'),
    line = get('.moveLine path')
  const net = get('.moveNet'),
    reward = get('.reward'),
    span = get('.spanTime')
  let lastKey,
    selected,
    batch = [],
    hover = -1
  function inspect(i) {
    if (cast) return
    const event = batch[i]
    steps.forEach((s, j) => s.classList.toggle('picked', !!event && i === j))
    tip.hidden = !event
    if (!event) return
    const [tick, hand, delta, lost, value, depth, speed] = event
    const name = hand
      ? (hand === 1 ? 'Left' : 'Right') +
        (depth ? ' ' + Math.round(100 * depth) + '% · ' + (speed === 1 ? 'fast' : 'slow') : '')
      : 'Wait'
    const age = (batch.at(-1)[0] - tick) / hz
    tip.innerHTML = `<b>${name}</b><span>${age ? age.toFixed(1) + 's ago' : 'Latest'}</span>
      <div>${delta + lost} landed · ${lost} slipped · Reward ${signed(value, 3)}</div>`
  }
  if (!cast) {
    plot.tabIndex = 0
    plot.setAttribute(
      'aria-label',
      'Recent robot moves. Height shows depth. Solid bars are fast, striped bars slow. Use the arrow keys to inspect a move.',
    )
    function index(e) {
      const r = plot.getBoundingClientRect()
      return Math.max(0, Math.min(size - 1, Math.floor((size * (e.clientX - r.left)) / r.width)))
    }
    function clear() {
      selected = null
      hover = -1
      inspect(-1)
    }
    plot.onpointermove = (e) => {
      if (e.pointerType === 'touch' || selected != null) return
      hover = index(e)
      inspect(hover)
    }
    plot.onpointerleave = () => {
      hover = -1
      if (selected == null) inspect(-1)
    }
    plot.onclick = (e) => {
      const i = index(e),
        tick = batch[i]?.[0]
      if (tick == null || selected === tick) return clear()
      selected = tick
      inspect(i)
    }
    plot.onblur = clear
    plot.onkeydown = (e) => {
      if (e.key === 'Escape') return clear()
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
      e.preventDefault()
      const ticks = batch.filter(Boolean).map((r) => r[0])
      if (!ticks.length) return
      const k = ticks.indexOf(selected)
      selected =
        e.key === 'Home'
          ? ticks[0]
          : e.key === 'End' || k === -1
            ? ticks.at(-1)
            : ticks[Math.max(0, Math.min(ticks.length - 1, k + (e.key === 'ArrowRight' ? 1 : -1)))]
      inspect(batch.findIndex((r) => r?.[0] === selected))
    }
  }
  return (f) => {
    const reset = f.phase === 'release'
    const events = reset ? [] : (f.recent ?? [])
    const end = events.at(-1)?.[0]
    const key = [f.cycle, end, reset].join('/')
    if (lastKey === key) return
    lastKey = key
    batch = Array(size).fill(null)
    for (const row of events) {
      const i = size - 1 - Math.round((end - row[0]) / interval)
      if (i >= 0 && i < size) batch[i] = row
    }
    let gained = 0,
      lost = 0,
      sum = 0,
      total = 0
    const levels = [0]
    const first = batch.findIndex(Boolean)
    steps.forEach((s, i) => {
      const row = batch[i]
      const [, hand, delta, slips, score, depth, rate] = row ?? []
      s.className = 'moveStep' + (row ? ' recorded' : '') + (row && i === size - 1 ? ' newest' : '')
      for (let j = 0; j < 2; j++) {
        const bar = s.children[j]
        bar.className =
          hand === j + 1 ? 'pressed' + (depth === 0.5 ? ' half' : '') + (rate < 1 ? ' slow' : '') : ''
      }
      if (!row) {
        s.removeAttribute('aria-label')
        return
      }
      gained += delta + slips
      lost += slips
      sum += score
      total += delta
      levels.push(total)
      const action =
        ['Wait', 'Left', 'Right'][hand] +
        (depth ? ' ' + Math.round(100 * depth) + '% ' + (rate === 1 ? 'fast' : 'slow') : '')
      s.setAttribute(
        'aria-label',
        action + ', ' + (delta + slips) + ' landed, ' + slips + ' slipped, reward ' + signed(score, 3),
      )
    })
    const elapsed = first < 0 ? 0 : Math.min(8, (end - (f.startedAt ?? 0)) / hz, (size - first) * 0.4)
    span.textContent = reset
      ? 'Auto release'
      : first < 0
        ? 'Waiting'
        : cast
          ? +elapsed.toFixed(1) + 's'
          : +elapsed.toFixed(1) + 's → now'
    reward.textContent = first < 0 ? '' : 'Reward ' + signed(sum, 2)
    net.textContent = reset ? 'Outside training' : gained + ' landed  ·  ' + lost + ' slipped'
    root.classList.toggle('releasing', reset)
    if (cast) return
    const min = Math.min(...levels),
      max = Math.max(...levels)
    const y = (n) => 12 - ((n - (min + max) / 2) * 14) / Math.max(1, max - min)
    let d = first < 0 ? '' : 'M' + first * 20 + ' ' + y(0),
      k = 0
    steps.forEach((s, i) => {
      const row = batch[i]
      if (!row) return
      const [, , delta, slips] = row
      d += ' H' + (20 * i + 10) + ' V' + y(levels[++k])
      if (delta || slips) {
        s.classList.add(delta > 0 ? 'landed' : delta < 0 ? 'slipped' : 'mixed')
        s.style.setProperty('--level', (y(levels[k]) / 24) * 100 + '%')
      }
    })
    line.setAttribute('d', d ? d + ' H400' : '')
    const pinned = batch.findIndex((r) => r && r[0] === selected)
    if (pinned < 0) selected = null
    inspect(pinned >= 0 ? pinned : hover)
  }
}
