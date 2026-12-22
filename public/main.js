import { SHIPS_URL, parseShips } from './ships.js'
import { SKY, WEATHER_URL, CALM, parseWeather } from './weather.js'
import { toLKS, fromLKS, styleAt, sixteenth, hash, darkness } from './geo.js'
import * as S from './shaders.js'
import { set, onSetting } from './settings.js'
import { createBuildings, NEAR_Z, FULL_Z } from './buildings.js'
import { LANDMARKS } from './landmarks.js'
import { ridersInView } from './sound.js'

const $ = id => document.getElementById(id)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, t) => a + (b - a) * t
const fail = msg => { $('notice').textContent = msg; $('notice').hidden = false }
const getJSON = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json() }
const image = async u => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'premultiply' }) }

const canvas = $('map'), labels = $('labels'), ink = labels.getContext('2d')
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })
if (!gl) { fail('This map needs WebGL 2. Please use a current browser.'); throw new Error('no webgl2') }

// --- load --------------------------------------------------------------------
const [map, sprites, staticImg, scoutImg, ramImg, shipImg, workImg, hillImg, bigImg] = await Promise.all([getJSON('data/map.json'), getJSON('img/sprites.json'), image('img/static.webp'), image('img/scouts.webp'), image('img/rams.webp'), image('img/ships.webp'), image('img/works.webp'), image('data/hills.webp'), image('img/big.webp')])
  .catch(e => { fail('The map files could not be loaded.'); throw e })
const [W, SOUTH, E, N] = map.box

// Land cover: grey panels stacked in one image -> RGBA = forest, crops, water, built-up; a fifth panel is the country mask.
async function loadLand(name, box, [w, h], img) {
  img ??= await image(`data/${name}.webp`); const c = new OffscreenCanvas(img.width, img.height), g = c.getContext('2d')
  g.drawImage(img, 0, 0); img.close()
  const src = g.getImageData(0, 0, c.width, c.height).data, n = w * h, rgba = new Uint8Array(n * 4)
  for (let p = 0; p < 4; p++) for (let i = 0; i < n; i++) rgba[i * 4 + p] = src[(p * n + i) * 4]
  let mask = null
  if (c.height > h * 4) { mask = new Uint8Array(n); for (let i = 0; i < n; i++) mask[i] = src[(4 * n + i) * 4] }
  return { box, w, h, rgba, mask }
}
const country = await loadLand('land', map.box, map.size)

function sample(l, x, y, out) { // bilinear; false when outside
  const u = (x - l.box[0]) / (l.box[2] - l.box[0]) * l.w - .5, v = (l.box[3] - y) / (l.box[3] - l.box[1]) * l.h - .5
  if (u < 0 || v < 0 || u >= l.w - 1 || v >= l.h - 1) return false
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = (j * l.w + i) * 4, d = l.rgba, r = l.w * 4
  for (let c = 0; c < 4; c++) out[c] = ((d[k + c] * (1 - a) + d[k + 4 + c] * a) * (1 - b) + (d[k + r + c] * (1 - a) + d[k + r + 4 + c] * a) * b) / 255
  return true
}

// Close up, the four 10 km squares nearest to the camera form one detailed ground picture.
const SQUARE = 10000, squares = new Map(); let ground = null, groundAt = '', wish = '', wishSince = 0, centre = null
const square = async (i, j) => { // null where there is no picture: outside the visible country. Other failures are asked for again.
  try { const img = await image(`data/ground/${i}_${j}.webp`); return await loadLand(`ground/${i}_${j}`, null, [img.width, img.height / 4], img) }
  catch (e) { if (!e.message.endsWith(': 404')) { squares.delete(`${i}_${j}`); setTimeout(() => { groundAt = '' }, 5000) } return null }
}
async function closeGround(now) {
  if (!centre || Math.abs(cam.x / SQUARE - centre[0]) > .6 || Math.abs(cam.y / SQUARE - centre[1]) > .6) centre = [Math.round(cam.x / SQUARE), Math.round(cam.y / SQUARE)] // a margin, so going back and forth over a border changes nothing
  const i = centre[0] - 1, j = centre[1] - 1, at = `${i}_${j}`; if (at !== wish) { wish = at; wishSince = now }
  if (at === groundAt || now - wishSince < 200) return // wait until a fast move has settled
  groundAt = at; const spots = [[i, j + 1], [i + 1, j + 1], [i, j], [i + 1, j]]
  const four = await Promise.all(spots.map(([a, b]) => { const k = `${a}_${b}`; if (!squares.has(k)) squares.set(k, square(a, b)); return squares.get(k) }))
  for (const k of squares.keys()) if (squares.size > 9 && !spots.some(s => s.join('_') === k)) squares.delete(k)
  const n = four.find(Boolean)?.w; if (groundAt !== at || !n) return
  const rgba = new Uint8Array(n * n * 16), out = [0, 0, 0, 0]
  four.forEach((s, q) => {
    const ox = q % 2 * n, oy = (q >> 1) * n, m = SQUARE / n
    for (let y = 0; y < n; y++) {
      if (s) rgba.set(s.rgba.subarray(y * n * 4, (y + 1) * n * 4), ((oy + y) * 2 * n + ox) * 4)
      else if (y % 10) rgba.copyWithin(((oy + y) * 2 * n + ox) * 4, ((oy + y - 1) * 2 * n + ox) * 4, ((oy + y - 1) * 2 * n + ox + n) * 4)
      else for (let x = 0; x < n; x++) { // the coarse picture, looked up every 10 pixels
        if (x % 10 === 0) sample(country, i * SQUARE + (ox + x + 5) * m, (j + 2) * SQUARE - (oy + y + 5) * m, out)
        for (let c = 0; c < 4; c++) rgba[((oy + y) * 2 * n + ox + x) * 4 + c] = out[c] * 255
      }
    }
  })
  if (ground) gl.deleteTexture(ground.tex)
  ground = { box: [i * SQUARE, j * SQUARE, (i + 2) * SQUARE, (j + 2) * SQUARE], w: 2 * n, h: 2 * n, rgba, tex: texture(rgba, { w: 2 * n, h: 2 * n }) }; chunks.clear()
}
const landAt = (x, y, out) => ground && sample(ground, x, y, out) || map.cities.some(c => c.land && sample(c.land, x, y, out)) || sample(country, x, y, out)
const explored = (x, y) => { const i = Math.floor((x - W) / 200), j = Math.floor((N - y) / 200); return i >= 0 && j >= 0 && i < country.w && j < country.h && country.mask[j * country.w + i] > 225 } // Lithuania and the sea off its coast

// --- roads -------------------------------------------------------------------
// Classes: 0 main highways, 1 regional, 2 local, 3-6 city streets from big to small.
const SHOW = [0, .011, .035, .028, .045, .07, .13]
const HALF = [[1.5, 13], [.9, 10], [.8, 8], [1, 11], [.8, 9], [.7, 8], [.6, 5.5]]
const COLOR = [[.80, .69, .53], [.78, .64, .44], [.74, .60, .40], [.76, .68, .57], [.75, .66, .53], [.74, .63, .47], [.72, .60, .43]]
const BLOCK = 48
const lines = []
function addLine([ref, cls, oneway, d], city) {
  const n = d.length / 2, pts = new Float64Array(n * 2), s = new Float64Array(n); let x = 0, y = 0
  for (let i = 0; i < n; i++) {
    x += d[i * 2]; y += d[i * 2 + 1]; pts[i * 2] = x; pts[i * 2 + 1] = y
    if (i) s[i] = s[i - 1] + Math.hypot(d[i * 2], d[i * 2 + 1])
  }
  const blocks = []
  for (let a = 0; a < n - 1; a += BLOCK) {
    const b = Math.min(n - 1, a + BLOCK), q = [a, b, 1e9, 1e9, -1e9, -1e9]
    for (let i = a; i <= b; i++) { q[2] = Math.min(q[2], pts[i * 2]); q[3] = Math.min(q[3], pts[i * 2 + 1]); q[4] = Math.max(q[4], pts[i * 2]); q[5] = Math.max(q[5], pts[i * 2 + 1]) }
    blocks.push(q)
  }
  lines.push({ id: lines.length, ref, cls, oneway, city, pts, s, n, len: s[n - 1], blocks, box: [2, 3, 4, 5].map(k => Math[k < 4 ? 'min' : 'max'](...blocks.map(b => b[k]))), flow: [null, null], shift: [0, 0] })
}
map.roads.forEach(r => addLine(r, null))
for (const c of map.cities) c.streets.forEach(r => addLine(r, c))

// Spatial index, so trees and houses keep off the roads.
const GRID = [4000, 1000, 1000, 250, 250, 250, 250], grids = SHOW.map(() => new Map())
for (const l of lines) for (let i = 1; i < l.n; i++) {
  const g = GRID[l.cls], x1 = l.pts[i * 2 - 2], y1 = l.pts[i * 2 - 1], x2 = l.pts[i * 2], y2 = l.pts[i * 2 + 1]
  for (let cx = Math.floor(Math.min(x1, x2) / g); cx <= Math.floor(Math.max(x1, x2) / g); cx++) for (let cy = Math.floor(Math.min(y1, y2) / g); cy <= Math.floor(Math.max(y1, y2) / g); cy++) {
    const k = cx * 65536 + cy, a = grids[l.cls].get(k); a ? a.push(x1, y1, x2, y2) : grids[l.cls].set(k, [x1, y1, x2, y2])
  }
}
function nearRoad(x, y, r, z) {
  for (let c = 0; c < 7; c++) {
    if (SHOW[c] * (c > 2 ? 2.2 : 1) > z) continue // packed streets only get room once zoomed in
    const g = GRID[c]; if (c === 6) r *= .4 // houses may hug residential streets
    for (let cx = Math.floor((x - r) / g); cx <= Math.floor((x + r) / g); cx++) for (let cy = Math.floor((y - r) / g); cy <= Math.floor((y + r) / g); cy++) {
      const a = grids[c].get(cx * 65536 + cy)
      if (a) for (let i = 0; i < a.length; i += 4) {
        const dx = a[i + 2] - a[i], dy = a[i + 3] - a[i + 1], t = clamp(((x - a[i]) * dx + (y - a[i + 1]) * dy) / (dx * dx + dy * dy || 1), 0, 1)
        if ((a[i] + t * dx - x) ** 2 + (a[i + 1] + t * dy - y) ** 2 < r * r) return true
      }
    }
  }
  return false
}

// --- GL set-up ---------------------------------------------------------------
function program(vs, fs) {
  const p = gl.createProgram()
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s) }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n) }
  return { p, u, a: n => gl.getAttribLocation(p, n) }
}
const terrain = program(S.terrainVS, S.terrainFS), roadP = program(S.roadVS, S.roadFS), cloudP = program(S.terrainVS, S.cloudFS), fallP = program(S.terrainVS, S.fallFS), spriteP = program(S.spriteVS, S.spriteFS)
function texture(src, { w, h, one, wrap = gl.CLAMP_TO_EDGE, mip = true } = {}) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  if (w) gl.texImage2D(gl.TEXTURE_2D, 0, one ? gl.R8 : gl.RGBA8, w, h, 0, one ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, src)
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  if (mip) gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
  return t
}
function noiseTexture() { // four tileable layers: grain, then cloudy noise of growing size
  const n = 256, d = new Uint8Array(n * n * 4), f = new Float32Array(n * n)
  for (const [ch, base, oct] of [[0, 64, 3], [1, 16, 4], [2, 8, 5], [3, 8, 5]]) {
    f.fill(0); let lo = 9, hi = -9
    for (let o = 0, c = base, amp = 1; o < oct; o++, c *= 2, amp *= .55) {
      const v = new Float32Array(c * c).map((_, i) => hash(i, ch * 31 + o, 5)), st = c / n, sm = t => t * t * (3 - 2 * t)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const X = x * st, Y = y * st, i = X | 0, j = Y | 0, a = sm(X - i), b = sm(Y - j), i2 = (i + 1) % c, j2 = (j + 1) % c
        f[y * n + x] += amp * lerp(lerp(v[(j % c) * c + i % c], v[(j % c) * c + i2], a), lerp(v[j2 * c + i % c], v[j2 * c + i2], a), b)
      }
    }
    for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v) }
    for (let i = 0; i < n * n; i++) d[i * 4 + ch] = (f[i] - lo) / (hi - lo) * 255
  }
  return texture(d, { w: n, h: n, wrap: gl.REPEAT })
}
const noise = noiseTexture()
const landTex = texture(country.rgba, { w: country.w, h: country.h }), maskTex = texture(country.mask, { w: country.w, h: country.h, one: true }), hillTex = texture(hillImg)
let sky = CALM, report = null, skyTex = null
const applySky = () => { sky = set.weather && report || CALM; gl.deleteTexture(skyTex); skyTex = texture(sky.pixels, { w: SKY.w, h: SKY.h, mip: false }) }
onSetting(applySky)
const atlases = [staticImg, scoutImg, ramImg, shipImg, workImg, bigImg].map(i => ({ t: texture(i), w: i.width, h: i.height }))

function roadMesh(list) { // one ribbon per line, widened in the shader
  let nv = 0, ni = 0; for (const l of list) { nv += l.n * 2; ni += (l.n - 1) * 6 }
  const v = new Float32Array(nv * 5), ix = new Uint32Array(ni); let o = 0, q = 0, base = 0
  for (const l of list) {
    for (let i = 0; i < l.n; i++) {
      const at = k => [l.pts[k * 2], l.pts[k * 2 + 1]], [x, y] = at(i), [px, py] = at(Math.max(0, i - 1)), [nx, ny] = at(Math.min(l.n - 1, i + 1))
      const a = Math.hypot(x - px, y - py) || 1, b = Math.hypot(nx - x, ny - y) || 1
      let d1x = (x - px) / a, d1y = (y - py) / a, d2x = (nx - x) / b, d2y = (ny - y) / b
      if (!i) { d1x = d2x; d1y = d2y } if (i === l.n - 1) { d2x = d1x; d2y = d1y }
      let mx = -(d1y + d2y), my = d1x + d2x; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml
      const k = 1 / Math.max(.5, -mx * d1y + my * d1x)
      for (const side of [-1, 1]) { v[o++] = x - W; v[o++] = y - SOUTH; v[o++] = mx * k; v[o++] = my * k; v[o++] = side }
      if (i) { const e = base + i * 2; ix[q++] = e - 2; ix[q++] = e - 1; ix[q++] = e; ix[q++] = e; ix[q++] = e - 1; ix[q++] = e + 1 }
    }
    base += l.n * 2
  }
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao)
  const bufs = [gl.createBuffer(), gl.createBuffer()]
  gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW)
  for (const [name, size, off] of [['aPos', 2, 0], ['aNorm', 2, 8], ['aSide', 1, 16]]) { const a = roadP.a(name); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, 20, off) }
  return { vao, bufs, count: ni }
}
const meshes = [6, 5, 4, 3, 2, 1, 0].map(cls => ({ cls, ...roadMesh(lines.filter(l => l.cls === cls)) }))

const MAXS = 24000, inst = new Float32Array(MAXS * 11), instBuf = gl.createBuffer(), instVao = gl.createVertexArray()
gl.bindVertexArray(instVao); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW)
for (const [name, size, off] of [['aRect', 4, 0], ['aUV', 4, 16], ['aMeta', 3, 32]]) { const a = spriteP.a(name); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, 44, off); gl.vertexAttribDivisor(a, 1) }

// --- camera ------------------------------------------------------------------
// North is up and the ground is squashed by half: the 30 degree AoE2 camera.
const HOME = [469000, 6118000], cam = { x: HOME[0], y: 6118000, z: .004 }
let vw = 1, vh = 1, dpr = 1, minZ = .002, flight = null
const toScreen = (x, y) => [(x - cam.x) * cam.z + vw / 2, (cam.y - y) * cam.z * .5 + vh / 2]
const toWorld = (sx, sy) => [cam.x + (sx - vw / 2) / cam.z, cam.y - (sy - vh / 2) * 2 / cam.z]
const MAXZ = 5
const town = createBuildings(gl, program, 'data/detail', t => { // the small paths of a fresh tile
  const made = [0, 1, 2].map(cls => { const l = t.paths.filter(p => p.cls === cls); return l.length && { cls, ...roadMesh(l) } }).filter(Boolean)
  t.lanes = made; t.paths = null; t.drop = () => made.forEach(m => { gl.deleteVertexArray(m.vao); m.bufs.forEach(b => gl.deleteBuffer(b)) })
})
function resize() {
  const fresh = vw === 1
  vw = innerWidth; vh = innerHeight; dpr = Math.min(2, devicePixelRatio || 1)
  for (const c of [canvas, labels]) { c.width = vw * dpr; c.height = vh * dpr }
  minZ = Math.min(vw / 440000, (vh - 60) * 2 / 300000) * .92
  if (fresh) cam.z = minZ * 1.04
  settle()
}
function settle() { cam.z = clamp(cam.z, minZ, MAXZ); cam.x = clamp(cam.x, W + 30000, E - 30000); cam.y = clamp(cam.y, SOUTH + 30000, N - 30000) }
function zoomAt(sx, sy, k) { flight = null; const [x, y] = toWorld(sx, sy); cam.z = clamp(cam.z * k, minZ, MAXZ); const [a, b] = toWorld(sx, sy); cam.x += x - a; cam.y += y - b; settle() }
function flyTo(x, y, z) { flight = { from: { ...cam }, to: { x, y, z }, t: 0 } }
addEventListener('resize', resize); resize()

const fingers = new Map(); let moved = 0, selected = null
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) moved = 0; flight = null })
canvas.addEventListener('pointermove', e => {
  const p = fingers.get(e.pointerId); if (!p) return
  const span = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }
  const before = fingers.size === 2 ? span() : 0, dx = (e.clientX - p[0]) / fingers.size, dy = (e.clientY - p[1]) / fingers.size
  fingers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy)
  cam.x -= dx / cam.z; cam.y += dy * 2 / cam.z; settle()
  if (before) { const [a, b] = [...fingers.values()]; zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, span() / before) }
})
const lift = e => { if (fingers.delete(e.pointerId) && e.type === 'pointerup' && moved < 6) pick(e.clientX, e.clientY) }
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift)
canvas.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * .0016)) }, { passive: false })
addEventListener('keydown', e => {
  const s = 90 / cam.z, act = { ArrowLeft: () => cam.x -= s, ArrowRight: () => cam.x += s, ArrowUp: () => cam.y += s * 1.6, ArrowDown: () => cam.y -= s * 1.6, '+': () => zoomAt(vw / 2, vh / 2, 1.4), '=': () => zoomAt(vw / 2, vh / 2, 1.4), '-': () => zoomAt(vw / 2, vh / 2, 1 / 1.4), Escape: () => selected = null }[e.key]
  if (act && !e.ctrlKey && !e.metaKey) { act(); settle(); if (e.key.startsWith('Arrow')) { flight = null; e.preventDefault() } }
})
$('in').onclick = () => zoomAt(vw / 2, vh / 2, 1.8); $('out').onclick = () => zoomAt(vw / 2, vh / 2, 1 / 1.8)

// --- scenery -----------------------------------------------------------------
// Points form a hierarchy: every point of one zoom level is also in the next, so zooming in only adds things.
const TOP = 2, spriteScale = z => clamp(.27 + .068 * Math.log2(z / .0035), .27, .78)
const levelOf = z => Math.log2(z * .62 / spriteScale(z))
const CELL = { tree: 20, house: 37 }, CHUNK = 12, chunks = new Map()
const PINES = ['pine0', 'pine1', 'pine2', 'pine3'], LEAFY = ['oak0', 'oak1', 'birch', 'oak2'], HOUSES = ['house0', 'house1', 'house2', 'house3', 'house0', 'house1', 'house4']
// Regional village styles. Cities keep their brick towns. shortcut: hand-drawn borders by latitude and longitude, fine for a game map.
const STYLES = {
  coast: { houses: ['fishhut', 'fishhut', 'fishhut', 'house4'], props: ['nets', 'fence', 'shrine'], chapel: 'chapel', icon: ['fishhut', 'nets'] },
  samogitia: { houses: ['loghouse', 'house4', 'loghouse', 'house2'], props: ['shrine', 'fence', 'hay'], chapel: 'woodchurch', icon: ['woodchurch', 'loghouse'] },
  north: { houses: ['house2', 'barn', 'house4', 'granary', 'house0'], props: ['hay', 'fence', 'mill'], chapel: 'chapel', icon: ['mill', 'barn'] },
  dzukija: { houses: ['loghouse', 'loghouse', 'loghouse', 'granary'], props: ['well', 'fence', 'shrine'], chapel: 'woodchurch', icon: ['loghouse', 'granary'] },
}
const inCity = (x, y) => map.cities.some(c => x > c.box[0] && x < c.box[2] && y > c.box[1] && y < c.box[3])
const styleOf = (x, y) => inCity(x, y) ? null : STYLES[styleAt(...fromLKS(x, y))]
const child = (i, j, l, t) => hash(i, j, l * 7 + t + 900) * 4 | 0
function chunk(type, L, ci, cj) {
  const key = `${type}${L},${ci},${cj}`; let out = chunks.get(key); if (out) return out
  if (chunks.size > 6000) chunks.clear()
  out = []; const z = 2 ** L, t = type === 'tree' ? 0 : 1, fineCell = CELL[type] / 2 ** TOP, land = [0, 0, 0, 0]
  for (let a = 0; a < CHUNK * CHUNK; a++) {
    const i0 = ci * CHUNK + a % CHUNK, j0 = cj * CHUNK + (a / CHUNK | 0); let i = i0, j = j0
    for (let l = L; l < TOP; l++) { const q = child(i, j, l, t); i = i * 2 + (q & 1); j = j * 2 + (q >> 1) }
    const x = (i + hash(i, j, 1 + t)) * fineCell, y = (j + hash(i, j, 3 + t)) * fineCell, h = hash(i, j, 11 + t), h2 = hash(i, j, 17 + t)
    if (!explored(x, y) || !landAt(x, y, land) || land[2] > (t ? .12 : .2)) continue
    let kind = null
    if (!t) {
      if (land[3] > .3) kind = h < .1 ? LEAFY[h2 * 3 | 0] : null
      else if (land[0] > .34 + .22 * h) kind = h2 < .32 + .55 * Math.sin(x / 31000 + 1) * Math.sin(y / 27000) + .25 ? PINES[h * 4 | 0] : LEAFY[h * 4 | 0]
      else if (h < .045) kind = h2 < .45 ? 'bush' : h2 < .9 ? LEAFY[h2 * 40 % 4 | 0] : 'rocks'
    } else {
      const st = (land[3] > .2 || h < .05) && styleOf(x, y), pick = a => a[h2 * 997 % a.length | 0]
      if (land[3] > .24 + .2 * h) kind = h2 < .025 ? 'church' : h2 < .04 ? st?.chapel || 'chapel' : h2 < .055 && !st ? 'tower' : h2 < .07 && !st ? 'market' : st ? pick(h2 < .2 ? st.props : st.houses) : HOUSES[h2 * 70 % 7 | 0]
      else if (land[0] < .3 && land[1] > .3 && h < .05) kind = st ? pick(h2 < .35 ? st.props : st.houses) : h2 < .3 ? 'mill' : 'house4'
    }
    if (!kind) continue
    // Sprites stand up from their foot, so also keep the ground just behind them clear of roads.
    const r = (t ? 17 : 9) / z, up = (t ? 34 : 24) / z
    if (nearRoad(x, y, r, z * 1.5) || nearRoad(x, y + up, r * .8, z * 1.5)) continue
    const fresh = child(i0 >> 1, j0 >> 1, L - 1, t) !== (i0 & 1) + (j0 & 1) * 2
    out.push({ x, y, kind, thin: !t && land[0] < .75 && hash(i, j, 29) > .3, /* outside mapped woods most make room for real houses */ from: fresh ? hash(i, j, 23 + t) * .9 : -1 }) // how far into this zoom level it appears
  }
  chunks.set(key, out); return out
}

const TOWN_Z = .03 // below this, towns are drawn as a single building

// --- live traffic ------------------------------------------------------------
let sensorsTotal = 0, sensorsLive = 0, newest = 0
function nearestOn(l, x, y) {
  let best = 1e18, at = 0
  for (let i = 1; i < l.n; i++) {
    const ax = l.pts[i * 2 - 2], ay = l.pts[i * 2 - 1], dx = l.pts[i * 2] - ax, dy = l.pts[i * 2 + 1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2
    if (d < best) { best = d; at = i + t }
  }
  const i = Math.min(l.n - 1, Math.floor(at)), k = Math.max(1, i)
  return { s: l.s[k - 1] + (at - k) * (l.s[k] - l.s[k - 1]), off: Math.sqrt(best), dx: l.pts[k * 2] - l.pts[k * 2 - 2], dy: l.pts[k * 2 + 1] - l.pts[k * 2 - 1] }
}
const STEP = 1000, SHARE = { 3: .35, 4: .2, 5: .08 }
const finish = f => { f.peak = Math.max(...f.perKm); return f.peak > 0 ? f : null }
function applySensors({ total, sensors }) {
  sensorsTotal = total; sensorsLive = sensors.length
  newest = sensors.reduce((m, s) => Math.max(m, Date.parse(s.date)), 0)
  const byRoad = Map.groupBy(sensors, s => s.road)
  for (const c of map.cities) { // city streets have no sensors: estimate from the sensors around the city
    const b = c.box, near = sensors.flatMap(s => s.lanes).filter(q => q.x > b[0] - 4000 && q.x < b[2] + 4000 && q.y > b[1] - 4000 && q.y < b[3] + 4000)
    c.flow = near.length ? near.reduce((a, q) => a + q.perHour, 0) / near.length : 0; c.sensorLanes = near.length
  }
  for (const l of lines) {
    l.flow = [null, null]
    const own = l.ref && byRoad.get(l.ref)
    if (own) {
      const spots = own.flatMap(s => s.lanes.map(q => ({ q, s, p: nearestOn(l, q.x, q.y) })))
      for (const dir of l.oneway ? [0] : [0, 1]) {
        const mine = spots.filter(o => (o.q.dx * o.p.dx + o.q.dy * o.p.dy) * (dir ? -1 : 1) > 0); if (!mine.length) continue
        const n = Math.max(2, Math.ceil(l.len / STEP) + 1), f = { perKm: [], perHour: [], src: [], speed: 70, step: l.len / (n - 1) }
        for (let i = 0; i < n; i++) { // blend the two closest sensors on the same road
          const near = mine.map(o => ({ o, d: Math.abs(o.p.s - i * f.step) + o.p.off + 50 })).sort((a, b) => a.d - b.d).slice(0, 2)
          let w = 0, v = 0, k = 0; for (const { o, d } of near) { const g = 1 / (d * d); w += g; v += o.q.perHour * g; k += (o.q.speed || 70) * g }
          f.perHour.push(v / w); f.perKm.push(v / w / Math.max(10, k / w)); f.src.push(near[0].o)
        }
        const fast = mine.filter(o => o.q.speed); if (fast.length) f.speed = fast.reduce((a, o) => a + o.q.speed, 0) / fast.length
        l.flow[dir] = finish(f)
      }
    } else {
      const c = l.city || map.cities.find(c => l.pts[0] > c.box[0] && l.pts[0] < c.box[2] && l.pts[1] > c.box[1] && l.pts[1] < c.box[3]), share = SHARE[l.city ? l.cls : l.cls + 3]
      if (c?.flow && share) for (const dir of l.oneway ? [0] : [0, 1]) l.flow[dir] = finish({ est: c, speed: 32, step: l.len || 1, perHour: [c.flow * share, c.flow * share], perKm: [c.flow * share / 32, c.flow * share / 32] })
    }
  }
}

const buses = new Map(), ships = new Map()
function track(store, list, { glide, jump, steer }) { // moves everything smoothly from its last position to the new one
  const now = performance.now(), seen = new Set()
  for (const b of list) {
    const [x, y] = toLKS(b.lat, b.lon), old = store.get(b.id), a = (90 - b.heading) * Math.PI / 180, dir = sixteenth(Math.cos(a), Math.sin(a)); seen.add(b.id)
    if (!old) { store.set(b.id, { ...b, x, y, fx: x, fy: y, tx: x, ty: y, t0: now, dur: 1, dir, walk: 0 }); continue }
    const far = Math.hypot(x - old.tx, y - old.ty)
    if (far > 3) {
      old.dur = clamp(now - old.t0, BUS_EVERY * 1.15, glide); old.fx = old.x; old.fy = old.y; old.tx = x; old.ty = y; old.t0 = now
      if (far > jump) { old.fx = x; old.fy = y }
      if (!steer && Math.hypot(x - old.fx, y - old.fy) > 4) old.dir = sixteenth(x - old.fx, y - old.fy)
    }
    if (steer) old.dir = dir
    for (const k in b) if (k !== 'heading') old[k] = b[k]
  }
  for (const id of store.keys()) if (!seen.has(id)) store.delete(id)
}
const advance = (b, now) => { const t = clamp((now - b.t0) / b.dur, 0, 1); b.x = lerp(b.fx, b.tx, t); b.y = lerp(b.fy, b.ty, t) }
const BUS_EVERY = 10000
const trouble = {}
async function poll(url, every, use, label) {
  try { const d = await getJSON(url); use(d); trouble[label] = d.failed?.length ? `${label}: no data from ${d.failed.join(', ')}` : '' }
  catch (e) { console.error(e); trouble[label] = `${label} unavailable, retrying` }
  const t = Object.values(trouble).filter(Boolean).join('. '); $('notice').hidden = !t; $('notice').textContent = t
  setTimeout(poll, every, url, every, use, label)
}

// --- drawing -----------------------------------------------------------------
let items = [], units = [], scoutCount = 0
const put = (sx, sy, tex, u, v, w, h, ay, k, alpha = 1) => { items.push({ sy, x: sx - w * k / 2, y: sy - (h - ay) * k, w: w * k, h: h * k, u, v, uw: w, vh: h, tex, alpha }) }
const putStatic = (kind, sx, sy, k, alpha) => { const [x, y, w, h, ay] = sprites.statics[kind]; put(sx, sy, 0, x, y, w, h, ay, k, alpha) }
const unitScale = z => clamp(.40 + .088 * Math.log2(z / .004), .40, 1)

function scenery() {
  const L0 = levelOf(cam.z), L = Math.floor(L0), f = L0 - L, k = spriteScale(cam.z), [x0, y1] = toWorld(-60, -40), [x1, y0] = toWorld(vw + 60, vh + 130)
  const base = cam.z < TOWN_Z ? .30 : clamp(.42 + .12 * Math.log2(cam.z / TOWN_Z), .42, 1), shown = [], close = clamp((cam.z - .6) / .5, 0, 1)
  for (const m of LANDMARKS) if (cam.z > .009) {
    const [sx, sy] = toScreen(lerp(m.x, m.tx, close), lerp(m.y, m.ty, close)), [, , w, , ay] = sprites.statics[m.kind], big = Math.max(base, (m.size || 0) * cam.z) // up close at true place and size
    if (sx > -200 && sx < vw + 200 && sy > -50 && sy < vh + 250) { shown.push([m.kind, sx, sy, big]); cleared.push([sx, sy, w * .42 * big, ay * big * .9, ay * big * .7]) }
  }
  const onCleared = (sx, sy) => cleared.some(c => Math.abs(sx - c[0]) < c[2] && sy > c[1] - c[3] && sy < c[1] + c[4])
  const real = clamp((cam.z - NEAR_Z) / (FULL_Z - NEAR_Z) * 4, 0, 1) // the old houses are gone before the real ones are fully up
  for (const type of ['tree', 'house']) {
    if (type === 'house' && cam.z < TOWN_Z * .75) continue
    const size = CELL[type] / 2 ** L * CHUNK
    for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(y0 / size); j <= Math.floor(y1 / size); j++) for (const o of chunk(type, L, i, j)) {
      const [sx, sy] = toScreen(o.x, o.y); if (sx < -60 || sx > vw + 60 || sy < -10 || sy > vh + 130) continue
      if (onCleared(sx, sy)) continue // nothing grows on or right in front of a building site or landmark
      const gone = real && town.covers(o.x, o.y) && (type === 'house' || o.thin || town.blocked(o.x, o.y)) ? real : 0; if (gone === 1) continue // real buildings take over
      putStatic(o.kind, sx, sy, k * (type === 'tree' ? 1 : .92), clamp((f - o.from) * 25, 0, 1) * (1 - gone))
    }
  }
  if (real) for (const t of town.inView) for (let i = 0; i < t.trees.length; i += 2) { // single trees that really stand there, a share of them until close
    if (i * .309017 % 1 > cam.z / 2.2) continue
    const [sx, sy] = toScreen(t.trees[i], t.trees[i + 1]); if (sx > -60 && sx < vw + 60 && sy > -10 && sy < vh + 130 && !onCleared(sx, sy)) putStatic(LEAFY[i / 2 % 3], sx, sy, k * .8, real)
  }
  for (const [kind, sx, sy, big] of shown) { const b = big > 1 && sprites.big[kind]; b ? put(sx, sy, 5, ...b, big / 3) : putStatic(kind, sx, sy, big) }
}

let townStyle
function townsAndLabels() {
  townStyle ??= map.towns.map(([, x, y]) => styleOf(x, y))
  ink.setTransform(dpr, 0, 0, dpr, 0, 0); ink.clearRect(0, 0, vw, vh); ink.textAlign = 'center'; ink.lineJoin = 'round'
  const taken = [], free = (x, y, w, h) => { if (taken.some(t => Math.abs(t[0] - x) < (t[2] + w) / 2 && Math.abs(t[1] - y) < (t[3] + h) / 2)) return false; taken.push([x, y, w, h]); return true }
  const write = (text, x, y, size, color = '#fff3cf') => { ink.font = `600 ${size}px "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`; ink.strokeStyle = 'rgba(20,10,4,.85)'; ink.lineWidth = 4; ink.strokeText(text, x, y); ink.fillStyle = color; ink.fillText(text, x, y) }
  map.towns.forEach(([name, x, y, pop], i) => {
    const [sx, sy] = toScreen(x, y); if (sx < -40 || sx > vw + 40 || sy < -20 || sy > vh + 60) return
    const major = i < 7, size = major ? 17 : 13
    if (cam.z < TOWN_Z) {
      if (!free(sx, sy - 8, Math.max(major ? 84 : 58, name.length * size * .56), major ? 62 : 46)) return
      const k = (major ? .34 : .3) * clamp(1 + .16 * Math.log2(cam.z / .004), 1, 1.5), h = hash(i, 3)
      if (major) { putStatic('house0', sx - 34, sy + 4, k * 1.1); putStatic('castle', sx, sy, k); putStatic('house3', sx + 34, sy + 6, k * 1.1); putStatic('house1', sx + 18, sy + 12, k) }
      else if (townStyle[i]) { const [a, b] = townStyle[i].icon; putStatic(a, sx, sy, k * 1.05); putStatic(b, sx - 19, sy + 6, k); if (pop > 12000) putStatic(townStyle[i].houses[1], sx + 19, sy + 5, k) }
      else { putStatic(h < .5 ? 'church' : 'chapel', sx, sy, k * 1.05); putStatic('house0', sx - 17, sy + 5, k); if (pop > 12000) putStatic('house1', sx + 19, sy + 5, k) }
      write(name, sx, sy + (major ? 33 : 24), size)
    } else if (cam.z < .5 && free(sx, sy, name.length * 13, 30)) write(name, sx, sy, major ? 24 : 18)
  })
  if (cam.z >= TOWN_Z) for (const m of LANDMARKS) { const [sx, sy] = cam.z > 1 ? toScreen(m.tx, m.ty) : toScreen(m.x, m.y); if (sx > 0 && sx < vw && sy > 0 && sy < vh && free(sx, sy + 22, m.name.length * 8, 20)) write(m.name, sx, sy + Math.max(24, sprites.statics[m.kind][4] * .85 * Math.min((m.size || 0) * cam.z, 4)), 14, '#ffd97a') }
}

function riders(dt, now) {
  const z = cam.z, k = unitScale(z), [x0, y1] = toWorld(-50, -20), [x1, y0] = toWorld(vw + 50, vh + 60), boost = Math.max(1, 13 / (20 * z)) // real speed up close, hurried when zoomed out
  scoutCount = 0
  for (const l of lines) {
    if (SHOW[l.cls] > z || l.len * z < 24) continue
    for (let dir = 0; dir < 2; dir++) {
      const f = l.flow[dir]; if (!f || f.est && z < SHOW[l.cls] * 2) continue
      l.shift[dir] += f.speed / 3.6 * boost * dt
      if (l.box[2] < x0 || l.box[0] > x1 || l.box[3] < y0 || l.box[1] > y1) continue
      const gap = 1000 / f.peak, stride = 2 ** Math.max(0, Math.ceil(Math.log2(62 * k / (gap * z)))), step = gap * stride, half = roadHalf(l.cls) * .5
      for (const [a, b, bx0, by0, bx1, by1] of l.blocks) {
        if (bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1) continue
        // Travel distance d runs along the direction of movement; slot k sits at k*gap + shift.
        const d0 = dir ? l.len - l.s[b] : l.s[a], d1 = dir ? l.len - l.s[a] : l.s[b]; let i = dir ? b : a + 1
        for (let slot = Math.ceil((d0 - l.shift[dir]) / step); slot * step + l.shift[dir] < d1; slot++) {
          const id = slot * stride, d = id * gap + l.shift[dir], s = dir ? l.len - d : d, q = s / f.step, qi = Math.min(f.perKm.length - 2, q | 0)
          if (hash(id, l.id, dir + 40) > lerp(f.perKm[qi], f.perKm[qi + 1], q - qi) / f.peak) continue
          if (dir) while (i > a + 1 && l.s[i - 1] > s) i--; else while (i < b && l.s[i] < s) i++
          const px = l.pts[i * 2 - 2], py = l.pts[i * 2 - 1], seg = l.s[i] - l.s[i - 1] || 1, t = (s - l.s[i - 1]) / seg, sign = dir ? -1 : 1
          const dx = (l.pts[i * 2] - px) / seg * sign, dy = (l.pts[i * 2 + 1] - py) / seg * sign
          let [sx, sy] = toScreen(px + dx * sign * t * seg, py + dy * sign * t * seg)
          if (!l.oneway) { sx += dy * half; sy += dx * half * .5 } // keep right
          if (sx < -50 || sx > vw + 50 || sy < -10 || sy > vh + 60) continue
          const fac = hash(id, l.id, 77) * 8 | 0, frame = (now / 85 + id * 3 & 7), n = fac * 128 + sixteenth(dx, dy) * 8 + frame
          put(sx, sy, 1, n % 32 * 96, (n >> 5) * 96, 96, 96, 26, k, clamp(Math.min(d, l.len - d) * z / 14, 0, 1)); scoutCount++
          units.push({ key: `${l.id}/${dir}/${id}`, sx, sy, k, l, f, fac, qi })
        }
      }
    }
  }
}
const TEAM = Object.fromEntries(sprites.cities.map((c, i) => [c, i]))
function rams(now) {
  const k = unitScale(cam.z) * lerp(.55, .95, clamp(Math.log2(cam.z / .03) / 2.6, 0, 1))
  for (const b of buses.values()) {
    const ox = b.x, oy = b.y; advance(b, now); b.walk += Math.min(6, Math.hypot(b.x - ox, b.y - oy) * Math.max(.4, cam.z))
    if (cam.z < .02) continue
    const [sx, sy] = toScreen(b.x, b.y); if (sx < -80 || sx > vw + 80 || sy < -20 || sy > vh + 100) continue
    const type = b.trolley ? 2 : /G$/i.test(b.route) ? 1 : 0, n = (type * 6 + TEAM[b.city]) * 48 + b.dir * 3 + (b.walk / 5 | 0) % 3
    put(sx, sy, 2, n % 32 * 128, (n >> 5) * 128, 128, 128, 44, k); units.push({ key: b.id, sx, sy, k, b, type })
  }
}
function fleet(now) {
  const k = clamp(.27 + .085 * Math.log2(cam.z / .003), .27, .9), drawn = [], gap = cam.z < TOWN_Z ? 70 * k : 0
  const order = [...ships.values()].sort((a, b) => b.bound - a.bound || b.speed - a.speed)
  for (const b of order) {
    advance(b, now); if (!explored(b.x, b.y)) continue
    const [sx, sy0] = toScreen(b.x, b.y), sy = sy0 + Math.sin(now / 900 + b.x) * 1.6 * k; if (sx < -90 || sx > vw + 90 || sy < -30 || sy > vh + 130) continue
    if (gap && drawn.some(d => Math.hypot(d[0] - sx, (d[1] - sy) * 1.6) < gap)) continue // zoomed out, one ship stands for a crowd
    drawn.push([sx, sy]); put(sx, sy, 3, b.dir * 160, (b.kind * 2 + +b.bound) * 160, 160, 160, 52, k); units.push({ key: b.id, sx, sy, k, ship: b })
  }
}
let works = [], cleared = [] // cleared = building sites on screen: x, y, size
const applyWorks = d => { works = d.works.map(w => { const [x, y] = toLKS(w.lat, w.lon); return { ...w, x, y, dir: sixteenth(w.dx, w.dy) } }) }
function sites(now) {
  cleared = []
  if (cam.z < .0045) return
  const k = clamp(.3 + .11 * Math.log2(cam.z / .005), .3, .9), gap = cam.z < TOWN_Z ? 130 * k : 0, drawn = []
  works.forEach((w, i) => {
    const [sx, sy] = toScreen(w.x, w.y); if (sx < -150 || sx > vw + 150 || sy < -60 || sy > vh + 180) return
    if (gap && drawn.some(d => Math.hypot(d[0] - sx, (d[1] - sy) * 1.6) < gap)) return // zoomed out, one site stands for a crowd
    drawn.push([sx, sy]); const u = { key: w.id, sx, sy, k, w }
    if (w.closed) put(sx, sy, 4, w.dir % 8 * 112, 144, 112, 112, 38, k)
    if (w.work) { // beside the road, on the side further from the viewer
      const a = w.dir % 8 * Math.PI / 8, off = roadHalf(0) + 54 * k; u.sx -= Math.sin(a) * off; u.sy -= Math.cos(a) * off * .5 * (a > Math.PI / 2 ? -1 : 1); if (a > Math.PI / 2) u.sx += 2 * Math.sin(a) * off
      const done = (Date.now() - w.start) / (w.end - w.start), stage = done > .67 ? 2 : done > .33 ? 1 : 0 // the building rises as the end date comes closer
      cleared.push([u.sx, u.sy, 66 * k, 34 * k, 74 * k]); put(u.sx, u.sy, 4, stage * 160, 0, 160, 144, 50, k); put(u.sx - 33 * k, u.sy + 21 * k, 4, ((i & 1) * 8 + (now / 110 + i * 3 & 7)) * 72, 256, 72, 80, 20, k)
    }
    units.push(u)
  })
}
const REAL = [9, 6, 4.5, 7, 5.5, 4.2, 2.9] // true half widths in metres, used once they are wider than the drawn ones
const roadHalf = c => Math.max(lerp(...HALF[c], clamp(Math.log2(cam.z / .004) / 8, 0, 1)), REAL[c] * cam.z)

function pick(x, y) {
  let best = 34; selected = null
  for (const u of units) { const d = Math.hypot(u.sx - x, u.sy - 18 * u.k - y); if (d < best) { best = d; selected = u.key } }
  panel()
}
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : `${m} min ago` }
function panel() {
  const u = selected && units.find(u => u.key === selected); $('panel').hidden = !u; if (!u) return
  const row = (k, v) => [k, v]; let title, rows, note
  if (u.ship) {
    const s = u.ship; title = ['Trade Cog', 'Heavy Galleon', 'Transport Ship', 'Fishing Ship', 'Galley', 'War Galley'][s.kind]
    rows = [row('Is really', `${s.name}, ${s.is}`), s.to && row('Destination', s.to), row('Speed', s.speed < .5 ? 'stopped' : `${Math.round(s.speed * 1.852)} km/h`), row('Last report', ago(s.at))]
    note = s.bound ? 'Live position. Flies the Lithuanian flag: its crew reports a Lithuanian destination.' : 'Live position. The crew types in the destination, so it can be wrong or missing.'
  } else if (u.w) {
    const w = u.w; title = w.work ? 'Villager building' : 'Palisade Wall'
    rows = [row('Is really', w.work ? w.closed ? 'roadworks, road closed' : 'roadworks' : 'closed road'), row('Road', w.street), w.text && row('Details', w.text), w.limit && row('Speed limit', `${w.limit} km/h`), w.end && row('Planned end', new Date(w.end).toLocaleDateString('lt-LT'))]
    note = 'Live notice from Via Lietuva.' + (w.work ? ' The building rises as the planned end date comes closer.' : '')
  } else if (u.b) {
    title = ['Battering Ram', 'Capped Ram', 'Siege Ram'][u.type]
    rows = [row('Is really', `${u.b.city} ${u.b.trolley ? 'trolleybus' : 'bus'} ${u.b.route}`), u.b.to && row('Heading to', u.b.to), row('Speed', `${Math.round(u.b.speed)} km/h`)]
    note = 'Live GPS position.'
  } else {
    title = `Scout of the ${sprites.factions[u.fac]}`
    const per = Math.round(u.f.perHour[u.qi]), src = u.f.src?.[u.qi]
    rows = [row('Road', u.l.ref || `${u.f.est.name} street`), row('Traffic here', `about ${per} vehicles an hour`), row('Average speed', `${Math.round(src ? src.q.speed || u.f.speed : u.f.speed)} km/h`), src && row('Sensor', `${src.s.name}, ${ago(Date.parse(src.s.date))}`)]
    note = src ? 'Traffic level from the nearest sensor. This rider is illustrative.' : `Estimated from ${u.f.est.name} highway sensors. City streets have none.`
  }
  $('panel').replaceChildren(Object.assign(document.createElement('h2'), { textContent: title }),
    ...rows.filter(Boolean).map(([k, v]) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = k; p.append(b, v); return p }),
    Object.assign(document.createElement('small'), { textContent: note }))
}

function noiseUniforms(u) {
  const z = cam.z * dpr, l = Math.log2(cam.z), L = Math.floor(l), off = []
  const frac = v => v - Math.floor(v)
  for (const div of [256, 1792]) for (const k of [L, L + 1]) off.push(frac(cam.x * 2 ** k / div), frac(cam.y * 2 ** k / div))
  gl.uniform2fv(u.uOff, off); gl.uniform2f(u.uLod, 2 ** L / z, 2 ** (L + 1) / z); gl.uniform1f(u.uMix, l - L); gl.uniform2f(u.uRes, canvas.width, canvas.height)
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, noise); gl.uniform1i(u.uNoise, 0)
  return L
}
function drawGround(now) {
  gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.BLEND)
  gl.useProgram(terrain.p); const u = terrain.u, L = noiseUniforms(u)
  const bind = (unit, t, name) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[name], unit) }
  const place = (b, pos, scale) => { gl.uniform2f(u[pos], (cam.x - b[0]) / (b[2] - b[0]), (b[3] - cam.y) / (b[3] - b[1])); gl.uniform2f(u[scale], 1 / (b[2] - b[0]), -1 / (b[3] - b[1])) }
  bind(1, landTex, 'uLand'); bind(2, maskTex, 'uMask'); place(map.box, 'uLandPos', 'uLandScale'); bind(4, hillTex, 'uHill'); bind(5, skyTex, 'uSky'); place(SKY.box, 'uSkyPos', 'uSkyScale')
  const gapTo = c => Math.hypot(Math.max(c.box[0] - cam.x, cam.x - c.box[2], 0), Math.max(c.box[1] - cam.y, cam.y - c.box[3], 0))
  const city = cam.z > .012 && map.cities.reduce((a, c) => gapTo(c) < gapTo(a) ? c : a)
  if (city && !city.land && !city.loading && gapTo(city) < vw / cam.z) {
    city.loading = true
    loadLand(`land_${city.key}`, city.box, city.size).then(l => { city.land = l; city.tex = texture(l.rgba, { w: l.w, h: l.h }); chunks.clear() }, e => console.error(e))
  }
  if (cam.z > .55) closeGround(now)
  const near = cam.z > .6 && ground && cam.x > ground.box[0] && cam.x < ground.box[2] && cam.y > ground.box[1] && cam.y < ground.box[3] ? ground : city
  gl.uniform1f(u.uCityOn, near?.tex ? 1 : 0); bind(3, near?.tex || landTex, 'uCity'); place((near || map).box, 'uCityPos', 'uCityScale')
  const q = [], r = Math.SQRT1_2
  for (const k of [L, L + 1]) { const s = 2 ** k / 92, m = v => ((v % 2048) + 2048) % 2048; q.push(m((cam.x - cam.y) * r * s), m((cam.x + cam.y) * r * s)) }
  gl.uniform2fv(u.uField, q); gl.uniform1f(u.uPx, 1 / (cam.z * dpr)); gl.uniform1f(u.uTime, now / 1000 % 3600); gl.uniform1f(u.uFog, set.fog ? 1 : 0)
  gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3)

  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.useProgram(roadP.p); noiseUniforms(roadP.u)
  gl.uniform2f(roadP.u.uCam, cam.x - W, cam.y - SOUTH); gl.uniform1f(roadP.u.uZ, cam.z * dpr)
  const lanes = clamp((cam.z - NEAR_Z) / .3, 0, 1); if (lanes) for (const t of town.inView) for (const m of t.lanes) { gl.uniform3fv(roadP.u.uCol, COLOR[6]); gl.uniform1f(roadP.u.uHalf, [1, 2, 2.7][m.cls] * cam.z * dpr * lanes); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0) }
  for (const m of meshes) if (SHOW[m.cls] <= cam.z) { gl.uniform3fv(roadP.u.uCol, COLOR[m.cls]); gl.uniform1f(roadP.u.uHalf, roadHalf(m.cls) * dpr); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0) }
}
function drawSprites() {
  items.sort((a, b) => a.sy - b.sy)
  const n = Math.min(items.length, MAXS); let o = 0
  for (let i = 0; i < n; i++) {
    const s = items[i], a = atlases[s.tex]
    inst[o++] = s.x * dpr; inst[o++] = s.y * dpr; inst[o++] = s.w * dpr; inst[o++] = s.h * dpr
    inst[o++] = s.u / a.w; inst[o++] = s.v / a.h; inst[o++] = s.uw / a.w; inst[o++] = s.vh / a.h; inst[o++] = s.alpha; inst[o++] = s.tex; inst[o++] = s.sy * dpr
  }
  gl.useProgram(spriteP.p); gl.uniform2f(spriteP.u.uRes, canvas.width, canvas.height)
  atlases.forEach((a, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform1i(spriteP.u['uT' + i], i) })
  gl.bindVertexArray(instVao); gl.bindBuffer(gl.ARRAY_BUFFER, instBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, o)
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n)
}

// The uniforms clouds and falling weather share: where the screen lies on the map and in the weather picture.
function skyUniforms({ p, u }) {
  gl.useProgram(p); gl.uniform1f(u.uPx, 1 / (cam.z * dpr)); gl.uniform2f(u.uRes, canvas.width, canvas.height)
  for (const [b, pos, scale] of [[map.box, 'uLandPos', 'uLandScale'], [SKY.box, 'uSkyPos', 'uSkyScale']]) { gl.uniform2f(u[pos], (cam.x - b[0]) / (b[2] - b[0]), (b[3] - cam.y) / (b[3] - b[1])); gl.uniform2f(u[scale], 1 / (b[2] - b[0]), -1 / (b[3] - b[1])) }
  [[noise, 'uNoise'], [maskTex, 'uMask'], [skyTex, 'uSky']].forEach(([tex, name], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); if (u[name]) gl.uniform1i(u[name], i) })
}
const drift = [0, 0]
function drawClouds(dt) { // thick from high up, gone before single towns fill the view
  const frac = v => v - Math.floor(v), at = []
  drift[0] += sky.wind[0] * 60 * dt; drift[1] += sky.wind[1] * 60 * dt // real direction, hurried so it can be seen
  const fade = clamp(Math.log2(.015 / cam.z) / 1.3, 0, 1); if (!fade) return
  for (const [size, v] of [[290000, 1], [470000, .7], [90000, 1.25]]) at.push(frac((cam.x - drift[0] * v) / size), frac((cam.y - drift[1] * v) / size))
  skyUniforms(cloudP); gl.uniform2fv(cloudP.u.uAt, at); gl.uniform1f(cloudP.u.uFade, fade)
  gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3)
}
function drawFall(now) {
  if (!sky.wet) return
  skyUniforms(fallP); gl.uniform1f(fallP.u.uTime, now / 1000 % 3600); gl.uniform1f(fallP.u.uDpr, dpr); gl.uniform1f(fallP.u.uSlant, clamp(sky.wind[0] / 60, -.6, .6))
  gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3)
}

// --- HUD ---------------------------------------------------------------------
const GO = [['All Lithuania'], ...map.cities.map(c => [c.name, (c.box[0] + c.box[2]) / 2, (c.box[1] + c.box[3]) / 2])]
const CENTRES = { Vilnius: [54.687, 25.280], Kaunas: [54.8975, 23.905], Klaipėda: [55.708, 21.137], Šiauliai: [55.932, 23.314], Panevėžys: [55.733, 24.358], Alytus: [54.397, 24.041], Druskininkai: [54.018, 23.972] }
for (const [name] of GO) {
  const b = document.createElement('button'); b.className = 'wood'; b.textContent = name; $('cities').append(b)
  b.onclick = () => CENTRES[name] ? flyTo(...toLKS(...CENTRES[name]), .2) : flyTo(...HOME, minZ * 1.04)
}
const mini = $('mini'), MW = mini.width, MH = mini.height, mg = mini.getContext('2d'), base = new ImageData(MW, MH)
onSetting(() => {
  for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
    const x = lerp(W, E, i / MW), y = lerp(N, SOUTH, j / MH), c = [0, 0, 0, 0], dark = !explored(x, y); sample(country, x, y, c)
    let rgb = c[2] > .4 ? [44, 110, 190] : c[0] > .45 ? [38, 74, 34] : c[3] > .3 && !dark ? [205, 80, 50] : [126, 140, 62]
    if (dark) rgb = set.fog ? rgb.map(v => v * .4) : [12, 10, 8]
    base.data.set([...rgb, 255], (j * MW + i) * 4)
  }
})
function minimap() {
  mg.putImageData(base, 0, 0)
  const X = x => (x - W) / (E - W) * MW, Y = y => (N - y) / (N - SOUTH) * MH, [x0, y1] = toWorld(0, 0), [x1, y0] = toWorld(vw, vh)
  mg.fillStyle = '#ffdf5a'; for (const b of buses.values()) mg.fillRect(X(b.x) - 1, Y(b.y) - 1, 2, 2)
  mg.fillStyle = '#fff'; for (const s of ships.values()) if (explored(s.x, s.y)) mg.fillRect(X(s.x) - 1, Y(s.y) - 1, 2, 2)
  mg.strokeStyle = '#fff'; mg.lineWidth = 1.5; mg.strokeRect(X(x0), Y(y1), X(x1) - X(x0), Y(y0) - Y(y1))
}
const jump = e => { const r = mini.getBoundingClientRect(); flight = null; cam.x = lerp(W, E, (e.clientX - r.left) / r.width); cam.y = lerp(N, SOUTH, (e.clientY - r.top) / r.height); settle() }
mini.addEventListener('pointerdown', e => { mini.setPointerCapture(e.pointerId); jump(e) }); mini.addEventListener('pointermove', e => { if (e.buttons) jump(e) })
const light = () => document.documentElement.style.setProperty('--dark', set.night ? darkness(new Date()).toFixed(3) : 0)
onSetting(light); setInterval(light, 60000)
function hud() {
  $('scouts').textContent = scoutCount; $('rams').textContent = buses.size
  $('ships').textContent = [...ships.values()].filter(s => explored(s.x, s.y)).length
  $('works').textContent = works.length
  $('sensors').textContent = sensorsTotal ? `${sensorsLive} / ${sensorsTotal}` : '…'; $('when').textContent = newest ? ago(newest) : '…'
  panel(); minimap()
  ridersInView(units.filter(u => u.l), cam.z, vw)
}

// --- main loop ---------------------------------------------------------------
let last = performance.now(), hudAt = 0
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now
  if (flight) {
    flight.t = Math.min(1, flight.t + dt / 1.6); const t = flight.t * flight.t * (3 - 2 * flight.t), { from, to } = flight
    cam.z = from.z * (to.z / from.z) ** t
    const k = Math.abs(to.z / from.z - 1) < .01 ? t : (1 / cam.z - 1 / from.z) / (1 / to.z - 1 / from.z) // keeps the target steady on screen while zooming
    cam.x = lerp(from.x, to.x, k); cam.y = lerp(from.y, to.y, k); if (flight.t === 1) flight = null
  }
  items = []; units = []
  sites(now); scenery(); townsAndLabels(); riders(dt, now); rams(now); fleet(now)
  const u = selected && units.find(u => u.key === selected)
  if (u) { ink.strokeStyle = '#fff'; ink.lineWidth = 1.5; ink.beginPath(); ink.ellipse(u.sx, u.sy, (u.ship || u.w ? 62 : u.b ? 46 : 24) * u.k, (u.ship || u.w ? 31 : u.b ? 23 : 12) * u.k, 0, 0, 7); ink.stroke() }
  const [x0, y1] = toWorld(0, 0), [x1, y0] = toWorld(vw, vh + 40 * cam.z)
  town.update(cam, x0, y0, x1, y1, now); drawGround(now)
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); town.draw(cam, dpr, canvas.width, canvas.height)
  gl.depthMask(false); drawSprites(); gl.disable(gl.DEPTH_TEST); drawClouds(dt); drawFall(now)
  if (now - hudAt > 400) { hudAt = now; hud() }
  requestAnimationFrame(frame)
}
poll('/api/roads', 60000, applySensors, 'Road sensors')
poll('/api/buses', BUS_EVERY, d => track(buses, d.buses, { glide: BUS_EVERY * 1.15, jump: 1500 }), 'Buses')
poll(SHIPS_URL, 60000, d => track(ships, parseShips(d), { glide: 180000, jump: 9000, steer: true }), 'Ships')
poll('/api/works', 300000, applyWorks, 'Roadworks')
poll(WEATHER_URL, 900000, d => { report = parseWeather(d); applySky() }, 'Weather')
$('loading').remove()
requestAnimationFrame(frame)
