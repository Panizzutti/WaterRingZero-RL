import * as T from './three.module.min.js'
// White ink on the rear moulding. Paths follow the fifth photo in a
// 940 x 860 coordinate system, independent of the live ring positions.
export function print(group, d) {
  const c = document.createElement('canvas')
  c.width = 2820
  c.height = 2580
  const ctx = c.getContext('2d')
  ctx.scale(3, 3)
  ctx.translate(-1472, -825)
  ctx.strokeStyle = ctx.fillStyle = '#fffcf3'
  ctx.lineWidth = 3.35
  ctx.lineCap = ctx.lineJoin = 'round'
  const line = (p) => ctx.stroke(new Path2D(p))
  const fill = (p) => ctx.fill(new Path2D(p))
  function oval(x, y, a, b, solid = false) {
    ctx.beginPath()
    ctx.ellipse(x, y, a, b, 0, 0, Math.PI * 2)
    if (solid) ctx.fill()
    else ctx.stroke()
  }
  ctx.font = 'bold 119px Georgia,serif'
  ctx.textAlign = 'center'
  for (const [i, t] of [...'HAPPYHOUR'].entries()) {
    const k = i - 4
    ctx.save()
    ctx.translate(1944 + k * 74 + (i >= 5 ? 9 : -6), 955 + 3.65 * k * k)
    ctx.rotate(0.102 * k)
    ctx.scale(0.78, 1.08)
    ctx.fillText(t, 0, 0)
    ctx.restore()
  }
  ctx.save()
  ctx.translate(1944, 0)
  line(
    'M-54 1216 C-154 1151 -114 1057 -59 1044 L46 1003 L66 1029 L110 1037 L103 1074 Q148 1160 54 1216 Q91 1236 75 1248 Q91 1279 64 1271 L71 1331 C72 1366 23 1325 0 1325 C-28 1325 -72 1366 -71 1327 L-60 1270 Q-88 1274 -77 1252 Q-88 1234 -54 1216Z',
  )
  line(
    'M-105 1103 Q-15 1072 106 1105 M-43 1106 C-62 1111 -32 1239 0 1239 C34 1239 61 1110 39 1104 Q0 1090 -43 1106 M-18 1244 Q0 1260 19 1244 M-57 1230L-61 1271 M57 1230L63 1272',
  )
  for (const sign of [-1, 1]) {
    ctx.save()
    ctx.scale(sign, 1)
    line('M22 1066 Q54 1036 94 1065 Q56 1048 22 1066')
    oval(46, 1064, 14, 12)
    oval(43, 1068, 6, 6, true)
    for (const [x, y, k] of [
      [137, 1048, 1],
      [174, 1082, 0.74],
    ]) {
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(k, k)
      fill('M0 16 C-43 -13 -14 -29 0 -16 C17 -32 39 -5 0 16')
      ctx.restore()
    }
    ctx.save()
    ctx.translate(-3, 0)
    line(
      'M138 1172 C113 1152 133 1095 181 1107 Q202 1108 207 1125 L231 1132 L235 1164 L253 1181 L246 1213 L253 1240 L233 1261 Q219 1304 195 1315 Q170 1347 112 1324 L107 1291 L113 1268 Q86 1212 138 1172Z',
    )
    line(
      'M210 1128 Q219 1152 183 1156 C189 1163 178 1173 173 1183 Q156 1158 138 1172 M176 1121 C134 1138 180 1160 163 1171 M185 1133 L183 1156 M120 1174 L113 1149 L108 1175 L95 1153 L106 1193 M124 1259 Q116 1279 152 1282 L166 1262 Q148 1268 145 1256 Q135 1266 124 1259Z M133 1272 Q146 1291 156 1269 M210 1145 Q266 1199 212 1268',
    )
    oval(203, 1197, 21, 36, true)
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    oval(194, 1186, 9, 21, true)
    oval(214, 1207, 6, 13, true)
    ctx.restore()
    line(
      'M219 1193 L240 1171 M220 1200 L247 1188 M223 1208 L244 1204 M188 1280 Q150 1294 128 1280 M209 1266 Q177 1238 189 1289 C196 1328 239 1282 224 1266 Q214 1276 209 1266 M222 1278 L256 1265 Q238 1303 273 1333 L222 1323 L206 1305 M218 1290 L243 1287 M215 1300 L240 1304 M116 1254 Q70 1212 104 1276 Q91 1295 112 1298',
    )
    for (let i = 0; i < 7; i++) {
      ctx.save()
      ctx.translate(114 + 15 * i, 1325 + 15 * Math.sin(0.53 * i))
      ctx.rotate(0.31 - 0.21 * i)
      line('M-10 -5 Q-17 19 0 22 Q14 22 7 -4')
      ctx.restore()
    }
    ctx.restore()
    line(
      'M132 1531 Q177 1397 316 1340 Q326 1337 326 1347 Q194 1402 150 1535 M323 1345 L323 1508 M27 1518 Q111 1522 176 1557 L162 1605 Q123 1628 85 1608 Q54 1623 17 1607 M32 1511 Q56 1490 82 1528',
    )
    for (const [x, y] of [
      [319, 1347],
      [268, 1373],
      [218, 1412],
      [176, 1456],
      [156, 1507],
    ])
      oval(x, y, 5, 5)
    oval(310, 1530, 25, 24)
    oval(308, 1530, 18, 18)
    oval(356, 1515, 32, 19)
    for (let i = 0; i < 6; i++)
      line(
        'M28 ' +
          (1534 + 12 * i) +
          ' Q59 ' +
          (1535 + i * 12) +
          ' 91 ' +
          (1544 + 12 * i) +
          ' M122 ' +
          (1543 + 12 * i) +
          ' l40 15',
      )
    line('M158 1591 q27 21 55 0 q30 15 46 -1 q31 13 48 -5 M70 1635 q22 16 54 0 q26 18 58 -3')
    ctx.restore()
  }
  line(
    'M-90 1528 Q-83 1483 42 1452 L43 1473 L94 1487 L75 1507 Q38 1455 -90 1528 M-30 1508 L30 1508 L16 1609 L-16 1609 Z M-22 1490 Q-6 1505 8 1488',
  )
  ctx.restore()
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  const ink = new T.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.165,
    depthWrite: false,
    color: 0xe9e5db,
  })
  const m = new T.Mesh(new T.PlaneGeometry(139, 128), ink)
  m.renderOrder = -10
  m.position.set(80, 65, -d - 0.1)
  group.add(m)
}
