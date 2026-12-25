import { createInterface } from 'node:readline'
import { readFileSync, writeFileSync } from 'node:fs'
import { configure, attach, saveClock } from './clock.js'
import { upright } from './physics/upright.js'
import { resumeOrStart, collect, release } from './continuous.js'
import { loadActor } from './control/delayed.js'
let session
for await (const line of createInterface({ input: process.stdin })) {
  const request = JSON.parse(line)
  configure(request)
  // Even the last win of a stage gets the reset on its ORIGINAL board.
  session ??= request.resume
  if (session?.e.won && request.rings && session.e.rings.length !== request.rings) {
    release(session, attach(session.e, session))
    session.clock = saveClock()
  }
  if (!session || request.resume) {
    session = resumeOrStart(session, request.index, request.rings)
    // Keep ring poses, velocities and learned state across calibration changes.
    // Saved worlds also carry the old static collision and pump parameters.
    const { layout, gain } = upright(session.seed)
    if (session.e.gain !== gain || session.e.layout.flare !== layout.flare) {
      Object.assign(session.e, { layout, gain })
      session.clock.meta.recent = []
      session.progress = null
    }
  } else if (request.rings && session.e.rings.length !== request.rings) {
    session = resumeOrStart(session, request.index, request.rings)
  }
  session.e.holdTicks = 180
  const b = readFileSync(request.actor)
  const model = loadActor(new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4))
  const { data, summary, bootstrap, controls } = collect(session, model, request.index)
  writeFileSync(request.rows, new Float32Array(data.flat()))
  console.log(JSON.stringify({ summary, bootstrap, controls, session }))
}
