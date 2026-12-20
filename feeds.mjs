// The live road and bus feeds, shared by the local server (server.mjs) and the Cloudflare version (worker.mjs).
const env = globalThis.process?.env ?? {}
const BUS = env.BUS_FEED || 'https://www.stops.lt/'
const ROADS = env.ROAD_FEED || 'https://eismoinfo.lt/traffic-intensity-service'
const WORKS = env.WORKS_FEED || 'https://restrictions.eismoinfo.lt/'
const FEEDS = { Vilnius: 'vilnius/gps_full.txt', Kaunas: 'kaunas/gps_full.txt', Klaipėda: 'klaipeda/gps_full.txt', Panevėžys: 'panevezys/gps.txt', Alytus: 'alytus/gps_full.txt', Druskininkai: 'druskininkai/gps_full.txt' }
const MAX_BUS_AGE = 5 * 60 // seconds
const MAX_SENSOR_AGE = 3 * 3600e3 // the feed keeps dead sensors with old readings

export const secondsOfDay = (now = new Date()) => {
  const [h, m, s] = now.toLocaleTimeString('en-GB', { timeZone: 'Europe/Vilnius' }).split(':').map(Number)
  return h * 3600 + m * 60 + s
}

export function parseBuses(text, city, nowSec) {
  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(r => r.split(','))
  if (!rows.length) return []
  // Panevėžys sends no header; its columns are type, route, lon, lat, speed, azimuth, ?, vehicle.
  const head = rows[0][0] === 'Transportas' ? rows.shift() : ['Transportas', 'Marsrutas', 'Ilguma', 'Platuma', 'Greitis', 'Azimutas', '', 'MasinosNumeris']
  const col = Object.fromEntries(head.map((h, i) => [h, i]))
  const out = []
  for (const r of rows) {
    const get = k => r[col[k]] ?? ''
    const lon = get('Ilguma') / 1e6, lat = get('Platuma') / 1e6, route = get('Marsrutas').trim()
    if (!route || !(lat > 53 && lat < 57 && lon > 20 && lon < 27)) continue // no route: parked in the depot
    const at = get('MatavimoLaikas')
    if (at !== '' && ((nowSec - at) % 86400 + 86400 + 60) % 86400 > MAX_BUS_AGE + 60) continue
    const kind = get('Transportas')
    out.push({ id: `${city}/${kind}/${get('MasinosNumeris')}`, city, route, trolley: kind === '1' || /^trol/i.test(kind), lat, lon, speed: +get('Greitis') || 0, heading: +get('Azimutas') || 0, to: get('KryptiesPavadinimas') })
  }
  return out
}

export function parseSensors(list, now = Date.now()) {
  return list.filter(s => s.date && now - Date.parse(s.date) < MAX_SENSOR_AGE && s.timeInterval > 0).map(s => ({
    name: s.name, road: s.roadNr, date: s.date,
    lanes: s.roadSegments.map(g => ({ perHour: g.numberOfVehicles * 60 / s.timeInterval, speed: g.averageSpeed, x: (g.startX + g.endX) / 2, y: (g.startY + g.endY) / 2, dx: (g.endX - g.startX) * (g.direction === 'BACKWARD' ? -1 : 1), dy: (g.endY - g.startY) * (g.direction === 'BACKWARD' ? -1 : 1) })),
  }))
}

// Roadworks and closed roads that apply right now. Other warnings, such as weak bridges, are left out.
export function parseWorks(list, now = Date.now()) {
  return list.flatMap(r => {
    const work = r.type === 'CONSTRUCTION', rules = r.restrictions || [], closed = rules.some(q => q.restrictionType === 'roadClosed')
    const start = Date.parse(r.startTime), end = Date.parse(r.endTime), p = (r.location?.polyline || '').trim().split(/\s+/).map(Number), n = p.length >> 1
    if (!(work || closed) || start > now || end < now || n < 2 || p.some(Number.isNaN)) return []
    const i = Math.min(n - 2, n >> 1) * 2, [lat, lon, lat2, lon2] = p.slice(i, i + 4)
    return { id: `work/${r._id}`, work, closed, lat, lon, dx: (lon2 - lon) * Math.cos(lat * Math.PI / 180), dy: lat2 - lat, start, end, street: r.location.street || '', text: r.description || r.shortDescription || '', limit: rules.find(q => q.restrictionType === 'speedLimit')?.value }
  })
}
const get = async (url, seconds) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000), cf: { cacheTtl: seconds, cacheEverything: true } }) // cf: Cloudflare shares one copy between visitors, Node ignores it
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`)
  return r
}
// Keeps finished answers only: Cloudflare does not let one request wait for another one's download.
const cached = (seconds, load) => { let at = 0, json; return async () => {
  if (!json || Date.now() - at >= seconds * 1000) { const fresh = JSON.stringify(await load(seconds)); json = fresh; at = Date.now() }
  return json
} }

export const feeds = {
  '/api/buses': cached(8, async seconds => {
    const now = secondsOfDay(), names = Object.keys(FEEDS)
    const got = await Promise.allSettled(names.map(async n => parseBuses(await (await get(BUS + FEEDS[n], seconds)).text(), n, now)))
    return { buses: got.flatMap(g => g.value || []), failed: names.filter((_, i) => got[i].status === 'rejected') }
  }),
  '/api/roads': cached(60, async seconds => {
    const all = await (await get(ROADS, seconds)).json()
    return { total: all.length, sensors: parseSensors(all) }
  }),
  '/api/works': cached(300, async seconds => ({ works: parseWorks(await (await get(WORKS, seconds)).json()) })),
}
