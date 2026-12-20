// Live weather from Open-Meteo. The page reads it directly: no account or key, free for non-commercial use.
import { fromLKS } from './geo.js'

export const SKY = { box: [300000, 5970000, 682000, 6260000], w: 8, h: 6 } // one reading every 48 km
const points = Array.from({ length: SKY.w * SKY.h }, (_, i) => { // west to east, then north to south, like the pixels of an image
  const [w, s, e, n] = SKY.box
  return fromLKS(w + (i % SKY.w + .5) * (e - w) / SKY.w, n - (Math.floor(i / SKY.w) + .5) * (n - s) / SKY.h)
})
export const WEATHER_URL = `https://api.open-meteo.com/v1/forecast?latitude=${points.map(p => p[0].toFixed(2))}&longitude=${points.map(p => p[1].toFixed(2))}&current=cloud_cover,rain,showers,snowfall,snow_depth,wind_speed_10m,wind_direction_10m`

// One pixel per reading: cloud, rain, falling snow, snow on the ground. wind = km/h towards east and north.
export const CALM = { pixels: new Uint8Array(SKY.w * SKY.h * 4).map((_, i) => i % 4 ? 0 : 160), wind: [14, 4], wet: false } // a few decorative clouds
export function parseWeather(list) {
  if (list.length !== SKY.w * SKY.h) throw new Error('weather: unexpected number of places')
  const fall = v => v > 0 ? .3 + .7 * Math.min(1, v) : 0, wind = [0, 0] // readings cover 15 minutes: 1 mm or 1 cm is heavy
  const pixels = Uint8Array.from(list.flatMap(({ current: c }) => {
    const a = c.wind_direction_10m * Math.PI / 180 // where the wind comes from
    wind[0] -= Math.sin(a) * c.wind_speed_10m / list.length; wind[1] -= Math.cos(a) * c.wind_speed_10m / list.length
    return [c.cloud_cover / 100, fall(c.rain + c.showers), fall(c.snowfall), Math.min(1, c.snow_depth / .15)].map(v => v * 255)
  }))
  return { pixels, wind, wet: pixels.some((v, i) => v && (i % 4 === 1 || i % 4 === 2)) }
}
