import { Worker } from 'node:worker_threads'
import http from 'node:http'
import { createReadStream, existsSync, readFileSync, watch } from 'node:fs'
import { fileURLToPath } from 'node:url'
const run = fileURLToPath(
  new URL(process.argv.includes('--demo') ? '../../demo-run/' : '../../run/', import.meta.url),
)
const root = run + 'frames/'
const port = Number(process.env.PORT ?? 8080)
const clients = new Set()
const files = new Map(
  [
    'watch.html',
    ...[
      'camera.js',
      'print.js',
      'vision-worker.js',
      'vision-gl.js',
      'detector.json',
      'optics.js',
      'sound.js',
      'motor.wav',
      'water.wav',
      'switch.wav',
      'arms.js',
      'workshop.js',
      'HDRLoader.js',
      'studio.hdr',
      'acrylic.js',
      'housing.js',
      'materials.js',
      'three.module.min.js',
      'three.core.min.js',
      'THREE-LICENSE.txt',
    ].map((name) => 'scene/' + name),
    'view.js',
    'score.js',
    'moves.js',
    'moves.css',
    ...['media/gain.wav', 'media/loss.wav', 'media/victory.wav'].filter((name) =>
      existsSync(new URL(name, import.meta.url)),
    ),
    'broadcast.js',
    'broadcast.css',
    'vision.js',
    'render.js',
    'physics/surface.js',
    'physics/physics.js',
    'physics/hydraulics.js',
  ].map((name) => [
    '/' + name,
    readFileSync(new URL(name.replace(/^physics\//, '../physics/'), import.meta.url)),
  ]),
)
let last = null,
  lastStatus = '',
  state = null
function publish(frame) {
  if (!state || last?.episode !== frame.episode) {
    const current = readFileSync(run + 'status.json', 'utf8')
    if (current !== lastStatus) {
      lastStatus = current
      state = JSON.parse(current)
      state.history = state.history.slice(-50)
      for (const c of clients) send(c, 'metrics', state)
    }
  }
  last = frame
  for (const c of clients) game(c, frame)
}
function poll() {
  try {
    const frame = JSON.parse(readFileSync(root + 'frame.json'))
    if (frame.at === last?.at && frame.seq === last?.seq) return
    // fs.watch may merge successive rename events under load.
    if (clients.size && frame.seq > last?.seq + 1 && frame.seq - last.seq <= 64) {
      for (let n = last.seq + 1; n < frame.seq; n++) {
        const prior = JSON.parse(readFileSync(root + 'frame.json.' + (n % 64)))
        if (prior.seq === n && prior.at >= last.at && prior.at <= frame.at) publish(prior)
      }
    }
    publish(frame)
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(e.message)
  }
}
function game(c, f) {
  // Send immutable tank geometry once per round to new clients.
  if (!c.compact || c.seed !== f.seed || c.rings !== f.env.rings.length) {
    c.seed = f.seed
    c.rings = f.env.rings.length
    return send(c, 'game', f)
  }
  const { tick, won, count, pumps, rings } = f.env
  send(c, 'game', {
    ...f,
    env: {
      tick,
      air: f.env.air,
      rest: f.env.rest,
      perch: f.env.perch ?? null,
      won,
      count,
      pumps,
      rings: rings.map(({ peg, x, y, z, ax, ay, az, bx, by, bz }) => ({
        peg,
        x,
        y,
        z,
        ax,
        ay,
        az,
        bx,
        by,
        bz,
      })),
    },
  })
}
function send(c, event, value) {
  if (c.writableLength > 250000) return c.destroy()
  c.write('event: ' + event + '\ndata: ' + JSON.stringify(value) + '\n\n')
}
// Watch only the final atomic rename. The runtime directory may appear after startup.
let watcher
function observe() {
  if (!clients.size) return
  if (!watcher) {
    try {
      watcher = watch(root, (event, name) => {
        if (clients.size && name === 'frame.json') poll()
      })
      watcher.on('error', () => {
        watcher?.close()
        watcher = null
      })
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
  }
  poll()
}
setInterval(observe, 200)
http
  .createServer((r, s) => {
    const path = r.url.split('?')[0]
    s.setHeader('Cache-Control', 'no-store')
    s.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    )
    if (r.method !== 'GET' || !['127.0.0.1:' + port, 'localhost:' + port].includes(r.headers.host))
      return s.writeHead(403).end()
    if (path === '/favicon.ico') return s.writeHead(204).end()
    if (path === '/events') {
      poll()
      s.socket.setNoDelay(true)
      s.compact = r.url === '/events?fps=60'
      s.writeHead(200, { 'Content-Type': 'text/event-stream' })
      s.write('retry: 1500\n\n')
      clients.add(s)
      s.on('close', () => {
        clients.delete(s)
        if (!clients.size) {
          watcher?.close()
          watcher = null
        }
      })
      if (state) send(s, 'metrics', state)
      if (last && Date.now() - last.at < 3000) game(s, last)
      observe()
      return
    }
    if (path === '/rounds.jsonl') {
      s.setHeader('Content-Type', 'application/x-ndjson')
      const file = createReadStream(run + 'rounds.jsonl')
      file.on('error', () => {
        if (!s.headersSent) s.writeHead(404)
        s.end()
      })
      file.pipe(s)
      return
    }
    if (path === '/status.json') {
      poll()
      s.writeHead(200, { 'Content-Type': 'application/json' }).end(
        JSON.stringify({ state, last, age: Date.now() - last?.at }),
      )
      return
    }
    const b = files.get(path === '/' ? '/watch.html' : path)
    if (!b) return s.writeHead(404).end()
    s.writeHead(200, {
      'Content-Type': path.endsWith('.js')
        ? 'text/javascript'
        : path.endsWith('.css')
          ? 'text/css'
          : path.endsWith('.json')
            ? 'application/json'
            : path.endsWith('woff2')
              ? 'font/woff2'
              : path.endsWith('.wav')
                ? 'audio/wav'
                : path.endsWith('.jpg')
                  ? 'image/jpeg'
                  : path.endsWith('.hdr')
                    ? 'application/octet-stream'
                    : path.endsWith('.txt')
                      ? 'text/plain'
                      : 'text/html; charset=utf-8',
    }).end(b)
  })
  .listen(port, '127.0.0.1', () => {
    console.log('WaterRingZero  http://127.0.0.1:' + port + '/?view=3d')
    if (process.argv.includes('--demo')) {
      new Worker(new URL('../demo.js', import.meta.url))
    }
  })
