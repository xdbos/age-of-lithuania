// Real buildings seen up close: 1 km tiles in files made by tools/build_detail.mjs, drawn as solid shapes with medieval walls and roofs.
import { solidVS, solidFS } from './shaders.js'
import { simple, raise } from './roofs.js'

const TILE = 1000, KEEP = 60, FILES = 12, SUN = [.476, -.300, .826] // the light on the sprites: x east, y north, up
export const NEAR_Z = .85, FULL_Z = 1.25 // buildings rise out of the ground between these zoom levels

function fromOutline([kind, wall, roof, d]) { // a simple building: work out its roof here; a negative roof height is a church tower
  const r = []; let x = 0, y = 0; for (let i = 0; i < d.length; i += 2) r.push([(x += d[i]) / 10, (y += d[i + 1]) / 10])
  const { pts, tri } = raise([r], simple(r), Math.abs(roof) / 10, roof > 0, roof > 0 ? 1 : 3.2)
  return [kind, wall, [r.length], Float32Array.from(pts.flat()), tri]
}
function fromSteps([kind, wall, sizes, d, tri]) {
  const p = new Float32Array(d.length); let x = 0, y = 0
  for (let i = 0; i < d.length; i += 3) { p[i] = (x += d[i]) / 10; p[i + 1] = (y += d[i + 1]) / 10; p[i + 2] = d[i + 2] / 10 }
  return [kind, wall, sizes, p, tri]
}
export function decode(record, seed) { // -> triangles as x, y, height, normal, wall position, wall length, style
  const [kind, wall, sizes, p, tri] = record.length === 4 ? fromOutline(record) : fromSteps(record), out = [], H = wall / 10
  const vert = (x, y, h, nx, ny, nz, u, v, len) => out.push(x, y, h, nx, ny, nz, u, v, len, kind + seed)
  const rings = []; let from = 0
  for (const m of sizes) {
    rings.push(p.subarray(from * 3, (from + m) * 3))
    for (let i = 0; i < m; i++) {
      const a = (from + i) * 3, b = (from + (i + 1) % m) * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], L = Math.hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L
      if (ny > .05 && nx * SUN[0] + ny * SUN[1] < 0) continue // faces away from both the viewer and the sun
      const q = (k, u, h) => vert(p[k], p[k + 1], h, nx, ny, 0, u, h, L)
      q(a, 0, 0); q(b, L, 0); q(b, L, H); q(a, 0, 0); q(b, L, H); q(a, 0, H)
    }
    from += m
  }
  for (let i = 0; i < tri.length; i += 3) {
    const [a, b, c] = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz); if (L < 1e-4) continue
    const s = nz < -1e-4 * L ? -1 / L : 1 / L; nx *= s; ny *= s; nz *= s
    const g = Math.hypot(nx, ny), tx = g > .01 ? -ny / g : 1, ty = g > .01 ? nx / g : 0, gable = nz < .12
    for (const k of [a, b, c]) vert(p[k], p[k + 1], H + p[k + 2], nx, ny, gable ? 0 : nz, gable ? Math.hypot(p[k] - p[a], p[k + 1] - p[a + 1]) : p[k] * tx + p[k + 1] * ty, gable ? H + p[k + 2] : p[k + 2] / Math.max(g, .2), gable ? 0 : 1)
  }
  return { out, rings }
}

export function createBuildings(gl, program, dir, onLoad) {
  const { p, u, a } = program(solidVS, solidFS), tiles = new Map(), files = new Map(); let known = null, busy = 0, seen = 0
  const started = () => known ??= (fetch(`${dir}/index.json`).then(r => r.ok ? r.json() : Promise.reject(new Error(`${dir}: ${r.status}`))).then(l => { known = new Set(l) }, e => { console.error(e); setTimeout(() => { known = null }, 5000) /* then ask again */ }), new Set())
  const fileOf = (i, j) => [1, 5, 10].map(s => `${Math.floor(i / s) * s}_${Math.floor(j / s) * s}_${s}`).find(n => started().has(n))
  function open(name) { // the parsed file, kept for the neighbouring tiles
    let f = files.get(name); files.delete(name)
    if (!f) { f = fetch(`${dir}/${name}.bin`).then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json() }); f.catch(() => files.delete(name)) }
    files.set(name, f); if (files.size > FILES) files.delete(files.keys().next().value)
    return f
  }
  async function load(key, file) {
    const t = { key, ready: false, at: 0 }; tiles.set(key, t); busy++
    try {
      const d = (await open(file))[key] || { b: [], p: [], t: [] }, [ox, oy] = key.split('_').map(v => v * TILE), all = []
      // A coarse picture of the footprints tells the trees where not to grow: 2 m squares.
      const c = new OffscreenCanvas(TILE / 2, TILE / 2).getContext('2d', { willReadFrequently: true }); c.lineWidth = 3
      let i = 0; for (const b of d.b) {
        const { out, rings } = decode(b, (i++ * .61803) % 1 * .98); all.push(out); c.beginPath()
        for (const g of rings) { for (let k = 0; k < g.length; k += 3) c[k ? 'lineTo' : 'moveTo'](g[k] / 2, g[k + 1] / 2); c.closePath() }
        c.fill('evenodd'); c.stroke()
      }
      for (const [cls, s] of d.p) if (cls) { let x = 0, y = 0; c.lineWidth = cls + 1; c.beginPath(); for (let k = 0; k < s.length; k += 2) c[k ? 'lineTo' : 'moveTo']((x += s[k]) / 20, (y += s[k + 1]) / 20); c.stroke() }
      const px = c.getImageData(0, 0, TILE / 2, TILE / 2).data; t.full = new Uint8Array(px.length / 4).map((_, k) => px[k * 4 + 3] > 90 ? 1 : 0)
      const n = all.reduce((s, o) => s + o.length, 0), v = new Float32Array(n); let o = 0; for (const q of all) { v.set(q, o); o += q.length }
      t.vao = gl.createVertexArray(); t.buf = gl.createBuffer(); t.count = n / 10; gl.bindVertexArray(t.vao); gl.bindBuffer(gl.ARRAY_BUFFER, t.buf); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW)
      for (const [name, size, off] of [['aPos', 3, 0], ['aNorm', 3, 12], ['aWall', 4, 24]]) { const l = a(name); if (l < 0) continue; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 40, off) }
      gl.bindVertexArray(null)
      t.paths = d.p.map(([cls, s]) => { const pts = new Float64Array(s.length); let x = 0, y = 0; for (let k = 0; k < s.length; k += 2) { pts[k] = ox + (x += s[k]) / 10; pts[k + 1] = oy + (y += s[k + 1]) / 10 } return { cls, n: s.length / 2, pts } })
      t.trees = d.t.map((v, k) => (k % 2 ? oy : ox) + v / 10); t.x = ox; t.y = oy; t.ready = true; onLoad(t)
    } catch (e) { console.error(e); setTimeout(() => tiles.delete(key), 5000) /* then try again */ } finally { busy-- }
  }
  return {
    // Asks for the tiles in view, nearest first, and drops the ones not seen for longest.
    update(cam, x0, y0, x1, y1, now) {
      if (cam.z < NEAR_Z * .8) return
      const want = []; seen = now
      for (let i = Math.floor((x0 - 200) / TILE); i <= Math.floor((x1 + 200) / TILE); i++) for (let j = Math.floor((y0 - 200) / TILE); j <= Math.floor((y1 + 200) / TILE); j++) {
        const key = `${i}_${j}`, t = tiles.get(key); if (t) t.at = now; else { const file = fileOf(i, j); if (file) want.push([Math.hypot((i + .5) * TILE - cam.x, (j + .5) * TILE - cam.y), key, file]) }
      }
      want.sort((a, b) => a[0] - b[0]); for (const [, key, file] of want) { if (busy >= 4) break; load(key, file) }
      if (tiles.size > KEEP) for (const t of [...tiles.values()].filter(t => t.ready && t.at < now - 5000).sort((a, b) => a.at - b.at).slice(0, tiles.size - KEEP)) { gl.deleteVertexArray(t.vao); gl.deleteBuffer(t.buf); t.drop?.(); tiles.delete(t.key) }
    },
    get inView() { return [...tiles.values()].filter(t => t.ready && t.at === seen) },
    covers: (x, y) => !!tiles.get(`${Math.floor(x / TILE)}_${Math.floor(y / TILE)}`)?.ready,
    blocked(x, y) { const i = Math.floor(x / TILE), j = Math.floor(y / TILE), t = tiles.get(`${i}_${j}`); return !!t?.ready && t.full[Math.floor((y - j * TILE) / 2) * (TILE / 2) + Math.floor((x - i * TILE) / 2)] === 1 },
    draw(cam, dpr, w, h) {
      const grow = Math.min(1, Math.max(0, (cam.z - NEAR_Z) / (FULL_Z - NEAR_Z))), list = this.inView; if (!grow || !list.length) return
      gl.useProgram(p); gl.uniform2f(u.uRes, w, h); gl.uniform1f(u.uZ, cam.z * dpr); gl.uniform1f(u.uGrow, grow); gl.uniform3fv(u.uSun, SUN)
      const pass = shadow => { gl.uniform1f(u.uShadow, shadow); for (const t of list) { gl.uniform2f(u.uOrg, t.x - cam.x, t.y - cam.y); gl.bindVertexArray(t.vao); gl.drawArrays(gl.TRIANGLES, 0, t.count) } }
      gl.depthFunc(gl.LESS); pass(1); gl.depthFunc(gl.LEQUAL); pass(0) // shadows share one depth, so overlapping ones do not get darker
    },
  }
}
