// WGS84 latitude/longitude to LKS94 metres (EPSG:3346), the grid the road sensors use.
export function toLKS(lat, lon) {
  const r = Math.PI / 180, a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), ep = e2 / (1 - e2), p = lat * r
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p) ** 2, C = ep * c * c, A = (lon - 24) * r * c, n = a / Math.sqrt(1 - e2 * s * s)
  const m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - 35 * e2 ** 3 / 3072 * Math.sin(6 * p))
  return [
    500000 + .9998 * n * (A + (1 - t + C) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * C - 58 * ep) * A ** 5 / 120),
    .9998 * (m + n * Math.tan(p) * (A * A / 2 + (5 - t + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * C - 330 * ep) * A ** 6 / 720)),
  ]
}

export function fromLKS(x, y) { // the reverse, by correcting a guess until it fits
  let lat = y / 111200, lon = 24 + (x - 500000) / 64000
  for (let i = 0; i < 6; i++) { const [a, b] = toLKS(lat, lon); lat += (y - b) / 111300; lon += (x - a) / 64000 }
  return [lat, lon]
}

// Which village style a region has (see STYLES in main.js); null means the usual brick towns.
export function styleAt(lat, lon) {
  if (lon < 21.55) return 'coast'
  if (lon < 23.3 && lat > 55.25) return 'samogitia'
  if (lat > 55.6) return 'north'
  if (lat < 54.45 && lon > 23.4) return 'dzukija'
  return null
}

// Which of the 16 sprite directions faces along (dx east, dy north).
export const sixteenth = (dx, dy) => (Math.round(Math.atan2(dy, dx) / (Math.PI / 8)) + 16) % 16

// How dark it is over the middle of Lithuania: 0 by day, 1 at night, in between while the sun is near the horizon.
export function darkness(date) {
  const r = Math.PI / 180, d = date / 86400000 - 10957.5 // days since noon UTC, 1 January 2000
  const g = (357.529 + .98560028 * d) * r, l = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, tilt = 23.437 * r
  const dec = Math.asin(Math.sin(tilt) * Math.sin(l)), ra = Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l))
  const hour = (280.46062 + 360.98564737 * d + 23.9) * r - ra, lat = 55.2 * r
  const height = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hour)) / r
  return Math.min(1, Math.max(0, (2 - height) / 10)) // from 2 degrees above the horizon to 8 below
}

export function hash(a, b, c = 0) { // repeatable pseudo-random number in 0..1
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647 - 4242)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = Math.imul(h ^ (h >>> 15), 1597334677)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
