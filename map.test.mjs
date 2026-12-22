import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as synth from './public/synth.js'
import { parseBuses, parseSensors, parseWorks, secondsOfDay } from './feeds.mjs'
import { decode } from './public/buildings.js'
import { LANDMARKS } from './public/landmarks.js'
import { parseWeather, SKY } from './public/weather.js'
import { pickSounds } from './server.mjs'
import { boundForLithuania, parseShips, shipKind } from './public/ships.js'
import { toLKS, fromLKS, styleAt, sixteenth, darkness } from './public/geo.js'

test('buses: keeps running ones, drops depot and stale ones', () => {
  const csv = `\uFEFFTransportas,Marsrutas,ReisoID,MasinosNumeris,Ilguma,Platuma,Greitis,Azimutas,ReisoPradziaMinutemis,NuokrypisSekundemis,MatavimoLaikas,MasinosTipas,KryptiesTipas,KryptiesPavadinimas,
Troleibusai,16,1,1701,25280000,54690000,31,90,,,40,Z,A>B,Stotis,
Autobusai,,1,12,25280000,54690000,31,90,,,40,Z,A>B,Parkas,
Autobusai,3G,1,13,25280000,54690000,31,90,,,39000,Z,A>B,Centras,
Autobusai,4G,1,14,0,0,31,90,,,40,Z,A>B,Centras,`
  const got = parseBuses(csv, 'Vilnius', 50)
  assert.equal(got.length, 1)
  assert.deepEqual([got[0].route, got[0].trolley, got[0].lat, got[0].to], ['16', true, 54.69, 'Stotis'])
  assert.equal(parseBuses(csv.replace(',,,40,', ',,,86390,'), 'Vilnius', 20)[0].route, '16', 'readings from just before midnight count')
})

test('buses: Panevėžys has no header, empty feeds are fine', () => {
  const [b] = parseBuses('2,7,24378302,55715076,20,326,,2186,\n2,,24378094,55715057,0,284,,2187,', 'Panevėžys', 0)
  assert.deepEqual([b.route, b.trolley, b.heading, b.lon], ['7', false, 326, 24.378302])
  assert.deepEqual(parseBuses('', 'Kaunas', 0), [])
})

test('sensors: per-hour flow, direction, and dead sensors dropped', () => {
  const seg = { numberOfVehicles: 10, averageSpeed: 80, startX: 0, startY: 0, endX: 10, endY: 0 }
  const s = { name: 'a', roadNr: 'A1', timeInterval: 15, date: '2026-12-20T12:00:00+02:00', roadSegments: [{ ...seg, direction: 'FORWARD' }, { ...seg, direction: 'BACKWARD' }] }
  const got = parseSensors([s, { ...s, date: '2026-12-15T12:00:00+02:00' }, { ...s, date: null }], Date.parse('2026-12-20T12:20:00+02:00'))
  assert.equal(got.length, 1)
  assert.deepEqual(got[0].lanes.map(l => [l.perHour, l.dx]), [[40, 10], [40, -10]])
})

test('seconds of day uses Lithuanian time', () => assert.equal(secondsOfDay(new Date('2026-12-20T22:00:05Z')), 5))

test('LKS94 projection matches the sensor feed and pyproj', () => {
  const [x, y] = toLKS(54.6868, 25.2908)
  assert.ok(Math.abs(x - 583226.833) < .01 && Math.abs(y - 6061917.270) < .01, `${x} ${y}`)
})

test('sprite direction: 0 east, 4 north, 8 west, 12 south', () => assert.deepEqual([[1, 0], [0, 1], [-1, 0], [0, -1]].map(d => sixteenth(...d)), [0, 4, 8, 12]))

test('own sound files are found by name, anything else is ignored', () =>
  assert.deepEqual(pickSounds(['README.txt', 'Theme.MP3', 'jingle.ogg', 'theme.exe', 'old-theme.mp3']), { theme: 'sound/Theme.MP3', jingle: 'sound/jingle.ogg' }))

test('built-in sounds: audible, never clipping, and the theme loops without a click', () => {
  for (const name of ['jingle', 'theme', 'hooves']) for (const ch of synth[name](22050)) {
    let peak = 0, sum = 0; for (const v of ch) { peak = Math.max(peak, Math.abs(v)); sum += v * v }
    assert.ok(peak > .3 && peak <= .81 && Math.sqrt(sum / ch.length) > .015, `${name} ${peak} ${Math.sqrt(sum / ch.length)}`)
    if (name === 'theme') assert.ok(Math.abs(ch[0] - ch.at(-1)) < .2, 'seam')
  }
})

test('darkness follows the sun over Lithuania', () => {
  const at = t => darkness(new Date(t))
  assert.equal(at('2026-12-20T02:30+02:00'), 1); assert.equal(at('2026-12-20T12:15+02:00'), 0)
  assert.equal(at('2026-06-21T21:00+03:00'), 0, 'midsummer evening is still light')
  assert.equal(at('2026-12-20T18:00+02:00'), 1, 'midwinter evening is dark')
  const sunset = at('2026-12-20T15:56+02:00'); assert.ok(sunset > .2 && sunset < .4, `sunset ${sunset}`)
})

test('ships: moving ships point along their course, resting ones along their bow, gaps are tolerated', () => {
  const ship = (mmsi, p) => ({ geometry: { coordinates: [20.9, 55.7] }, properties: { kind: 'vessel', mmsi, seen: '2026-12-20T00:58:29Z', ...p } })
  const [a, b, c, ...rest] = parseShips({ features: [
    ship(1, { name: 'HELGE', type: 79, sog: 11, cog: 265, heading: 250, destination: 'SE KAN > LT KLJ' }),
    ship(2, { sog: 0, cog: 265, heading: 0, type: 80 }), ship(3, {}), { ...ship(4, {}), geometry: null }, ship(5, { kind: 'aton' }),
  ] })
  assert.deepEqual([a.id, a.name, a.kind, a.bound, a.heading, a.lat, a.lon], ['ship/1', 'HELGE', 0, true, 265, 55.7, 20.9])
  assert.deepEqual([b.heading, b.kind, b.bound], [0, 1, false])
  assert.deepEqual([c.name, c.speed, c.heading, c.to], ['Unnamed ship', 0, 0, ''])
  assert.equal(rest.length, 0, 'buoys and ships without a position are left out')
})

test('ships: kinds and destinations', () => {
  assert.deepEqual([30, 35, 52, 60, 79, 80, 0, undefined].map(t => shipKind(t)[0]), [3, 5, 4, 2, 0, 1, 0, 0])
  for (const to of ['LTKLJ', 'LT KLJ', 'KLAIPEDA', 'DE KEL>LT KLJ', 'Butinge']) assert.ok(boundForLithuania(to), to)
  for (const to of ['LT KLJ > FI SKV', 'SEKAN', 'ALTONA', '', undefined]) assert.ok(!boundForLithuania(to), String(to))
})

test('geo: LKS94 converts back to latitude and longitude', () => {
  for (const [lat, lon] of [[54.687, 25.28], [55.708, 21.137], [56.4, 20.6], [53.9, 26.8]]) { const [a, b] = fromLKS(...toLKS(lat, lon)); assert.ok(Math.abs(a - lat) < 1e-5 && Math.abs(b - lon) < 1e-5, `${a} ${b}`) }
})

test('roadworks: keeps current works and closures only', () => {
  const now = Date.parse('2026-12-20T12:00:00Z'), r = o => ({ _id: 'a', type: 'CONSTRUCTION', startTime: '2026-12-01T00:00:00+02:00', endTime: '2026-12-31T23:00:00+02:00', location: { polyline: '55.0 24.0 55.0 24.1 55.0 24.2', street: 'A1' }, restrictions: [{ restrictionType: 'speedLimit', value: 50 }], ...o })
  const [a, ...none] = parseWorks([r(), r({ startTime: '2027-01-01T00:00:00+02:00' }), r({ endTime: '2026-12-19T23:00:00+02:00' }), r({ location: { polyline: null } }), r({ location: null }), r({ type: 'HAZARD' })], now)
  assert.deepEqual([a.work, a.closed, a.lat, a.lon, a.dy, a.limit, none.length], [true, false, 55, 24.1, 0, 50, 0]); assert.ok(a.dx > 0)
  const [b] = parseWorks([r({ type: 'HAZARD', endTime: null, restrictions: [{ restrictionType: 'roadClosed' }] })], now)
  assert.deepEqual([b.work, b.closed], [false, true], 'a closure without an end date still counts')
})

test('weather: rain, snow and wind direction', () => {
  const calm = { cloud_cover: 0, rain: 0, showers: 0, snowfall: 0, snow_depth: 0, wind_speed_10m: 0, wind_direction_10m: 0 }, list = Array.from({ length: SKY.w * SKY.h }, () => ({ current: { ...calm } }))
  assert.equal(parseWeather(list).wet, false)
  Object.assign(list[1].current, { cloud_cover: 100, showers: .1, snow_depth: .5 }); list.forEach(p => Object.assign(p.current, { wind_speed_10m: 20, wind_direction_10m: 270 }))
  const { pixels, wind, wet } = parseWeather(list)
  assert.deepEqual([pixels[4], pixels[5] > 70, pixels[6], pixels[7], wet], [255, true, 0, 255, true])
  assert.ok(wind[0] > 19.9 && Math.abs(wind[1]) < .01, 'a west wind blows towards the east')
  assert.throws(() => parseWeather({ error: true }))
})

test('geo: towns get their region\'s village style', () => {
  const town = { Palanga: [55.918, 21.068], Telšiai: [55.981, 22.247], Šiauliai: [55.934, 23.315], Biržai: [56.201, 24.757], Varėna: [54.221, 24.571], Druskininkai: [54.016, 23.969], Kaunas: [54.898, 23.904], Vilnius: [54.687, 25.28] }
  assert.deepEqual(Object.fromEntries(Object.entries(town).map(([n, p]) => [n, styleAt(...p)])),
    { Palanga: 'coast', Telšiai: 'samogitia', Šiauliai: 'north', Biržai: 'north', Varėna: 'dzukija', Druskininkai: 'dzukija', Kaunas: null, Vilnius: null })
})

test('buildings: a tile entry becomes walls and a pitched roof', () => {
  // 10 x 6 m house, 3 m walls, ridge 3 m above them; points are steps in decimetres, height is absolute
  const house = [1, 30, [4], [0, 0, 0, 100, 0, 0, 0, 60, 0, -100, 0, 0, 0, -30, 30, 100, 0, 30], [0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 1, 2, 5, 3, 0, 4]]
  const { out, rings } = decode(house, .5), v = Array.from({ length: out.length / 10 }, (_, i) => out.slice(i * 10, i * 10 + 10))
  assert.deepEqual([...rings[0]].filter((_, i) => i % 3 < 2), [0, 0, 10, 0, 10, 6, 0, 6])
  assert.equal(Math.max(...v.map(p => p[2])), 6, 'ridge height = walls + roof')
  assert.ok(v.every(p => p.every(Number.isFinite)))
  const south = v.filter(p => p[4] === -1); assert.equal(south.length, 6, 'south wall is drawn'); assert.equal(v.filter(p => p[4] === 1).length, 0, 'the hidden north wall is not')
  assert.equal(v.filter(p => p[5] > .5).length, 12, 'two roof slopes'); assert.equal(v.filter(p => p[5] === 0 && p[8] === 0).length, 6, 'two upright gables')
})

test('buildings: an outline alone gets the same kind of roof in the browser', () => {
  const { out } = decode([5, 30, 55, [0, 0, 100, 0, 0, 60, -100, 0]], 0), v = Array.from({ length: out.length / 10 }, (_, i) => out.slice(i * 10, i * 10 + 10)) // 10 x 6 m
  assert.ok(v.every(p => p.every(Number.isFinite)))
  assert.ok(Math.abs(Math.max(...v.map(p => p[2])) - 6) < 1e-6, '45 degree roof: 3 m walls + half of the 6 m width')
  assert.equal(v.filter(p => p[5] === 0 && p[8] === 0).length, 6, 'the two short ends are upright gables')
  const tower = decode([4, 220, -110, [0, 0, 72, 0, 0, 72, -72, 0]], 0).out; let top = 0; for (let i = 2; i < tower.length; i += 10) top = Math.max(top, tower[i])
  assert.ok(Math.abs(top - 33) < .1, 'a church tower gets a steep spire')
})

test('landmarks: every one has a place on both maps', () => {
  for (const m of LANDMARKS) { assert.ok([m.x, m.y, m.tx, m.ty].every(Number.isFinite), m.name); assert.ok(Math.hypot(m.x - m.tx, m.y - m.ty) < 1500, m.name) }
})

test('close-up map: the list matches the files, and every landmark has ground and buildings around it', { skip: !fs.existsSync('public/data/detail/index.json') && 'map pieces not built' }, () => {
  const names = JSON.parse(fs.readFileSync('public/data/detail/index.json', 'utf8')), files = fs.readdirSync('public/data/detail').filter(f => f.endsWith('.bin')).map(f => f.slice(0, -4))
  assert.deepEqual([...names].sort(), files.sort())
  for (const m of LANDMARKS) {
    const [i, j] = [m.tx, m.ty].map(v => Math.floor(v / 1000))
    assert.ok([1, 5, 10].some(s => names.includes(`${Math.floor(i / s) * s}_${Math.floor(j / s) * s}_${s}`)), m.name)
    assert.ok(fs.existsSync(`public/data/ground/${Math.floor(i / 10)}_${Math.floor(j / 10)}.webp`), m.name)
  }
})
