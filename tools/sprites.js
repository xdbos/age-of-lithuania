// Original models in the AoE2 manner: built in 3D, shot from 30 degrees above, saved as sprites.
import * as T from 'three'
import { LANDMARKS } from '../public/landmarks.js'

const post = (u, body) => fetch(u, { method: 'POST', body })
addEventListener('error', e => post('/log', 'ERROR ' + e.message + ' ' + e.lineno).then(() => post('/done')))
addEventListener('unhandledrejection', e => post('/log', 'ERROR ' + e.reason?.stack).then(() => post('/done')))

let seed = 7
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
const R = (a, b) => a + rnd() * (b - a)
const SS = 4

const gl = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
gl.setClearColor(0, 0)
gl.shadowMap.enabled = true
gl.shadowMap.type = T.PCFSoftShadowMap
const scene = new T.Scene()
scene.add(new T.HemisphereLight(0xfff2dd, 0x6a5a78, 1.9))
const sun = new T.DirectionalLight(0xffedc8, 3.6)
sun.position.set(190, 330, 120)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0008
sun.shadow.normalBias = 0.4
scene.add(sun)
const ground = new T.Mesh(new T.PlaneGeometry(2000, 2000), new T.ShadowMaterial({ color: 0x1c1020, opacity: 0.46 }))
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)
const cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 4000)

function shoot(obj, w, h, ay, ctx, x, y, k = 1) {
  gl.setSize(w * SS, h * SS, false)
  cam.left = -w / 2; cam.right = w / 2; cam.top = h - ay; cam.bottom = -ay
  cam.position.set(0, 1000, 1000 * Math.sqrt(3))
  cam.lookAt(0, 0, 0)
  cam.updateProjectionMatrix()
  const s = Math.max(w, h) * 0.8
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 1500 })
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(obj)
  gl.render(scene, cam)
  scene.remove(obj)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(gl.domElement, x, y, w * k, h * k)
}

// --- materials -------------------------------------------------------------
function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size
  draw(c.getContext('2d'), size)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8
  return t
}
const shade = (hex, k) => '#' + new T.Color(hex).multiplyScalar(k).getHexString()
const grain = (g, s, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = rnd() < .5 ? `rgba(0,0,0,${R(0, a)})` : `rgba(255,240,210,${R(0, a)})`; g.fillRect(R(0, s), R(0, s), R(1, 4), R(1, 4)) } }
const tiles = col => canvasTex(128, (g, s) => {
  g.fillStyle = shade(col, .35); g.fillRect(0, 0, s, s)
  for (let r = 0; r < 8; r++) for (let c = -1; c < 8; c++) {
    g.fillStyle = shade(col, R(.65, 1.35)); g.fillRect(c * 16 + (r % 2) * 8 + 1, r * 16, 14, 13)
  }
  grain(g, s, 250, .16)
})
const planks = col => canvasTex(128, (g, s) => {
  for (let i = 0; i < 8; i++) {
    g.fillStyle = shade(col, R(.7, 1.25)); g.fillRect(0, i * 16, s, 16)
    g.fillStyle = 'rgba(20,10,0,.6)'; g.fillRect(0, i * 16, s, 2.5)
    for (let k = 0; k < 10; k++) { g.fillStyle = `rgba(40,20,5,${R(.05, .25)})`; g.fillRect(R(0, s), i * 16 + R(3, 14), R(10, 50), 1) }
  }
})
const stones = col => canvasTex(128, (g, s) => {
  g.fillStyle = shade(col, .42); g.fillRect(0, 0, s, s)
  for (let r = 0; r < 10; r++) for (let x = -R(0, 16); x < s;) { const w = R(9, 22); g.fillStyle = shade(col, R(.7, 1.25)); g.fillRect(x, r * 12.8 + 1, w - 2, 10.8); x += w }
  grain(g, s, 300, .18)
})
const plaster = canvasTex(128, (g, s) => {
  g.fillStyle = '#d9c7a0'; g.fillRect(0, 0, s, s); grain(g, s, 700, .12)
  g.fillStyle = '#4a2f1b'
  for (const x of [0, 42, 85, 121]) g.fillRect(x, 0, 7, s)
  for (const y of [0, 60, 121]) g.fillRect(0, y, s, 7)
})
const hide = canvasTex(128, (g, s) => {
  g.fillStyle = '#8f6a43'; g.fillRect(0, 0, s, s)
  for (let i = 0; i < 26; i++) { g.fillStyle = shade(['#9a7650', '#6f4c2c', '#b59468', '#84603c'][i % 4], R(.8, 1.15)); g.beginPath(); g.ellipse(R(0, s), R(0, s), R(10, 26), R(9, 20), R(0, 3), 0, 7); g.fill(); g.strokeStyle = 'rgba(30,15,5,.55)'; g.lineWidth = 2; g.stroke() }
  grain(g, s, 400, .15)
})
const iron = canvasTex(128, (g, s) => {
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    g.fillStyle = shade('#84888c', R(.72, 1.15)); g.fillRect(c * 32, r * 32, 32, 32)
    g.strokeStyle = '#2c2a2a'; g.lineWidth = 3; g.strokeRect(c * 32, r * 32, 32, 32)
    g.fillStyle = '#d8d4c8'; for (const [a, b] of [[6, 6], [24, 6], [6, 24], [24, 24]]) g.fillRect(c * 32 + a, r * 32 + b, 3, 3)
  }
  grain(g, s, 300, .2)
})
const cloth = canvasTex(64, (g, s) => { g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(30,15,20,${R(.05, .3)})`; g.fillRect(R(0, s), R(0, s), R(2, 9), R(3, 14)) } })
const M = (color, map = null, o) => new T.MeshStandardMaterial({ color, map, roughness: .85, metalness: 0, side: T.DoubleSide, ...o })
const REDROOF = M(0xffffff, tiles('#b5432a')), BROWNROOF = M(0xffffff, tiles('#8a4a2c')), DARKROOF = M(0xffffff, tiles('#5d5048')), THATCH = M(0xffffff, planks('#b0935a'))
const BRICK = M(0xffffff, stones('#a8573c')), STONE = M(0xffffff, stones('#a39a8a')), WHITE = M(0xffffff, stones('#e2dccb'))
const PLASTER = M(0xffffff, plaster), PLANK = M(0xffffff, planks('#8f643a')), DARKPLANK = M(0xffffff, planks('#5f412a'))
const HIDE = M(0xffffff, hide), IRON = M(0xffffff, iron, { roughness: .5, metalness: .25 }), STEEL = M(0xc4c9cf, null, { roughness: .35, metalness: .35 })
const WOOD = M(0x8a5f36), DWOOD = M(0x4d3320), DARK = M(0x1d1714), GOLD = M(0xe8b93a, null, { roughness: .4, metalness: .3 })

// --- primitives ------------------------------------------------------------
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
const box = (w, h, d, m, x, y, z) => mesh(new T.BoxGeometry(w, h, d), m, x, y, z)
const cyl = (a, b, h, m, x, y, z, n = 14) => mesh(new T.CylinderGeometry(a, b, h, n), m, x, y, z)
const ball = (r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = mesh(new T.SphereGeometry(r, 14, 10), m, x, y, z); o.scale.set(sx, sy, sz); return o }
const rot = (o, x = 0, y = 0, z = 0) => (o.rotation.set(x, y, z), o)
const grp = (...c) => { const g = new T.Group(); for (const o of c.flat(3)) if (o) g.add(o); return g }
const at = (o, x, y, z) => (o.position.set(x, y, z), o)
const turn = (o, a) => { const g = grp(o); g.rotation.y = a; return g }
const bar = (a, b, r, m) => { // cylinder from point a to point b
  const A = new T.Vector3(...a), B = new T.Vector3(...b), o = cyl(r, r, A.distanceTo(B), m, 0, 0, 0, 8)
  o.position.copy(A).add(B).multiplyScalar(.5)
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize()); return o
}
// Box whose texture keeps a constant size, so big walls do not get big bricks.
const tbox = (w, h, d, m, x, y, z, unit = 34) => {
  const o = box(w, h, d, m, x, y, z), uv = o.geometry.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let i = 0; i < uv.count; i++) { const [a, b] = dims[i >> 2]; uv.setXY(i, uv.getX(i) * a / unit, uv.getY(i) * b / unit) }
  return o
}
const gable = (w, d, h, roof, wall, y, over = 4) => { // ridge along x
  const s = Math.hypot(d / 2 + over, h * (1 + over / (d / 2))), a = Math.atan2(h, d / 2), g = []
  for (const k of [1, -1]) {
    const p = tbox(w + over * 2, 2.2, s, roof, 0, y + h - Math.sin(a) * s / 2 + 1, k * Math.cos(a) * s / 2, 30)
    p.rotation.x = k * a; g.push(p)
  }
  const tri = new T.Shape([new T.Vector2(-d / 2, 0), new T.Vector2(d / 2, 0), new T.Vector2(0, h)])
  const t = mesh(new T.ExtrudeGeometry(tri, { depth: w, bevelEnabled: false }), wall, -w / 2, y, 0)
  t.rotation.y = Math.PI / 2
  const uv = t.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 34, uv.getY(i) / 34)
  return grp(g, t, box(w + over * 2 + 1, 2, 3, DWOOD, 0, y + h + 1.5, 0))
}
const pyr = (w, h, m, y, n = 4) => {
  const c = mesh(new T.ConeGeometry(w * (n === 4 ? .7071 : .5), h, n), m, 0, y + h / 2, 0), uv = c.geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.round(w * 4 / 34), uv.getY(i) * h / 30)
  if (n === 4) c.rotation.y = Math.PI / 4
  return c
}
const windows = (w, d, y, n) => grp(Array.from({ length: n }, (_, i) => { const x = (i + .5) / n * w - w / 2; return [box(4, 7, 1, DARK, x, y, d / 2 + .3), box(6, 1.4, 1.6, WOOD, x, y - 4, d / 2 + .4)] }))
const battlements = (w, d, y, m) => {
  const g = []
  for (let x = -w / 2 + 2.5; x <= w / 2 - 2; x += 8) g.push(box(5, 6, 3, m, x, y + 3, d / 2 - 1.5), box(5, 6, 3, m, x, y + 3, -d / 2 + 1.5))
  for (let z = -d / 2 + 2.5; z <= d / 2 - 2; z += 8) g.push(box(3, 6, 5, m, w / 2 - 1.5, y + 3, z), box(3, 6, 5, m, -w / 2 + 1.5, y + 3, z))
  return grp(g)
}
const flag = (h, col, x, y, z) => at(grp(cyl(.7, .7, h, DWOOD, 0, h / 2, 0, 6), box(13, 8, .6, M(col), 7, h - 5, 0)), x, y, z)

// --- scouts ----------------------------------------------------------------
const FACTIONS = [
  { name: 'Lithuanians', c: 0x1fa43a, e: 0xffd84a, coat: 0x6b4022, helm: 'point', mark: 'double' },
  { name: 'Poles', c: 0xd8182a, e: 0xffffff, coat: 0x3a2a22, helm: 'point', mark: 'bar', wings: true },
  { name: 'Teutons', c: 0xe8e6e0, e: 0x141414, coat: 0x2a2421, helm: 'great', mark: 'cross' },
  { name: 'Franks', c: 0x1f48d8, e: 0xf2c53d, coat: 0xd8d2c6, helm: 'kettle', mark: 'bar' },
  { name: 'Vikings', c: 0x16b8c8, e: 0xf4efe2, coat: 0x9a6a3a, helm: 'round', mark: 'cross', round: true },
  { name: 'Byzantines', c: 0x8a2bd0, e: 0xf2c53d, coat: 0x8f8a84, helm: 'plume', mark: 'cross' },
  { name: 'Mongols', c: 0xf07a18, e: 0x40200c, coat: 0xb58a55, helm: 'fur', mark: 'dot', round: true },
  { name: 'Slavs', c: 0xf0cf1c, e: 0xa81c1c, coat: 0x4a2c1a, helm: 'point', mark: 'bar' },
]
function scout(f, ph) {
  const coat = M(f.coat, cloth), dk = M(new T.Color(f.coat).multiplyScalar(.45)), C = M(f.c, cloth), E = M(f.e), skin = M(0xc98f66), mail = M(0x8b8f96, null, { roughness: .5, metalness: .3 })
  const t = ph * Math.PI * 2, bob = Math.sin(t) * 1.6, pitch = Math.sin(t + .8) * .07, H = []
  H.push(ball(8, coat, -8, 24, 0, 1.15, 1, .82), ball(7.6, coat, 8, 24.5, 0, 1.1, 1.05, .8), ball(7.2, coat, 0, 23.6, 0, 1.5, .95, .82))
  const neck = cyl(3.2, 5.4, 16, coat, 16, 32, 0); neck.rotation.z = -.72; neck.scale.z = .72; H.push(neck)
  const head = cyl(2.1, 3.5, 12, coat, 25, 36.5, 0); head.rotation.z = -2.05; head.scale.z = .75; H.push(head)
  H.push(ball(2.6, dk, 29.5, 34, 0, 1, .85, .8), ball(3.4, coat, 21.5, 38, 0))
  for (const z of [-1.8, 1.8]) H.push(rot(mesh(new T.ConeGeometry(1.1, 4.5, 6), coat, 20, 42.5, z), 0, 0, .15))
  for (let i = 0; i < 6; i++) H.push(ball(2.3, dk, 19.2 - i * 2.2, 40.5 - i * 2.2, 0, 1, 1.2, .5))
  for (let i = 0; i < 6; i++) H.push(ball(2.6 - i * .22, dk, -17 - i * 2.6, 28 - i * i * .28 + Math.sin(t - i * .6) * i * .3, 0, 1.3, 1, .7))
  // Legs: hip swing, plus a knee that folds on the way forward.
  for (const [x, z, o] of [[10, 3.6, 0], [11, -3.6, .12], [-10, 3.6, .5], [-9, -3.6, .62]]) {
    const a = (ph + o) * Math.PI * 2, low = at(grp(cyl(1.7, 1.2, 11, dk, 0, -5.5, 0, 8), box(3.4, 2.2, 2.8, DARK, .5, -11.2, 0)), 0, -10, 0)
    low.rotation.z = Math.max(0, Math.cos(a)) * (x > 0 ? -1.15 : .7) * (x > 0 ? 1 : -1)
    const up = at(grp(cyl(3.2, 1.8, 11, coat, 0, -5, 0, 8), low), x, 22, z); up.rotation.z = Math.sin(a) * .75; H.push(up)
  }
  // Saddlecloth in player colour, with a light hem.
  for (const z of [1, -1]) H.push(rot(box(17, 12, 1, C, -2, 24, z * 7), z * -.16), rot(box(17, 2, 1.3, E, -2, 18, z * 8), z * -.16), box(7, 7, 1, C, 11.5, 25, z * 6.6))
  H.push(box(17, 1.6, 12, C, -2, 31, 0), box(9, 3, 8, DWOOD, -1, 32.4, 0))
  const P = [cyl(4.1, 5, 12, mail, -1, 41, 0), cyl(4.4, 5.4, 9, C, -1, 40, 0), box(10.3, 1.4, 8.5, DWOOD, -1, 36, 0), ball(3.5, skin, -.4, 50.5, 0)]
  for (const z of [1, -1]) P.push(bar([-1, 35, z * 4], [5, 28, z * 7.6], 2.3, M(0x5c4630)), bar([5, 28, z * 7.6], [3.5, 19, z * 8], 1.9, DWOOD), ball(2.7, mail, -1, 45.5, z * 5))
  P.push(bar([-1, 45, 5], [7, 40, 7], 1.7, mail), bar([-1, 45, -5], [8, 40, -3], 1.7, mail), ball(1.6, skin, 8, 40, 7))
  if (f.helm === 'fur') P.push(cyl(4.8, 5, 3.5, M(0x5a3a20), -.4, 52.5, 0), mesh(new T.ConeGeometry(3.6, 7, 10), C, -.4, 57, 0))
  else if (f.helm === 'great') P.push(cyl(4, 4.1, 8, STEEL, -.4, 51.5, 0), box(.8, 1.2, 6, DARK, 3.6, 52, 0))
  else {
    P.push(ball(4.1, STEEL, -.6, 51.8, 0, 1, .95, 1))
    if (f.helm === 'point') P.push(mesh(new T.ConeGeometry(2.7, 7, 10), STEEL, -.6, 57.5, 0), cyl(4.2, 5, 5, mail, -1.6, 48.5, 0))
    if (f.helm === 'kettle') P.push(cyl(6, 6.4, 1.1, STEEL, -.6, 52, 0))
    if (f.helm === 'plume') for (let i = 0; i < 5; i++) P.push(ball(1.8, C, 2 - i * 1.8, 57 - i * i * .25, 0))
    if (f.helm === 'round') P.push(box(5, 2, 2, GOLD, 1.8, 51.6, 0))
  }
  P.push(rot(box(1.2, 15, 9, C, -7.5, 39, 0), 0, 0, -.38 + Math.sin(t) * .08))
  if (f.wings) for (const z of [-4.5, 4.5]) for (let i = 0; i < 7; i++) P.push(rot(box(5, 2, .8, M(i % 2 ? 0xffffff : 0xd8d0c4), -9 - Math.sin(i / 2.2) * 2.5, 42 + i * 3.2, z), 0, 0, .7))
  // Shield on the left arm (away from +z), lance in the right hand.
  const sh = f.round ? cyl(6.6, 6.6, 1.3, C, 0, 0, 0, 20) : mesh(new T.ExtrudeGeometry(new T.Shape([[-5, 6], [5, 6], [5, 0], [0, -9], [-5, 0]].map(p => new T.Vector2(...p))), { depth: 1.3, bevelEnabled: false }), C)
  if (f.round) sh.rotation.x = Math.PI / 2
  const mk = f.mark === 'bar' ? [box(2.4, 12, 1, E)] : f.mark === 'dot' ? [ball(2.6, E, 0, 0, .3, 1, 1, .5)] : [box(2, 12, 1, E), box(8, 2, 1, E, 0, 1.6, 0), f.mark === 'double' && box(5.5, 1.8, 1, E, 0, 4.6, 0)]
  P.push(at(grp(sh, at(grp(mk), 0, 0, -.5)), 2, 40, -8.8))
  P.push(bar([9, 22, 8], [4, 72, 8], .75, WOOD), rot(mesh(new T.ConeGeometry(1.6, 6, 8), STEEL, 3.7, 75, 8), 0, 0, .1))
  P.push(rot(box(10, 5.5, .6, C, -1.2, 67, 8), 0, Math.sin(t) * .25, .1), rot(box(10, 1.4, .8, E, -1.2, 67, 8), 0, Math.sin(t) * .25, .1))
  const body = grp(H, P); body.position.y = bob; body.rotation.z = pitch; body.scale.setScalar(.9)
  return grp(body)
}

// --- rams ------------------------------------------------------------------
const CITIES = [['Vilnius', 0xd8182a], ['Kaunas', 0x1fa43a], ['Klaipėda', 0x1f58e8], ['Panevėžys', 0x8a2bd0], ['Alytus', 0xf07a18], ['Druskininkai', 0x16b8c8]]
function ram(type, col, ph) { // 0 battering, 1 capped, 2 siege
  const big = type === 2, L = [54, 60, 70][type], W = [25, 27, 32][type], H = [31, 34, 40][type], C = M(col, cloth), g = [], base = 9
  const log = Math.sin(ph * Math.PI * 2) * 3.5
  for (const z of [1, -1]) {
    g.push(box(L, 4, 3.5, PLANK, 0, base, z * W / 2))
    for (const x of big ? [-L * .36, 0, L * .36] : [-L * .34, L * .34]) {
      const r = big ? 9 : 8.5
      const wheel = at(grp(rot(cyl(r, r, 3.4, PLANK, 0, 0, 0, 20), Math.PI / 2), mesh(new T.TorusGeometry(r, 1.1, 6, 20), big ? STEEL : DWOOD, 0, 0, z * 1.5),
        [0, 1].map(i => rot(box(r * 1.9, 1.8, 1, DWOOD, 0, 0, z * 1.9), 0, 0, i * Math.PI / 2)), ball(2, STEEL, 0, 0, z * 2.4)), x, r, z * (W / 2 + 4))
      wheel.rotation.z = -ph * Math.PI / 2; g.push(wheel)
    }
    for (const x of [-L / 2 + 2, 0, L / 2 - 2]) g.push(bar([x, base, z * W / 2], [x, H, 0], 1.7, DWOOD))
    // Roof side: hides, planks with iron straps, or riveted plates.
    const s = Math.hypot(W / 2 + 4, H - base), side = grp(tbox(L + 3, 2, s, [HIDE, PLANK, IRON][type], 0, 0, 0, type ? 30 : 46))
    if (type === 1) for (const x of [-L * .4, -L * .13, L * .13, L * .4]) side.add(box(3, 1, s, STEEL, x, 1.4, 0))
    if (type === 0) for (let i = 0; i < 6; i++) side.add(box(R(5, 9), 1, R(3, 6), HIDE, (i + .5) / 6 * L - L / 2, 0, z * (s / 2 + 1)))
    side.add(box([9, 11, 15][type], 1, s * .78, C, -L * .02, 1.9, 0), box([3, 3.5, 5][type], 1.1, s * .5, M(0xf2e6c4), -L * .02, 2.1, 0))
    at(side, 0, (H + base) / 2 + 1, z * (W / 2 + 4) / 2); side.rotation.x = z * Math.atan2(H - base, W / 2 + 4); g.push(side)
  }
  g.push(rot(cyl(1.8, 1.8, L + 7, DWOOD, 0, H + 2, 0), 0, 0, Math.PI / 2))
  g.push(rot(cyl(4.2, 4.2, L + 14, WOOD, 9 + log, 15.5, 0), 0, 0, Math.PI / 2), rot(cyl(5.1, 5.1, 8, STEEL, L / 2 + 12 + log, 15.5, 0), 0, 0, Math.PI / 2))
  g.push(rot(mesh(new T.ConeGeometry(5, 8, 12), STEEL, L / 2 + 20 + log, 15.5, 0), 0, 0, -Math.PI / 2))
  if (big) for (const z of [1, -1]) g.push(rot(mesh(new T.TorusGeometry(4, 1.6, 8, 12, 4.8), GOLD, L / 2 + 13 + log, 17, z * 5.6), 0, 0, 1))
  for (const x of [-9, L / 2 - 5]) g.push(bar([x, H - 2, 0], [x + log, 18, 0], .7, M(0xcbb68a)))
  g.push(flag(22, col, -L / 2 + 4, H, 0))
  return grp(g)
}

// --- scenery ---------------------------------------------------------------
const V = (x, y, z) => new T.Vector3(x, y, z)
function leaves(points, size, cols, tilt) { // many small facets read as foliage once scaled down
  const pos = [], col = [], c = new T.Color()
  for (const [p, n] of points) {
    c.set(cols[rnd() * cols.length | 0]).multiplyScalar(R(.7, 1.25))
    const s = size * R(.7, 1.3), u = V(R(-1, 1), R(-1, 1), R(-1, 1)).cross(n).normalize(), v = n.clone().cross(u).normalize().lerp(V(0, -1, 0), tilt)
    for (const [a, b] of [[-.5, -.5], [.5, -.5], [0, .8]]) { pos.push(p.x + (u.x * a + v.x * b) * s, p.y + (u.y * a + v.y * b) * s, p.z + (u.z * a + v.z * b) * s); col.push(c.r, c.g, c.b) }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals()
  return mesh(g, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 1 }))
}
const dim = (col, k) => M(new T.Color(col).multiplyScalar(k))
const rndDir = (y0 = -1) => V(R(-1, 1), R(y0, 1), R(-1, 1)).normalize()
function pine(h, w, cols) {
  const pts = [], layers = Math.round(h / 8)
  for (let l = 0; l < layers; l++) {
    const f = l / layers, y0 = h * .16 + f * h * .84, r = w * (1 - f) * R(.85, 1.12) + 1
    for (let i = 0; i < 150 * (1 - f) + 14; i++) { const a = R(0, 6.28), k = Math.sqrt(rnd()), q = r * k * (1 + .2 * Math.sin(a * 7 + l)); pts.push([V(Math.cos(a) * q, y0 + (1 - k) * h * .13, Math.sin(a) * q), V(Math.cos(a), .8, Math.sin(a)).normalize()]) }
  }
  return grp(cyl(1.4, 2.4, h * .5, DWOOD, 0, h * .25, 0), mesh(new T.ConeGeometry(w * .6, h * .8, 10), dim(cols[0], .45), 0, h * .56, 0), leaves(pts, 4.6, cols, .65))
}
function oak(h, w, cols, bark = DWOOD) {
  const pts = [], g = [cyl(1.6, 3, h * .6, bark, 0, h * .3, 0)]
  for (let b = 0; b < 8; b++) {
    const a = b * 2.4, k = b < 7 ? w * .55 : 0, r = w * R(.42, .58), c = V(Math.cos(a) * k * R(.6, 1), h * R(.55, .8) + (b === 7 ? h * .12 : 0), Math.sin(a) * k * R(.6, 1))
    g.push(bar([0, h * .3, 0], c.toArray(), 1, bark), ball(r * .82, dim(cols[0], .4), c.x, c.y, c.z))
    for (let i = 0; i < 170; i++) { const n = rndDir(); pts.push([c.clone().addScaledVector(n, r * R(.85, 1.1)), n]) }
  }
  return grp(g, leaves(pts, 4.2, cols, .15))
}
const PINE = ['#2f5230', '#274a33', '#3b6136', '#4b6f3c'], PINE2 = ['#31584a', '#3d6a55', '#274b40'], OAK = ['#4f7a26', '#63902f', '#3f661f', '#7da23c'], AUT = ['#8a8a2a', '#a3852a', '#6d7d26'], BIRCH = ['#7fa03a', '#97b04a', '#68892f']
const Q = Math.PI / 4
const house = (w, d, h, rh, roof, wall, n = 3) => grp(tbox(w, h, d, wall, 0, h / 2, 0), tbox(w + 2, 5, d + 2, STONE, 0, 2.5, 0), gable(w, d, rh, roof, wall, h), windows(w - 10, d, h * .62, n), box(7, 12, 1, DWOOD, -w * .12, 6, d / 2 + 1.2), tbox(6, rh + 8, 6, STONE, w * .25, h + rh * .6 + 4, -d * .18))
const tower = (w, h, wall, roof, rh, n = 4) => grp(
  n === 4 ? tbox(w, h, w, wall, 0, h / 2, 0) : cyl(w / 2, w / 2 + 2, h, wall, 0, h / 2, 0, 20),
  n === 4 ? tbox(w + 5, 8, w + 5, wall, 0, h, 0) : cyl(w / 2 + 3, w / 2 + 3, 8, wall, 0, h, 0, 20),
  pyr(w + 12, rh, roof, h + 4, n), box(3, 8, w + 1, DARK, 0, h * .66, 0), box(w + 1, 8, 3, DARK, 0, h * .66, 0))
const rocks = (n, r, s) => grp(Array.from({ length: n }, () => { const a = R(0, 6.28), k = r * Math.sqrt(rnd()); return rot(mesh(new T.DodecahedronGeometry(R(s * .5, s), 0), dim(0x8d8378, R(.7, 1.1)), Math.cos(a) * k, s * .2, Math.sin(a) * k), R(0, 3), R(0, 3)) }))
const church = (wall, roof) => grp(house(64, 30, 30, 24, roof, wall, 4), at(tower(22, 62, wall, roof, 40), 38, 0, 0), at(grp(box(1.4, 12, 1.4, GOLD), box(7, 1.4, 1.4, GOLD, 0, 2, 0)), 38, 111, 0))
function bush() {
  const p = []
  for (let b = 0; b < 4; b++) { const c = V(R(-9, 9), 5, R(-7, 7)); for (let i = 0; i < 110; i++) { const n = rndDir(0); p.push([c.clone().addScaledVector(n, R(5, 8)), n]) } }
  return leaves(p, 3.6, OAK, .1)
}
function mill() {
  const sails = grp([0, 1, 2, 3].map(i => rot(grp(box(3, 46, 1.5, DWOOD, 0, 24, 0), box(12, 36, .8, THATCH, 5, 28, 0)), 0, 0, i * Math.PI / 2 + .4)))
  return grp(cyl(14, 21, 58, PLASTER, 0, 29, 0, 8), cyl(22, 23, 9, STONE, 0, 4, 0, 8), pyr(36, 22, REDROOF, 58, 8), at(sails, 0, 62, 21))
}
const stall = (x, c) => at(grp(box(20, 1.5, 16, M(c), 0, 18, 0), box(6, 1.8, 16.4, M(0xf4ecd8), 0, 18, 0), [-8, 8].map(q => box(1.5, 18, 1.5, DWOOD, q, 9, 6)), box(16, 7, 8, PLANK, 0, 4, 0)), x, 0, 34)
function castle() {
  const t = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => at(tower(28, 66, BRICK, REDROOF, 36, 16), x * 42, 0, z * 42))
  return grp(tbox(84, 40, 84, BRICK, 0, 20, 0), battlements(84, 84, 40, BRICK), t, at(tower(36, 96, BRICK, REDROOF, 40), -4, 0, -4), box(16, 24, 2, DARK, 0, 12, 43), flag(34, 0xf0cf1c, -4, 138, -4))
}
function gediminas() { // the tower on its hill in Vilnius
  const p = []
  for (let i = 0; i < 3200; i++) { const q = R(0, 6.28), k = R(.36, 1); p.push([V(Math.cos(q) * 108 * k, 101 * (1 - k) + 2, Math.sin(q) * 108 * k), V(Math.cos(q), 1, Math.sin(q)).normalize()]) }
  const top = grp(cyl(21, 25, 34, BRICK, 0, 17, 0, 8), cyl(18, 20, 20, BRICK, 0, 44, 0, 8), cyl(15, 17, 18, BRICK, 0, 62, 0, 8),
    Array.from({ length: 8 }, (_, i) => box(4, 6, 4, BRICK, Math.cos(i * Q) * 14, 73, Math.sin(i * Q) * 14)), [-1, 1].map(s => box(4, 9, 3, DARK, s * 8, 20, 22)), flag(34, 0xf0cf1c, 0, 70, 0))
  return grp(cyl(36, 110, 66, dim(0x6f8a3a, 1), 0, 33, 0, 40), leaves(p, 6, OAK, .2), cyl(38, 41, 5, STONE, 0, 66, 0, 24), at(top, 0, 66, 0))
}
const trakai = () => grp(cyl(118, 124, 6, M(0x8fa04a), 0, 1, 0, 40), rocks(30, 120, 8), turn(grp(tbox(110, 26, 92, BRICK, 0, 16, 0), battlements(110, 92, 29, BRICK),
  [[-1, 1], [1, 1], [1, -1]].map(([x, z]) => at(tower(27, 48, BRICK, REDROOF, 30, 16), x * 52, 3, z * 43)), at(house(50, 34, 50, 26, REDROOF, BRICK, 3), -14, 4, -18), at(tower(30, 98, BRICK, REDROOF, 36), -42, 4, -20), box(14, 20, 2, DARK, 10, 13, 47)), Q))
function crosses() { // Hill of Crosses near Šiauliai
  const p = []
  for (let i = 0; i < 1500; i++) { const a = R(0, 6.28), k = Math.sqrt(rnd()); p.push([V(Math.cos(a) * 88 * k, 24 * (1 - k * k), Math.sin(a) * 68 * k), V(Math.cos(a) * k, 1, Math.sin(a) * k).normalize()]) }
  const hill = mesh(new T.SphereGeometry(88, 30, 10, 0, 6.2832, 0, Math.PI / 2), M(0x7f9440)); hill.scale.set(1, .27, .78)
  const g = [hill, leaves(p, 5, OAK, .2)]
  for (let i = 0; i < 90; i++) { const a = R(0, 6.28), k = Math.sqrt(rnd()), x = Math.cos(a) * 74 * k, z = Math.sin(a) * 56 * k, h = R(12, 34), y = 22 * (1 - k * k) + 2, m = [WOOD, DWOOD, M(0xe8e0d0)][i % 3]; g.push(box(2, h, 2, m, x, y + h / 2, z), box(h * .45, 2, 2, m, x, y + h * .72, z)) }
  return grp(g)
}
const lighthouse = () => grp(rocks(14, 26, 11), cyl(10, 15, 96, WHITE, 0, 48, 0, 18), cyl(14, 13, 4, DWOOD, 0, 98, 0, 18), cyl(8, 8, 14, M(0xffe9a0, null, { emissive: 0xffc040, emissiveIntensity: .8 }), 0, 107, 0, 12), pyr(24, 14, REDROOF, 114, 12))
// --- landmarks and regional buildings ---------------------------------------
const CREAM = M(0xf0ebdf), CONCRETE = M(0xc9c5bb), TURF = M(0x6f8a3a), WATER = M(0x4a77a0, null, { roughness: .3 }), HAY = M(0xc9a54a)
const logs = col => canvasTex(128, (g, s) => {
  for (let i = 0; i < 8; i++) { const y = i * 16, gr = g.createLinearGradient(0, y, 0, y + 16); gr.addColorStop(0, shade(col, .55)); gr.addColorStop(.45, shade(col, R(1.05, 1.25))); gr.addColorStop(1, shade(col, .5)); g.fillStyle = gr; g.fillRect(0, y, s, 16) }
  grain(g, s, 300, .12)
})
const LOGS = M(0xffffff, logs('#7d5634')), GREYLOGS = M(0xffffff, logs('#7a6a58')), SHINGLE = M(0xffffff, planks('#5f5246')), REED = M(0xffffff, planks('#8a8068')), FIELDSTONE = M(0xffffff, stones('#8f8a80'))
const LIT = M(0xffe9a0, null, { emissive: 0xffc040, emissiveIntensity: .35 })
const statue = (x, y, z, s = 1, m = CREAM) => grp(cyl(1.6 * s, 2.3 * s, 7 * s, m, x, y + 3.5 * s, z, 8), ball(1.7 * s, m, x, y + 8.6 * s, z))
const columns = (n, w, h, z, y = 0, r = 2.3) => Array.from({ length: n }, (_, i) => cyl(r, r + .3, h, CREAM, (i / (n - 1) - .5) * w, y + h / 2, z, 10))
const ridgeGable = (len, d, h, roof, wall, y) => turn(gable(len, d, h, roof, wall, y), Math.PI / 2) // ridge running front to back
const cross = (x, y, z, m = GOLD, s = 1) => grp(box(1.4 * s, 12 * s, 1.4 * s, m, x, y + 6 * s, z), box(7 * s, 1.4 * s, 1.4 * s, m, x, y + 8 * s, z))
const sideWindows = (d, w, y, n, h = 10) => grp(Array.from({ length: n }, (_, i) => { const z = (i + .5) / n * d - d / 2; return [-1, 1].map(s => box(1, h, 5, DARK, s * (w / 2 + .3), y, z)) }))

function cathedral() { // Vilnius Cathedral and its bell tower
  const belfry = grp(tbox(24, 36, 24, CREAM, 0, 18, 0), tbox(19, 22, 19, CREAM, 0, 47, 0), cyl(8.5, 9.5, 16, CREAM, 0, 66, 0, 8), [0, 1].map(i => box(i ? 20 : 4, 10, i ? 4 : 20, DARK, 0, 47, 0)),
    ball(9, DARKROOF, 0, 74, 0, 1, .9, 1), cyl(2.5, 3, 6, CREAM, 0, 84, 0, 8), cross(0, 86, 0))
  return turn(grp(tbox(66, 34, 104, CREAM, 0, 17, 0), ridgeGable(104, 66, 15, DARKROOF, CREAM, 34), sideWindows(80, 66, 18, 5, 12),
    columns(6, 54, 31, 58, 2), tbox(64, 5, 14, CREAM, 0, 35.5, 58), at(ridgeGable(14, 64, 12, DARKROOF, CREAM, 38), 0, 0, 58), box(10, 17, 1, DARK, 0, 9, 52.6), tbox(70, 2, 12, STONE, 0, 1, 70),
    statue(0, 50, 64, 1.1), statue(-29, 40, 64), statue(29, 40, 64), at(belfry, 64, 0, 52)), -.55)
}
function gate() { // Gate of Dawn: a city gate with a chapel above
  const wall = s => at(grp(tbox(48, 26, 12, BRICK, 0, 13, 0), battlements(48, 12, 26, BRICK)), s * 47, 0, -4)
  return turn(grp(wall(-1), wall(1), tbox(46, 44, 16, CREAM, 0, 22, 0), box(15, 22, 2, DARK, 0, 11, 8.2), cyl(7.5, 7.5, 2, DARK, 0, 22, 8.2, 16).rotateX(Math.PI / 2),
    [-13, 0, 13].map(x => box(6, 9, 1, LIT, x, 33, 8.3)), tbox(48, 3, 17, CREAM, 0, 45.5, 0),
    Array.from({ length: 7 }, (_, i) => box(5.2, 6 + (i % 2) * 5, 3, CREAM, (i - 3) * 6.6, 50 + (i % 2) * 2.5, 6.5)), box(9, 9, 1, GOLD, 0, 54, 8.2),
    at(gable(30, 26, 11, REDROOF, CREAM, 44), 0, 0, -11)), -.25)
}
function anne() { // St Anne's Church, red brick gothic, and the Bernardine bell tower
  const spire = (x, z, h, r) => grp(cyl(r, r * 1.1, h * .62, BRICK, x, h * .31, z, 8), pyr(r * 2.3, h * .42, BRICK, h * .6, 8).translateX(x).translateZ(z), ball(r * .45, BRICK, x, h * 1.03, z))
  return turn(grp(tbox(30, 34, 46, BRICK, 0, 17, -8), ridgeGable(46, 30, 26, DARKROOF, BRICK, 34), sideWindows(36, 30, 18, 3, 16),
    tbox(40, 46, 8, BRICK, 0, 23, 19), tbox(16, 14, 8, BRICK, 0, 53, 19), [-11, 0, 11].map(x => box(x ? 4 : 6, x ? 20 : 26, 1, DARK, x, x ? 26 : 22, 23.3)),
    spire(0, 19, 88, 4.2), [-1, 1].map(s => [spire(s * 18, 19, 74, 3.6), spire(s * 8, 22, 60, 2.6)]), at(tower(16, 52, BRICK, DARKROOF, 28), -40, 0, -14)), -.35)
}
const townhall = () => turn(grp(tbox(66, 24, 34, CREAM, 0, 12, 0), gable(66, 34, 14, REDROOF, CREAM, 24), windows(58, 34, 17, 7), windows(58, 34, 7, 7),
  tbox(16, 52, 16, CREAM, 0, 26, 11), tbox(13, 18, 13, CREAM, 0, 61, 11), box(14, 6, 1, DARK, 0, 61, 17.6), tbox(11, 10, 11, CREAM, 0, 75, 11), pyr(10, 26, DARKROOF, 80, 8).translateZ(11), ball(1.8, GOLD, 0, 107, 11)), -.5)
function meridianas() { // the three-masted training ship moored in Klaipėda
  const yards = (x, top) => [top - 12, top - 26, top - 40].map((y, i) => grp(bar([x, y, -15 + i * 2], [x, y, 15 - i * 2], .8, DWOOD), rot(cyl(1.6, 1.6, 26 - i * 4, M(0xece4cc), x, y - 1.6, 0, 8), Math.PI / 2, 0, 0)))
  const masts = [[-34, 66], [2, 76], [36, 62]]
  return turn(grp(hull(126, curve(13), sheer(11, 7, 5), M(0x202428)), box(100, 2.2, .6, WHITE, 0, 8, 12.6), box(100, 2.2, .6, WHITE, 0, 8, -12.6),
    masts.map(([x, h]) => [mast(x, 6, h), yards(x, h)]), bar([60, 12, 0], [88, 24, 0], 1, DWOOD),
    masts.flatMap(([x, h]) => [-1, 1].map(s => bar([x, h, 0], [x - 14, 11, s * 11], .25, DARK))), bar([-34, 66, 0], [2, 76, 0], .25, DARK), bar([2, 76, 0], [36, 62, 0], .25, DARK), bar([36, 62, 0], [86, 24, 0], .25, DARK),
    box(18, 7, 14, PLANK, -42, 14, 0), flag(18, 0xf0cf1c, -60, 12, 0)), .35)
}
function birzai() { // Biržai castle: a white palace inside earthen bastions with a moat
  const bastion = (x, z) => rot(box(46, 12, 46, TURF, x, 6, z), 0, Q, 0)
  return turn(grp(cyl(138, 140, 1, WATER, 0, .3, 0, 48), tbox(150, 12, 150, TURF, 0, 6, 0), [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => bastion(x * 76, z * 76)),
    at(grp(tbox(84, 24, 26, CREAM, 0, 12, 0), gable(84, 26, 15, REDROOF, CREAM, 24), windows(74, 26, 15, 8), [-1, 1].map(s => at(grp(tbox(24, 24, 40, CREAM, 0, 12, 0), ridgeGable(40, 24, 13, REDROOF, CREAM, 24)), s * 48, 0, 8)), box(10, 14, 1, DARK, 0, 7, 13.3)), 0, 12, -14),
    bar([0, 12, 75], [0, 2, 132], 4, PLANK)), Q * .9)
}
const raudone = () => turn(grp(house(80, 36, 32, 22, REDROOF, BRICK, 5), at(tower(24, 92, BRICK, DARKROOF, 30, 8), 34, 0, 8), [-24, 0, 24].map(x => box(6, 10, 1, WHITE, x, 21, 18.4))), -.6)
function kernave() { // Kernavė hillforts: steep grassy mounds above the Neris
  const mound = (x, z, r, h, wood) => { const p = []; for (let i = 0; i < 160; i++) { const a = R(0, 6.28), k = Math.sqrt(rnd()) * r * .5; p.push([V(Math.cos(a) * k + x, h + 1, Math.sin(a) * k + z), V(0, 1, 0)]) }
    return grp(cyl(r * .55, r, h, dim(0x6f8a3a, R(.85, 1.05)), x, h / 2, z, 28), leaves(p, 4, OAK, .1), wood && Array.from({ length: 22 }, (_, i) => { const a = i / 22 * 6.28; return cyl(1.4, 1.6, 9, WOOD, x + Math.cos(a) * r * .5, h + 4.5, z + Math.sin(a) * r * .5, 6) })) }
  return grp(mound(-104, 8, 36, 28), mound(-50, -18, 34, 32), mound(6, 12, 44, 40, 1), mound(64, -12, 34, 28), mound(112, 14, 28, 22), at(house(22, 18, 12, 10, THATCH, LOGS, 1), 6, 40, 12))
}
function pazaislis() { // Pažaislis monastery: a baroque domed church inside its cloister
  const wing = (w, x, z, a) => at(turn(grp(tbox(w, 18, 20, CREAM, 0, 9, 0), gable(w, 20, 10, REDROOF, CREAM, 18), windows(w - 10, 20, 11, Math.round(w / 12))), a), x, 0, z)
  return turn(grp(wing(140, 0, -56, 0), wing(96, -60, -4, Math.PI / 2), wing(96, 60, -4, -Math.PI / 2), tbox(110, 8, 3, CREAM, 0, 4, 46),
    tbox(46, 34, 52, CREAM, 0, 17, -6), ridgeGable(52, 46, 12, REDROOF, CREAM, 34), cyl(17, 18, 14, CREAM, 0, 42, -8, 16), ball(18, BROWNROOF, 0, 49, -8, 1, .85, 1), cyl(4, 4.5, 10, CREAM, 0, 69, -8, 8), cross(0, 74, -8),
    [-1, 1].map(s => grp(tbox(12, 52, 12, CREAM, s * 19, 26, 20), cyl(5, 6, 10, CREAM, s * 19, 57, 20, 8), ball(5.5, BROWNROOF, s * 19, 64, 20, 1, 1.2, 1), cross(s * 19, 69, 20, GOLD, .7))), box(10, 16, 1, DARK, 0, 8, 20.3)), -.3)
}

// Regional village buildings
function fishHut() { // reed-roofed fisherman's cottage with crossed horse-head boards on the gables
  const w = 50, d = 30, h = 20, rh = 22
  return turn(grp(tbox(w, h, d, DARKPLANK, 0, h / 2, 0), gable(w, d, rh, REED, DARKPLANK, h, 6), [-12, 12].map(x => [box(8, 9, 1, WHITE, x, 12, d / 2 + .5), box(5, 6, 1.2, DARK, x, 12, d / 2 + .7)]), box(7, 12, 1, M(0x2f62b8), 0, 6, d / 2 + .8),
    [-1, 1].map(s => [bar([s * (w / 2 + 6), h + rh - 6, -6], [s * (w / 2 + 6), h + rh + 9, 7], 1.1, WOOD), bar([s * (w / 2 + 6), h + rh - 6, 6], [s * (w / 2 + 6), h + rh + 9, -7], 1.1, WOOD)])), Q)
}
const nets = () => grp([-24, -8, 8, 24].map(x => cyl(1, 1.2, 22, WOOD, x, 11, -8, 6)), bar([-26, 20, -8], [26, 20, -8], .8, DWOOD), box(46, 15, .4, M(0x3c4a52, null, { transparent: true, opacity: .75 }), 0, 12, -8),
  at(turn(hull(36, curve(6), sheer(5, 3, 2), DARKPLANK, 1.5), .3), 4, 0, 16))
function woodChurch() { // Samogitian wooden church with a shingled tower
  return turn(grp(tbox(32, 24, 58, GREYLOGS, 0, 12, -6), ridgeGable(58, 32, 24, SHINGLE, GREYLOGS, 24), sideWindows(40, 32, 14, 3, 9),
    tbox(18, 40, 18, GREYLOGS, 0, 20, 26), tbox(14, 12, 14, GREYLOGS, 0, 46, 26), pyr(14, 26, SHINGLE, 52, 8).translateZ(26), cross(0, 77, 26, DWOOD, .9), box(8, 13, 1, DARK, 0, 6.5, 35.2)), -.5)
}
const shrine = () => grp(box(3, 34, 3, WOOD, -8, 17, 0), box(9, 9, 9, WOOD, -8, 38, 0), box(5, 6, 1, DARK, -8, 38, 4.6), pyr(13, 7, SHINGLE, 42.5), cross(-8, 49, 0, DWOOD, .55),
  box(2.4, 40, 2.4, DWOOD, 10, 20, -3), box(16, 2.2, 2.2, DWOOD, 10, 30, -3), cyl(4.5, 4.5, .6, STEEL, 10, 42, -3, 16).rotateX(Math.PI / 2))
const barn = () => turn(grp(tbox(64, 20, 36, FIELDSTONE, 0, 10, 0), gable(64, 36, 22, THATCH, PLANK, 20, 5), box(18, 16, 1, DWOOD, 6, 8, 18.4), bar([-3, 2, 19], [15, 14, 19], .8, WOOD), bar([-3, 14, 19], [15, 2, 19], .8, WOOD)), -Q)
const hay = () => grp([[-14, 0, 1], [10, -8, .85], [6, 12, .75]].map(([x, z, s]) => grp(cyl(9 * s, 11 * s, 9 * s, HAY, x, 4.5 * s, z, 12), mesh(new T.ConeGeometry(9.2 * s, 16 * s, 12), HAY, x, 17 * s, z), cyl(.6, .6, 32 * s, DWOOD, x, 16 * s, z, 6))))
const granary = () => turn(grp([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => box(3, 4, 3, STONE, x * 18, 2, z * 11)), tbox(40, 15, 24, LOGS, 0, 11.5, -2), gable(40, 34, 16, THATCH, LOGS, 19, 4),
  columns(4, 34, 15, 13, 4, 1.4), box(7, 11, 1, DWOOD, 0, 9.5, 10.3), tbox(40, 2, 8, PLANK, 0, 4, 14)), Q)
const logHouse = () => turn(grp(tbox(48, 22, 32, LOGS, 0, 11, 0), tbox(50, 4, 34, STONE, 0, 2, 0), gable(48, 32, 19, SHINGLE, LOGS, 22, 5),
  [-14, 10].map(x => [box(6, 8, 1, DARK, x, 13, 16.4), box(3, 9, 1.2, M(0x3f72b8), x - 4.6, 13, 16.6), box(3, 9, 1.2, M(0x3f72b8), x + 4.6, 13, 16.6)]), box(7, 14, 1, DWOOD, -2, 7, 16.4), box(5, 12, 5, STONE, 14, 40, -4)), -Q)
const fence = () => turn(grp(Array.from({ length: 9 }, (_, i) => cyl(.9, 1, 13, WOOD, i * 7 - 28, 6.5, 0, 6)), [4, 7.5, 11].map(y => bar([-30, y, 0], [30, y + .4, 0], .9, M(0x9b7448)))), Q)
const well = () => grp(cyl(6, 6.5, 7, STONE, -10, 3.5, 0, 14), cyl(4.5, 4.5, 1, DARK, -10, 7.2, 0, 14), box(3, 28, 3, WOOD, 6, 14, 0), bar([-16, 38, 0], [26, 18, 0], 1, WOOD), bar([-14, 37, 0], [-12, 12, 0], .4, DARK), box(3, 3, 3, DWOOD, -12, 11, 0),
  Array.from({ length: 9 }, (_, i) => rot(cyl(2, 2, 22, M(shade('#8a6a45', R(.8, 1.2))), 14 + (i % 3) * 4.2 - 4, 2 + Math.floor(i / 3) * 3.6, 18, 8), 0, 0, Math.PI / 2)))

const STATICS = { // name: [width, height, anchor above the bottom edge, model]
  pine0: [96, 128, 22, () => pine(82, 23, PINE)], pine1: [96, 128, 22, () => pine(70, 20, PINE)], pine2: [96, 128, 22, () => pine(90, 24, PINE2)], pine3: [96, 128, 22, () => pine(58, 19, PINE)],
  oak0: [96, 128, 24, () => oak(60, 25, OAK)], oak1: [96, 128, 24, () => oak(52, 22, OAK)], oak2: [96, 128, 24, () => oak(58, 23, AUT)], birch: [96, 128, 24, () => oak(66, 17, BIRCH, M(0xe6e2d8))],
  bush: [64, 48, 16, bush], rocks: [80, 64, 22, () => rocks(9, 20, 12)],
  house0: [144, 144, 46, () => turn(house(54, 36, 24, 24, REDROOF, PLASTER), Q)], house1: [144, 144, 46, () => turn(house(46, 34, 34, 22, REDROOF, BRICK, 2), -Q)],
  house2: [144, 144, 46, () => turn(grp(house(58, 32, 22, 22, BROWNROOF, PLASTER), at(turn(house(30, 26, 20, 17, BROWNROOF, STONE, 1), Math.PI / 2), 10, 0, 22)), -Q)],
  house3: [144, 144, 46, () => turn(house(40, 36, 44, 26, REDROOF, PLASTER, 2), Q)], house4: [144, 144, 46, () => turn(house(50, 34, 18, 24, THATCH, DARKPLANK, 2), -Q)],
  church: [208, 224, 62, () => turn(church(BRICK, REDROOF), -Q)], chapel: [208, 224, 62, () => turn(church(WHITE, DARKROOF), Q)],
  tower: [128, 176, 40, () => turn(tower(26, 70, STONE, REDROOF, 34), Q)], mill: [176, 176, 50, () => turn(mill(), Q)],
  market: [208, 176, 60, () => turn(grp(house(70, 40, 26, 28, REDROOF, BRICK, 4), stall(-26, 0xd8182a), stall(2, 0xf0cf1c), stall(30, 0x1f58e8)), -Q)],
  castle: [288, 272, 84, () => turn(castle(), Q)], gediminas: [320, 288, 96, gediminas], trakai: [320, 272, 96, trakai], crosses: [224, 176, 66, crosses], lighthouse: [128, 208, 36, lighthouse],
  cathedral: [256, 256, 74, cathedral], gate: [176, 144, 44, gate], anne: [176, 224, 52, anne], townhall: [176, 192, 52, townhall],
  meridianas: [224, 192, 60, meridianas], birzai: [320, 224, 110, birzai], raudone: [208, 208, 56, raudone], kernave: [320, 160, 70, kernave], pazaislis: [256, 208, 78, pazaislis],
  fishhut: [144, 144, 46, fishHut], nets: [112, 96, 32, nets], woodchurch: [160, 176, 52, woodChurch], shrine: [64, 96, 18, shrine], barn: [160, 144, 48, barn], hay: [80, 80, 26, hay],
  granary: [128, 128, 42, granary], loghouse: [144, 144, 46, logHouse], well: [96, 96, 28, well], fence: [96, 64, 22, fence],
}

// --- ships -----------------------------------------------------------------
// Hulls run along x and start at the waterline. w = half width, h = deck height, both along the length (0 stern, 1 bow).
function hull(L, w, h, mat, rail = 3) {
  const n = 16, pos = [], uv = [], ix = [], P = (i, side, top) => { const t = i / n, x = (t - .5) * L * (top ? 1.08 : .92), ww = w(t) * (top ? 1 : .72); return [x, top ? h(t) : 0, side * ww] }
  for (const side of [-1, 1]) for (let i = 0; i <= n; i++) for (const top of [0, 1]) { pos.push(...P(i, side, top)); uv.push(i / n * L / 34, top * h(i / n) / 26) }
  for (const o of [0, (n + 1) * 2]) for (let i = 0; i < n; i++) { const a = o + i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  const e = (n + 1) * 2; ix.push(0, 1, e, 1, e + 1, e) // flat stern
  const make = (p, u, i, m) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(u, 2)); g.setIndex(i); g.computeVertexNormals(); return mesh(g, m) }
  const dp = [], du = [], di = [], fp = [], fu = []
  for (let i = 0; i <= n; i++) for (const side of [-1, 1]) {
    const [x, y, z] = P(i, side, 1); dp.push(x * .98, y - rail, z * .93); du.push(x / 34, z / 34)
    const q = P(i, side, 0); fp.push(q[0] * 1.07, .3, q[2] * 1.25 + side * 2.2); fu.push(0, 0)
  }
  for (let i = 0; i < n; i++) di.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  const foam = make(fp, fu, di, M(0xffffff, null, { transparent: true, opacity: .5 })); foam.castShadow = false
  const rails = [-1, 1].map(side => Array.from({ length: n }, (_, i) => bar(P(i, side, 1), P(i + 1, side, 1), .9, DWOOD)))
  return grp(foam, make(pos, uv, ix, mat), make(dp, du, di, PLANK), rails)
}
const curve = (max, bow = 2.2, stern = .62) => t => max * Math.min(1, stern + t * 1.6) * Math.sqrt(Math.max(.02, 1 - Math.max(0, (t - .45) / .55) ** bow))
const sheer = (mid, bow, stern) => t => mid + bow * Math.max(0, t - .5) ** 2 * 4 + stern * Math.max(0, .5 - t) ** 2 * 4
const LINEN = '#e9dcbc'
const sailTex = (base, stripe, cross) => canvasTex(128, (g, s) => {
  g.fillStyle = base; g.fillRect(0, 0, s, s)
  if (stripe) { g.fillStyle = stripe; for (let i = 0; i < 4; i++) g.fillRect(i * 32 + 8, 0, 14, s) }
  if (cross) { g.fillStyle = '#fff4d0'; g.fillRect(57, 16, 14, 96); g.fillRect(34, 34, 60, 13); g.fillRect(24, 62, 80, 13) } // double cross of the Vytis shield
  g.strokeStyle = 'rgba(60,35,15,.35)'; g.lineWidth = 2; for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, i * 21); g.lineTo(s, i * 21); g.stroke() }
  grain(g, s, 300, .12)
})
function square(w, h, x, top, mat) { // a filled square sail with its yard, seen from ahead
  const g = new T.PlaneGeometry(w, h, 10, 8), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const a = p.getX(i) / w * 2, b = p.getY(i) / h * 2; p.setXYZ(i, (1 - a * a) * (1 - b * b * .7) * w * .2, p.getY(i), -p.getX(i) * (1 - b * .06)) }
  g.computeVertexNormals()
  return grp(mesh(g, mat, x + 1, top - h / 2, 0), bar([x, top, -w / 2 - 2], [x, top, w / 2 + 2], .9, DWOOD))
}
function lateen(len, h, x, y, mat) { // triangular sail on a slanting yard
  const s = new T.Shape([[-len / 2, 0], [len * .45, 0], [-len * .12, h]].map(p => new T.Vector2(...p))), g = new T.ShapeGeometry(s), uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / len + .5, uv.getY(i) / h)
  const o = grp(mesh(g, mat, 0, 0, 0), bar([len * .45, -1, 0], [-len * .14, h + 2, 0], .8, DWOOD)); o.position.set(x, y, 0); o.rotation.y = .3; return o
}
const mast = (x, y, h) => cyl(.9, 1.5, h, DWOOD, x, y + h / 2, 0, 8)
const pennant = (x, y, lt, col) => lt
  ? grp(cyl(.6, .6, 13, DWOOD, x, y + 6, 0, 6), [[0xfdb913, 10.6], [0x006a44, 7.3], [0xc1272d, 4]].map(([c, q]) => box(17, 3.4, .7, M(c), x - 8.5, y + q, 0)))
  : grp(cyl(.6, .6, 10, DWOOD, x, y + 5, 0, 6), box(11, 4, .6, M(col), x - 5.5, y + 8, 0))
const oars = (n, L, z, y) => [-1, 1].map(s => Array.from({ length: n }, (_, i) => { const x = (i / (n - 1) - .5) * L; return [bar([x, y, s * z], [x - 5, .5, s * (z + 13)], .55, WOOD), rot(box(4, .6, 2, WOOD, x - 5.4, .6, s * (z + 14)), 0, 0, 0)] }))
const crew = (x, y, z, c) => grp(cyl(1.5, 2, 5, M(c), x, y + 2.5, z, 8), ball(1.5, M(0xc98f66), x, y + 6.2, z))
const shield = (x, y, z, c) => { const o = cyl(2.8, 2.8, .8, M(c), x, y, z, 14); o.rotation.x = Math.PI / 2; return o }
const castleDeck = (x, y, l, w, h, mat) => grp(tbox(l, h, w, mat, x, y + h / 2, 0), battlements(l, w, y + h - 2, mat).translateX(x))
const SHIPS = [
  lt => { // trade cog
    const sail = M(0xffffff, sailTex(lt ? '#b3202a' : LINEN, lt ? 0 : '#b98b3c', lt))
    return grp(hull(66, curve(14), sheer(13, 9, 10), DARKPLANK), castleDeck(-27, 16, 14, 18, 8, PLANK), castleDeck(27, 16, 9, 11, 6, PLANK), mast(0, 8, 66), square(44, 36, 1, 66, sail), pennant(0, 74, lt, 0xb98b3c),
      box(8, 6, 8, WOOD, 13, 13, 4), box(6, 5, 6, PLANK, 14, 13, -5), cyl(3, 3, 7, WOOD, -12, 13, 5), cyl(3, 3, 7, WOOD, -12, 13, -4))
  },
  lt => { // galleon
    const sail = M(0xffffff, sailTex(lt ? '#b3202a' : LINEN, 0, lt)), small = M(0xffffff, sailTex(LINEN))
    return grp(hull(88, curve(15), sheer(15, 11, 17), DARKPLANK), tbox(22, 9, 20, DARKPLANK, -35, 27, 0), tbox(12, 8, 17, PLANK, -40, 35, 0), box(17, 1.2, 21, GOLD, -35, 31.5, 0), [-1, 1].map(s => Array.from({ length: 6 }, (_, i) => box(4, 3.6, 2, DARK, i * 9 - 24, 8.5, s * 12.4))),
      mast(22, 10, 64), mast(-4, 10, 78), mast(-28, 28, 40), square(32, 24, 23, 52, small), square(24, 15, 23, 70, small), square(40, 30, -3, 58, sail), square(28, 18, -3, 80, small), lateen(28, 26, -28, 40, small), bar([38, 22, 0], [62, 34, 0], 1.1, DWOOD), pennant(-4, 87, lt, 0x2d7d46))
  },
  lt => { // transport
    const sail = M(0xffffff, sailTex(lt ? '#b3202a' : LINEN, lt ? 0 : '#2c62b8', lt))
    return grp(hull(80, curve(18, 3), sheer(13, 7, 8), PLANK), mast(4, 8, 64), square(52, 32, 5, 62, sail), pennant(4, 72, lt, 0x2c62b8),
      rot(box(20, 1.2, 13, M(0xb3202a, cloth), -26, 25, 6), .5), rot(box(20, 1.2, 13, M(0xe9dcbc, cloth), -26, 25, -6), -.5), box(19, 9, 17, WOOD, -26, 16, 0),
      Array.from({ length: 12 }, (_, i) => crew(-8 + (i % 6) * 7, 10, i < 6 ? 7 : -7, [0x2c62b8, 0xd9b15a, 0x8a3030][i % 3])))
  },
  lt => grp(hull(40, curve(9), sheer(8, 6, 4), PLANK), mast(4, 5, 36), lateen(28, 27, 4, 12, M(0xffffff, sailTex(lt ? '#b3202a' : '#c9a878'))), pennant(4, 40, lt, 0xd98a2b), crew(-12, 6, 0, 0x8a5a2c), ball(4.5, HIDE, 12, 7, 2, 1, .6, 1), box(5, 4, 5, WOOD, -4, 7, -3)), // fishing ship
  lt => grp(hull(50, curve(9), sheer(8, 6, 6), DARKPLANK), oars(6, 30, 8, 7), mast(-2, 5, 24), pennant(-2, 28, lt, 0xe0662a), Array.from({ length: 6 }, (_, i) => crew(-14 + i * 5.6, 5, i % 2 ? 4 : -4, 0x9a5a2c)), box(9, 7, 9, WOOD, -20, 11, 0)), // galley
  lt => grp(hull(88, curve(11), sheer(10, 8, 11), DARKPLANK), oars(11, 60, 10, 9), Array.from({ length: 11 }, (_, i) => [-1, 1].map(s => shield(i * 6 - 30, 11, s * 11, i % 2 ? 0x8a1f1f : 0xd9b15a))), // war galley
    castleDeck(-35, 15, 13, 15, 8, DARKPLANK), mast(4, 8, 52), lateen(52, 42, 4, 18, M(0xffffff, sailTex(lt ? '#b3202a' : '#8f2626', lt ? 0 : LINEN, lt))), pennant(4, 60, lt, 0x8f2626), rot(mesh(new T.ConeGeometry(3, 18, 10), STEEL, 51, 3.5, 0), 0, 0, -Math.PI / 2)),
]

// --- roadworks -------------------------------------------------------------
function site(stage) { // a square building going up: 0 foundation, 1 walls, 2 roof frame
  const A = 31, g = [box(70, .8, 70, M(0x8a6a45, cloth), 0, .4, 0)], H = [7, 19, 27][stage], WALL = stage ? PLASTER : STONE
  for (const s of [-1, 1]) {
    g.push(tbox(A * 2, 5, 5, STONE, 0, 2.5, s * A), tbox(5, 5, A * 2, STONE, s * A, 2.5, 0)) // stone footing all the way round
    if (stage) g.push(tbox(A * 2 - 4, H - 5, 3, WALL, 0, (H + 5) / 2, s * A), tbox(3, H - 5, A * 2 - 4, WALL, s * A, (H + 5) / 2, 0))
    for (const t of [-1, 0, 1]) { // scaffold poles with two rails and a walkway
      const top = [26, 36, 44][stage] + R(-2, 2)
      g.push(cyl(1.2, 1.5, top, WOOD, t * (A + 6), top / 2, s * (A + 6), 7)); if (!t) g.push(cyl(1.2, 1.5, top, WOOD, s * (A + 6), top / 2, 0, 7))
    }
    for (const y of stage ? [16, 31] : [13, 22]) g.push(bar([-A - 9, y, s * (A + 6)], [A + 9, y + 1, s * (A + 6)], 1, WOOD), bar([s * (A + 6), y + 1, -A - 9], [s * (A + 6), y, A + 9], 1, WOOD))
    g.push(bar([-A - 6, 2, s * (A + 7)], [0, [22, 31, 31][stage], s * (A + 7)], .9, DWOOD), bar([s * (A + 7), 2, A + 6], [s * (A + 7), [22, 31, 31][stage], 0], .9, DWOOD))
    if (stage) g.push(box(A * 2 + 8, 1.2, 6, PLANK, 0, 17, s * (A + 4)))
  }
  if (stage === 2) {
    for (let i = 0; i < 6; i++) { const x = (i / 5 - .5) * A * 2; g.push(bar([x, H, -A - 2], [x, H + 23, 0], 1.3, DWOOD), bar([x, H, A + 2], [x, H + 23, 0], 1.3, DWOOD)) }
    g.push(bar([-A - 3, H + 23, 0], [A + 3, H + 23, 0], 1.6, DWOOD), bar([-A, H + 11, A * .52], [A, H + 11, A * .52], 1, WOOD))
  } else for (let i = 0; i < 5; i++) g.push(bar([-16 + i * 5, 2 + i % 2 * 2, -14], [-12 + i * 5, 2 + i % 2 * 2, 16], 1.8, WOOD)) // timber waiting inside
  for (let i = 0; i < 5; i++) g.push(tbox(7, 5, 6, STONE, 12 + i % 3 * 8, i < 3 ? 2.5 : 7.5, A + 17 + (i % 2) * 2))
  return turn(grp(g), Math.PI / 4)
}
function builder(look, ph) { // a villager swinging a hammer; the blow lands at ph = 0
  const C = M([0x2f62b8, 0xb5432a][look], cloth), skin = M(0xc98f66), legs = M(0x5a4630), hair = M([0x3a2415, 0x8a4a1c][look])
  const up = ph < .65 ? Math.sin(ph / .65 * Math.PI / 2) : Math.cos((ph - .65) / .35 * Math.PI / 2), lean = -.28 + up * .3 // slow lift, quick blow
  const arm = at(grp(bar([0, 0, 0], [9, -1, 0], 1.7, skin), bar([8, -5, 0], [10, 13, 0], .9, WOOD), box(9, 5, 5, STEEL, 10, 13, 0)), 1, 25, 5); arm.rotation.z = -1.25 + up * 2.1
  const body = grp(cyl(4, 5, 13, C, 0, 20, 0), cyl(5, 6.5, look ? 12 : 6, C, 0, look ? 10 : 13, 0), box(10.5, 1.8, 9, DWOOD, 0, 15.5, 0), ball(3.7, skin, 1, 31.5, 0), ball(4, hair, 0, 33, 0, 1, .8, 1.02), look ? ball(2.4, hair, -4, 31, 0) : cyl(4.3, 5.4, 1.4, M(0xb0935a), .6, 34, 0),
    ball(2.4, C, 0, 25, 5), ball(2.4, C, 0, 25, -5), bar([0, 25, -5], [8, 18, -4], 1.6, skin), arm)
  body.rotation.z = lean
  return turn(grp(bar([1, 14, 3], [4, 1, 4], 2, legs), bar([-1, 14, -3], [-4, 1, -4], 2, legs), box(5, 2, 3, DARK, 5, 1, 4), box(5, 2, 3, DARK, -3, 1, -4), body), .55)
}
const palisade = () => grp(Array.from({ length: 11 }, (_, i) => { const z = i * 6.4 - 32, h = R(25, 31), c = M(shade('#8a5f36', R(.75, 1.15))); return [cyl(3, 3.3, h, c, 0, h / 2, z, 9), mesh(new T.ConeGeometry(3, 8, 9), c, 0, h + 4, z)] }),
  [9, 20].map(y => bar([3, y, -35], [3, y, 35], 1.3, DWOOD)), [-22, 22].map(z => bar([-2, 20, z], [-15, 0, z], 1.4, DWOOD)))

// --- sheets ----------------------------------------------------------------
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')] }
const save = async (c, name, q) => post('/' + name, await new Promise(r => c.toBlob(r, 'image/webp', q)))
const only = new URLSearchParams(location.search).get('only')

if (!only || only === 'static') {
  const meta = { factions: FACTIONS.map(f => f.name), cities: CITIES.map(c => c[0]), statics: {} }
  const pack = (c, g, kinds, into, k = 1) => { // rows of sprites, tallest first
    let x = 0, y = 0, rowH = 0
    for (const [kind, [sw, sh, ay, make]] of kinds.sort((a, b) => b[1][1] - a[1][1])) {
      const w = sw * k, h = sh * k
      if (x + w > c.width) { x = 0; y += rowH + 2; rowH = 0 }
      if (y + h > c.height) throw new Error('sheet is full at ' + kind)
      shoot(make(), sw, sh, ay, g, x, y, k); into[kind] = [x, y, w, h, ay * k]; x += w + 2; rowH = Math.max(rowH, h)
    }
  }
  const [c, g] = sheet(2048, 1024), [c3, g3] = sheet(2788, 2790), all = Object.entries(STATICS); meta.big = {}
  pack(c, g, all, meta.statics)
  pack(c3, g3, all.filter(([k]) => LANDMARKS.some(m => m.kind === k)).map(([k, [w, ...rest]]) => [k, [k === 'lighthouse' ? 172 : w, ...rest]]), meta.big, 3) // landmarks at three times the size, for the close-up map; the lighthouse is wider here to fit its whole shadow
  await save(c3, 'big.webp', .9)
  await save(c, 'static.webp', .93); await post('/sprites.json', JSON.stringify(meta))
}
if (!only || only === 'scout') { // 8 factions x 16 directions x 8 frames
  const [c, g] = sheet(3072, 3072)
  for (let f = 0; f < 8; f++) for (let p = 0; p < 8; p++) {
    const m = scout(FACTIONS[f], p / 8)
    for (let d = 0; d < 16; d++) { m.rotation.y = d * Math.PI / 8; const i = f * 128 + d * 8 + p; shoot(m, 96, 96, 26, g, i % 32 * 96, (i >> 5) * 96) }
  }
  await save(c, 'scouts.webp', .9)
}
if (!only || only === 'ram') { // 3 types x 6 cities x 16 directions x 3 frames
  const [c, g] = sheet(4096, 3456)
  for (let t = 0; t < 3; t++) for (let k = 0; k < 6; k++) for (let p = 0; p < 3; p++) {
    const m = ram(t, CITIES[k][1], p / 3)
    for (let d = 0; d < 16; d++) { m.rotation.y = d * Math.PI / 8; const i = (t * 6 + k) * 48 + d * 3 + p; shoot(m, 128, 128, 44, g, i % 32 * 128, (i >> 5) * 128) }
  }
  await save(c, 'rams.webp', .9)
}
if (!only || only === 'ship') { // 6 ships x foreign or Lithuania-bound x 16 directions
  const [c, g] = sheet(2560, 1920)
  for (let k = 0; k < 6; k++) for (let lt = 0; lt < 2; lt++) {
    const m = grp(SHIPS[k](lt)); m.scale.setScalar(.95)
    for (let d = 0; d < 16; d++) { m.rotation.y = d * Math.PI / 8; const i = (k * 2 + lt) * 16 + d; shoot(m, 160, 160, 52, g, i % 16 * 160, (i >> 4) * 160) }
  }
  await save(c, 'ships.webp', .9)
}
if (!only || only === 'work') { // 3 building stages, 8 palisade directions, then 2 builders x 8 frames
  const [c, g] = sheet(1152, 336)
  for (let s = 0; s < 3; s++) shoot(site(s), 160, 144, 50, g, s * 160, 0)
  for (let d = 0; d < 8; d++) shoot(turn(palisade(), d * Math.PI / 8), 112, 112, 38, g, d * 112, 144)
  for (let n = 0; n < 16; n++) shoot(builder(n >> 3, (n & 7) / 8), 72, 80, 20, g, n * 72, 256)
  await save(c, 'works.webp', .92)
}
await post('/done')
