// Famous places drawn as their own models. Used by the map and by tools/build_detail.mjs, which leaves real buildings out around them.
import { toLKS } from './geo.js'

// kind (model in tools/sprites.js), name, place on the wide map (some are nudged apart so they stay readable),
// close up: exact place, metres per model unit, and the radius in metres without other buildings
export const LANDMARKS = [
  ['gediminas', 'Gediminas Tower', [54.6868, 25.2908], [54.68668, 25.29064], .75, 62],
  ['castle', 'Kaunas Castle', [54.8989, 23.8853], [54.89893, 23.88478], .70, 55],
  ['trakai', 'Trakai Castle', [54.6525, 24.9334], [54.65231, 24.93371], .72, 75],
  ['crosses', 'Hill of Crosses', [56.0153, 23.4167], [56.01536, 23.41675], .70, 55],
  ['lighthouse', 'Klaipėda Lighthouse', [55.7286, 21.0870], [55.72768, 21.09572], .40, 12],
  ['cathedral', 'Vilnius Cathedral', [54.6855, 25.2848], [54.68583, 25.28770], .62, 42],
  ['gate', 'Gate of Dawn', [54.6742, 25.2894], [54.67431, 25.28955], .30, 13],
  ['anne', "St Anne's Church", [54.6830, 25.2930], [54.68311, 25.29328], .45, 17],
  ['townhall', 'Kaunas Town Hall', [54.8961, 23.8893], [54.89687, 23.88592], .60, 25],
  ['pazaislis', 'Pažaislis Monastery', [54.8758, 24.0247], [54.87632, 24.02231], .65, 70],
  ['meridianas', 'Meridianas', [55.7098, 21.1316], [55.71033, 21.13490], .35, 15],
  ['birzai', 'Biržai Castle', [56.2035, 24.7563], [56.20496, 24.75376], .85, 110],
  ['raudone', 'Raudonė Castle', [55.0960, 23.1310], [55.09681, 23.13036], .65, 45],
  ['kernave', 'Kernavė Hillforts', [54.8862, 24.8543], [54.88267, 24.85186], .80, 100],
].map(([kind, name, wide, exact = wide, size = 0, clear = 0]) => {
  const [x, y] = toLKS(...wide), [tx, ty] = toLKS(...exact); return { kind, name, x, y, tx, ty, size, clear }
})
