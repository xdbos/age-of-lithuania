// Live ship positions from Open Waters AIS. The page reads them directly: no account or key, free for personal use.
const BOX = '55.15,19.6,56.4,21.6' // Lithuanian coast and the sea around it: south, west, north, east
export const SHIPS_URL = `https://ais.openwaters.io/v1/vessels?bbox=${BOX}&max_age=30m` // 30 min, as ships at anchor report rarely

// AIS ship type numbers to the six AoE2-style ships: 0 cog, 1 galleon, 2 transport, 3 fishing, 4 galley, 5 war galley.
export function shipKind(type) {
  if (type === 30) return [3, 'fishing boat']
  if (type === 35) return [5, 'navy ship']
  if (type === 36 || type === 37) return [3, 'sailing or pleasure boat']
  if ([31, 32, 52].includes(type)) return [4, 'tug']
  if (type === 50) return [4, 'pilot boat']
  if (type >= 60 && type < 70) return [2, 'passenger ship or ferry']
  if (type >= 70 && type < 80) return [0, 'cargo ship']
  if (type >= 80 && type < 90) return [1, 'tanker']
  return type ? [4, 'service or other vessel'] : [0, 'ship, type not received yet']
}

// Crews type destinations by hand: "LTKLJ", "KLAIPEDA", or "SE KAN > LT KLJ", where the last part is where it is going.
export const boundForLithuania = to => /^LT ?[A-Z]{3}\b|\bKLJ\b|KLAIP|BUTING/i.test((to || '').split('>').at(-1).trim())

export const parseShips = geo => geo.features.filter(f => f.properties.kind === 'vessel' && f.geometry?.coordinates).map(({ geometry: { coordinates: [lon, lat] }, properties: p }) => {
  const [kind, is] = shipKind(p.type), speed = p.sog ?? 0
  const heading = (speed > .7 ? p.cog ?? p.heading : p.heading ?? p.cog) ?? 0 // a ship at rest has no real course
  return { id: `ship/${p.mmsi}`, name: p.name || 'Unnamed ship', kind, is, to: p.destination || '', bound: boundForLithuania(p.destination), lat, lon, speed, heading, at: Date.parse(p.seen) }
})
