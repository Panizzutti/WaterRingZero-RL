import { game } from '../src/physics/games.js'
import { actuators } from '../src/viewer/scene/arms.js'
import { housing, finishes } from '../src/viewer/scene/housing.js'
import * as T from '../src/viewer/scene/three.module.min.js'
import assert from 'node:assert/strict'
let count = 0,
  maxError = 0
for (const finish of finishes)
  for (let i = 0; i < 3; i++) {
    const { e } = game('train', i, true)
    const group = new T.Group()
    const rig = housing(group, e, finish)
    const update = actuators(group, rig)
    const hands = group.children.slice(-2)
    const probe = hands.map((h) => h.getObjectByName('thumb-pad'))
    const support = hands.map((h) => h.getObjectByName('rear-shoe'))
    const length = [null, null]
    for (const side of [0, 1])
      for (let tick = 0; tick <= 71; tick++) {
        e.tick = tick + side * 72
        for (const p of e.pumps) p.reload = 0
        e.pumps[side].reload = tick >= 18 ? Math.max(0, 54 - tick) : 0
        const f = { side, pressTick: 18 + side * 72 }
        update(e, tick >= 18 ? f : { side: null, pressTick: -999 }, f)
        group.updateMatrixWorld(true)
        for (let j = 0; j < 2; j++) {
          const p = probe[j].localToWorld(new T.Vector3(0, 0, -1))
          const at = support[j].localToWorld(new T.Vector3(0, 1.75, 0))
          const hand = hands[j]
          const a = hand.getObjectByName('first-link').position
          const joint = hand.getObjectByName('knuckle').position
          const end = hand.getObjectByName('thumb').position
          length[j] ??= [a.distanceTo(joint), joint.distanceTo(end)]
          assert(Math.abs(length[j][0] - a.distanceTo(joint)) < 0.00001)
          assert(Math.abs(length[j][1] - joint.distanceTo(end)) < 0.00001)
          const b = rig.buttons[j],
            t = b.position.clone()
          assert(Math.abs(at.x - t.x) < 1e-5 && Math.abs(at.y - t.y) < 1e-5)
          assert(Math.abs(at.z + rig.front + 7) < 1e-5)
          t.z += b.userData.tipZ
          assert(Number.isFinite(p.x + p.y + p.z))
          if (j === side && tick >= 18 && tick <= 54) {
            count++
            maxError = Math.max(maxError, p.distanceTo(t))
            assert(p.distanceTo(t) < 0.00001)
          } else if (j !== side) assert(p.z > t.z)
        }
      }
  }
console.log({ finishes: finishes.length, count, maxError })
