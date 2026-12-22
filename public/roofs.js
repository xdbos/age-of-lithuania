// Roof shapes. Used by tools/build_detail.mjs, and by the browser for buildings simple enough to be sent as an outline only.

// Shapes without inward corners, which most houses are: every wall owns the points closer to it than to any other wall.
export function simple(ring) {
  const n = ring.length, walls = ring.map((a, i) => { const b = ring[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a, -(b[1] - a[1]) / L, (b[0] - a[0]) / L] })
  const away = ([a, nx, ny], p) => (p[0] - a[0]) * nx + (p[1] - a[1]) * ny
  if (walls.some(w => ring.some(p => away(w, p) < -.02))) return null
  const vertices = ring.map(p => [...p, 0]), polygons = []
  const id = (p, t) => { const i = vertices.findIndex(v => Math.hypot(v[0] - p[0], v[1] - p[1]) < .04); return i < 0 ? vertices.push([...p, t]) - 1 : i }
  walls.forEach((w, i) => {
    let f = ring
    walls.forEach((o, j) => {
      if (i === j) return
      const out = [], g = p => away(o, p) - away(w, p)
      f.forEach((p, k) => { const q = f[(k + 1) % f.length], a = g(p), b = g(q); if (a >= -1e-9) out.push(p); if (a > 1e-9 && b < -1e-9 || a < -1e-9 && b > 1e-9) out.push([p[0] + (q[0] - p[0]) * a / (a - b), p[1] + (q[1] - p[1]) * a / (a - b)]) })
      f = out
    })
    const face = f.map(p => id(p, away(w, p))).filter((v, k, all) => v !== all[(k + 1) % all.length]); if (face.length > 2) polygons.push(face)
  })
  return { vertices, polygons }
}

// Raises a roof over the rings from the skeleton s -> points [x, y, height above the wall] and triangles. fill cuts a face into triangles.
export function raise(rings, s, roof, gables = true, steep = 1, fill = f => f.slice(2).map((_, i) => [0, i + 1, i + 2])) {
  const pts = rings.flat().map(p => [p[0], p[1], 0]), at = new Map(pts.map((p, i) => [p[0].toFixed(2) + p[1].toFixed(2), i])), tri = []
  const ids = s.vertices.map(([x, y, t]) => { const k = x.toFixed(2) + y.toFixed(2); if (t < .01 && at.has(k)) return at.get(k); pts.push([x, y, t]); return pts.length - 1 })
  const faces = s.polygons.map(f => f.map(i => ids[i])), n = rings.flat().length
  if (gables) { // short ends become upright gables: slide the top of the end triangle out over the wall
    const ends = faces.filter(f => f.length === 3 && f.filter(i => i < n).length === 2), tops = new Map()
    for (const f of ends) { const t = f.find(i => i >= n); tops.set(t, (tops.get(t) || 0) + 1) }
    for (const f of ends) { const t = f.find(i => i >= n), [a, b] = f.filter(i => i < n).map(i => pts[i]); if (tops.get(t) === 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 17) { pts[t][0] = (a[0] + b[0]) / 2; pts[t][1] = (a[1] + b[1]) / 2 } }
  }
  const top = Math.max(...pts.map(p => p[2])), k = Math.min(steep, roof / top)
  // Triangulate on the plan; an upright gable has no area there, so its triangle is taken as it is.
  s.polygons.forEach((f, j) => { if (f.length === 3) tri.push(...faces[j]); else for (const q of fill(f.map(i => s.vertices[i]))) tri.push(...q.map(i => faces[j][i])) })
  for (const p of pts) p[2] *= k
  return { pts, tri }
}
