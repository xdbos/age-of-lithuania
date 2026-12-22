// Turns the 10 km squares of fetch_detail.py into compact files of buildings with real roof shapes, small roads and trees.
// Usage: node tools/build_detail.mjs <folder with squares> [i_j ...]   (redo only these squares)
// Writes public/data/detail/<x>_<y>_<size>.bin: gzipped JSON { "x_y": tile } with 1 km tiles, covering size x size km. Crowded places get smaller files.
import fs from 'node:fs'
import { promisify } from 'node:util'
import { gzip as gz } from 'node:zlib'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { ShapeUtils, Vector2 } from 'three'
import { simple, raise } from '../public/roofs.js'
import { fromLKS, styleAt } from '../public/geo.js'
import { LANDMARKS } from '../public/landmarks.js'

const flatten = (outer, holes = []) => ShapeUtils.triangulateShape(outer.map(p => new Vector2(p[0], p[1])), holes.map(r => r.map(p => new Vector2(p[0], p[1]))))
// An outline that touches or crosses itself sends the library into minutes of work and gigabytes of memory.
function touches(rings) {
  const walls = rings.flatMap(r => r.map((a, i) => [a, r[(i + 1) % r.length]]))
  return rings.flat().some(p => walls.some(([a, b]) => {
    if (a === p || b === p) return false
    const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]) < .25
  }))
}
const area = r => { let s = 0; for (let i = 0; i < r.length; i++) { const [a, b] = r[i], [c, d] = r[(i + 1) % r.length]; s += a * d - c * b } return s / 2 }
function clean(flat, ccw) { // drops the repeated last point, tiny edges and points on straight walls
  let r = []; for (let i = 0; i < flat.length; i += 2) r.push([flat[i], flat[i + 1]])
  r = r.filter((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > .35 })
  for (let i = 0; r.length > 4 && i < r.length;) {
    const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1])
    if (Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / (L || 1) < .3) r.splice(i, 1); else i++
  }
  return area(r) > 0 === ccw ? r : r.reverse()
}
// Medieval stand-ins: 0 plaster and timber house, 1 brick house, 2 timber barn or shed, 3 stone hall, 4 church, 5 log house, 6 painted fisher house.
const LOGS = { samogitia: .6, dzukija: .8, north: .25, plain: .2 }
function style(t, m2, rnd, region) { // region: a village style of geo.js, 'plain' for other countryside, null in the cities
  const b = t.building, floors = parseFloat(t['building:levels']) || (parseFloat(t.height) / 3.2) || 0
  if (/church|chapel|cathedral|monastery|synagogue|temple|mosque/.test(b) || t.amenity === 'place_of_worship') return { kind: 4, wall: m2 > 250 ? 12 : 6, roof: 9 }
  if (/garage|shed|service|kiosk|barn|hut|carport|greenhouse|farm_aux|roof/.test(b) || m2 < 40) return { kind: region === 'north' && m2 > 60 && rnd < .5 ? 3 : 2, wall: 2.6, roof: region && m2 > 60 ? 4.5 : 3 }
  if (/industrial|warehouse|retail|supermarket|parking|hangar|manufacture|sports/.test(b)) return { kind: m2 > 1500 || rnd < .5 ? 2 : 3, wall: 5.5, roof: 6 }
  const wall = Math.min(4, floors || (m2 > 350 ? 3 : m2 > 140 ? 2 : 1.4)) * 2.9
  if (/house|detached|cabin|bungalow|terrace|semi|farm/.test(b) || m2 < 160) {
    if (region === 'coast' ? rnd < .65 : rnd < LOGS[region]) return { kind: region === 'coast' ? 6 : 5, wall: Math.min(wall, 4.2), roof: 5.5 }
    const r = (rnd * 7.31) % 1; return { kind: r < .55 ? 0 : r < .75 ? 1 : 2, wall: Math.min(wall, 6), roof: 5.5 }
  }
  if (/apartments|residential|dormitory|hotel/.test(b)) return { kind: rnd < .5 ? 1 : rnd < .8 ? 0 : 3, wall, roof: 6 }
  return { kind: rnd < .4 ? 0 : rnd < .7 ? 1 : 3, wall, roof: 6 }
}

function thin(p, tol) { // Douglas-Peucker
  if (p.length < 3) return p
  const a = p[0], b = p[p.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); let best = tol, at = 0
  p.forEach((q, i) => { const d = L > .01 ? Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / L : Math.hypot(q[0] - a[0], q[1] - a[1]); if (d > best) { best = d; at = i } })
  return at ? [...thin(p.slice(0, at + 1), tol).slice(0, -1), ...thin(p.slice(at), tol)] : [a, b]
}

async function main() {
  const [src, ...only] = process.argv.slice(2), dir = 'public/data/detail', TILE = 1000, CELL = 10, BATCH = 300, WORKERS = 8, gzip = promisify(gz)
  const cities = JSON.parse(fs.readFileSync('public/data/map.json', 'utf8')).cities.map(c => c.box), inCity = (x, y) => cities.some(b => x > b[0] && x < b[2] && y > b[1] && y < b[3])
  const total = { buildings: 0, 'by outline': 0, 'flat roofs': 0, files: 0, MB: 0, 'biggest KB': 0 }, names = []

  // Builds list[from..to) and resolves with where it stopped: a shape that keeps the library busy for 2 s is retried with a flat roof.
  const batch = (list, from, to) => new Promise((yes, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: list.slice(from, to).map(({ rings, roof, plain }) => ({ rings, roof, plain })), stderr: true, stdout: true })
    let at = from, timer; const end = v => { clearTimeout(timer); w.terminate(); yes(v) }
    const watch = ms => { clearTimeout(timer); timer = setTimeout(() => { list[at].plain = true; end(at) }, ms) }
    w.on('message', m => { if (!m) return end(to); list[at++].done(m); watch(2000) }); w.once('error', no); watch(15000)
  })
  let running = 0; const queue = []
  const slot = () => running < WORKERS ? (running++, null) : new Promise(r => queue.push(r)), free = () => { const r = queue.shift(); if (r) r(); else running-- }
  const shapes = list => Promise.all(Array.from({ length: Math.ceil(list.length / BATCH) }, async (_, k) => {
    await slot(); try { let from = k * BATCH; const to = Math.min(list.length, from + BATCH); while (from < to) from = await batch(list, from, to) } finally { free() }
  }))

  async function square(name) {
    const [ci, cj] = name.split('_').map(Number), X0 = ci * CELL, Y0 = cj * CELL, tiles = new Map(), hard = [], regions = new Map()
    const km = (v, from) => Math.min(from + CELL - 1, Math.max(from, Math.floor(v / TILE)))
    const tile = (i, j) => { const k = `${i}_${j}`; if (!tiles.has(k)) tiles.set(k, { b: [], p: [], t: [] }); return tiles.get(k) }
    const region = (i, j) => { const k = i * 1e4 + j; if (!regions.has(k)) regions.set(k, inCity((i + .5) * TILE, (j + .5) * TILE) ? null : styleAt(...fromLKS((i + .5) * TILE, (j + .5) * TILE)) || 'plain'); return regions.get(k) }
    const steps = (p, size) => { const last = Array(size).fill(0); return p.flatMap(q => q.slice(0, size).map((v, k) => { const d = k < 2 ? v - last[k] : v; last[k] = v; return d })) } // x and y as steps from point to point
    const marks = LANDMARKS.map(m => [m.tx, m.ty, m.clear]); marks.push([marks[5][0] - 63, marks[5][1] - 27, 14]) // the cathedral's bell tower stands apart
    let seed = ci * 7919 + cj
    const add = (i, j, rings, { kind, wall, roof }, tower) => { // rings in metres; everything is rounded to 0.1 m from the corner of the tile first
      const whole = rings.map(r => r.map(p => [Math.round((p[0] - i * TILE) * 10), Math.round((p[1] - j * TILE) * 10)])), local = whole.map(r => r.map(p => [p[0] / 10, p[1] / 10])), into = tile(i, j).b, w = Math.round(wall * 10)
      total.buildings++
      if (local.length === 1 && simple(local[0])?.polygons.length > 2) { total['by outline']++; into.push([kind, w, tower ? -roof * 10 : roof * 10, steps(whole[0], 2)]); return }
      hard.push({ rings: local, roof, done: m => { if (m.flat) total['flat roofs']++; into.push([kind, w, whole.map(r => r.length), steps(m.pts.map(p => p.map(v => Math.round(v * 10))), 3), m.tri]) } })
    }
    for (const line of fs.readFileSync(`${src}/${name}.jsonl`, 'utf8').split('\n')) {
      if (line[2] === 'b') {
        const [, tags, raw] = JSON.parse(line); if (tags.building === 'no' || tags.building === 'ruins') continue
        const rings = raw.map((r, i) => clean(r, i === 0)).filter((r, i) => r.length > 2 && Math.abs(area(r)) > (i ? 12 : 8)); if (!rings.length || area(rings[0]) < 8) continue
        const o = rings[0], m2 = area(o), cx = o.reduce((a, p) => a + p[0], 0) / o.length, cy = o.reduce((a, p) => a + p[1], 0) / o.length, i = km(cx, X0), j = km(cy, Y0)
        if (marks.some(([x, y, r]) => Math.hypot(x - cx, y - cy) < r)) continue
        seed = seed * 16807 % 2147483647; const s = style(tags, m2, seed / 2147483647, region(i, j)); add(i, j, rings, s)
        if (s.kind === 4 && m2 > 250) { // a tower at the west end
          let best = 0, ux = 1, uy = 0; o.forEach((p, i) => { const q = o[(i + 1) % o.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L > best) { best = L; ux = (q[0] - p[0]) / L; uy = (q[1] - p[1]) / L } })
          if (ux > 0) { ux = -ux; uy = -uy }
          const far = Math.max(...o.map(p => (p[0] - cx) * ux + (p[1] - cy) * uy)) - 4, side = o.map(p => (p[1] - cy) * ux - (p[0] - cx) * uy), mid = (Math.min(...side) + Math.max(...side)) / 2
          const tx = cx + ux * far - uy * mid, ty = cy + uy * far + ux * mid, q = 3.6
          add(i, j, [[[-q, -q], [q, -q], [q, q], [-q, q]].map(([a, b]) => [tx + a * ux - b * uy, ty + a * uy + b * ux])], { kind: 4, wall: 22, roof: 11 }, true)
        }
      } else if (line[2] === 'p') {
        const [, cls, flat] = JSON.parse(line), pts = []; for (let k = 0; k < flat.length; k += 2) pts.push([flat[k], flat[k + 1]])
        const wide = /residential|unclassified|living|tertiary|secondary|primary/.test(cls), type = wide ? 2 : /service|pedestrian|track/.test(cls) ? 1 : 0
        let piece = [], at = null // cut where the line enters another tile, so no part disappears with a tile that is out of view
        const end = () => { if (at && piece.length > 1 && at[0] >= X0 && at[0] < X0 + CELL && at[1] >= Y0 && at[1] < Y0 + CELL && !(wide && inCity(...piece[piece.length >> 1]))) tile(...at).p.push([type, steps(piece.map(p => [Math.round((p[0] - at[0] * TILE) * 10), Math.round((p[1] - at[1] * TILE) * 10)]), 2)]) }
        for (const p of thin(pts, .7)) {
          const t = [Math.floor(p[0] / TILE), Math.floor(p[1] / TILE)]
          if (at && (t[0] !== at[0] || t[1] !== at[1])) { piece.push(p); end(); piece = [] }
          piece.push(p); at = t
        }
        end()
      } else if (line[2] === 't') { const [x, y] = JSON.parse(line)[1], i = km(x, X0), j = km(y, Y0); tile(i, j).t.push(Math.round((x - i * TILE) * 10), Math.round((y - j * TILE) * 10)) }
    }
    await shapes(hard)
    const write = async (x, y, size) => {
      const part = {}; let any = false
      for (let i = x; i < x + size; i++) for (let j = y; j < y + size; j++) { const t = tiles.get(`${i}_${j}`); if (t) { part[`${i}_${j}`] = t; any = true } }
      if (!any) return
      const z = await gzip(JSON.stringify(part), { level: 9 }), next = { 10: 5, 5: 1 }[size]
      if (next && z.length > 200e3) { for (let i = x; i < x + size; i += next) for (let j = y; j < y + size; j += next) await write(i, j, next); return }
      fs.writeFileSync(`${dir}/${x}_${y}_${size}.bin`, z); names.push(`${x}_${y}_${size}`); total.files++; total.MB += z.length / 1e6; total['biggest KB'] = Math.max(total['biggest KB'], z.length / 1e3 | 0)
    }
    await write(X0, Y0, CELL)
  }

  const todo = only.length ? only : fs.readdirSync(src).filter(f => f.endsWith('.jsonl')).map(f => f.slice(0, -6)), all = todo.length
  if (!only.length) fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  if (only.length) for (const n of JSON.parse(fs.readFileSync(`${dir}/index.json`, 'utf8'))) { const [x, y] = n.split('_'); if (only.includes(`${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`)) fs.rmSync(`${dir}/${n}.bin`, { force: true }); else names.push(n) }
  await Promise.all(Array.from({ length: 4 }, async () => { while (todo.length) { await square(todo.shift()); if (all > 50 && todo.length % 50 === 0) console.log(all - todo.length, 'of', all) } }))
  fs.writeFileSync(`${dir}/index.json`, JSON.stringify(names)); total.MB = Math.round(total.MB); console.log(total)
}

// The roof library never frees its memory, so workers build the shapes in small batches and are then thrown away.
if (!isMainThread) {
  globalThis.self = globalThis.window = globalThis // the library only knows browsers
  const { SkeletonBuilder } = (await import('straight-skeleton')).default
  await SkeletonBuilder.init()
  for (const { rings, roof, plain } of workerData) {
    let s = null; if (!plain && !touches(rings)) try { s = SkeletonBuilder.buildFromPolygon(rings.map(r => [...r, r[0]])) } catch {}
    parentPort.postMessage(s?.polygons.length ? raise(rings, s, roof, true, 1, flatten) : { pts: rings.flat().map(p => [...p, 0]), tri: flatten(rings[0], rings.slice(1)).flat(), flat: true })
  }
  parentPort.postMessage(null)
} else await main()
