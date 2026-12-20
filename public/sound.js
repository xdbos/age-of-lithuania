// Jingle once, then looping music, plus hoofbeats for groups of riders when zoomed in close.
import { set, onSetting } from './settings.js'

const ctx = new AudioContext(), gain = to => { const g = ctx.createGain(); g.connect(to); return g }
const all = gain(ctx.destination), music = gain(all), horses = gain(all), fanfare = gain(all)
const curve = v => (v / 100) ** 2 // sliders feel even to the ear
let opening = null, herd = null, nextRide = 0
onSetting(() => {
  const t = ctx.currentTime
  all.gain.setTargetAtTime(set.on ? curve(set.all) : 0, t, .05)
  music.gain.setTargetAtTime(curve(set.music), t, .05); horses.gain.setTargetAtTime(curve(set.horses), t, .05); fanfare.gain.setTargetAtTime(curve(set.jinglevol), t, .05)
  if (!set.jingle) opening?.stop()
})

// Your own files in public/sound win over the built-in sounds.
const files = fetch('/api/sounds').then(r => r.json()).catch(() => ({}))
const compose = name => new Promise((done, fail) => { // in a worker, so the map keeps moving
  const w = new Worker('synth-worker.js', { type: 'module' })
  w.onmessage = e => { done(e.data); w.terminate() }; w.onerror = fail; w.postMessage([name, ctx.sampleRate])
})
async function load(name) {
  const url = (await files)[name]
  if (url) try { return await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()) } catch (e) { console.warn(`Could not play ${url}, using the built-in sound`, e) }
  const pcm = await compose(name), b = ctx.createBuffer(2, pcm[0].length, ctx.sampleRate)
  pcm.forEach((c, i) => b.copyToChannel(c, i)); return b
}
function play(buffer, to, { loop = false, when = 0, offset = 0, rate = 1 } = {}) {
  const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = loop; s.playbackRate.value = rate; s.connect(to); s.start(when, offset); return s
}

async function start() {
  const first = set.jingle ? await load('jingle') : null
  const song = load('theme')
  herd = load('hooves')
  if (first && set.jingle) { opening = play(first, fanfare); await new Promise(r => { opening.onended = r }) }
  play(await song, music, { loop: true })
}
let preview = null
document.getElementById('s-jinglevol').addEventListener('change', async () => { // let go of the slider to hear it
  const b = await (preview ??= load('jingle'))
  try { opening?.stop() } catch {} // not started yet
  opening = play(b, fanfare)
})
// Browsers keep a page silent until it is clicked, unless you visit it often.
const wake = () => ctx.resume()
const events = ['pointerdown', 'keydown']
events.forEach(e => addEventListener(e, wake))
let started = false
const begin = () => { if (ctx.state !== 'running' || started) return; started = true; events.forEach(e => removeEventListener(e, wake)); start() }
ctx.addEventListener('statechange', begin); begin()
document.addEventListener('visibilitychange', () => { if (started) document.hidden ? ctx.suspend() : ctx.resume() })

export const busiest = (pts, reach = 220) => { // the densest group: [riders, x]
  let best = [0, 0]
  for (const a of pts) {
    let n = 0, x = 0; for (const b of pts) if (Math.hypot(a.sx - b.sx, a.sy - b.sy) < reach) { n++; x += b.sx }
    if (n > best[0]) best = [n, x / n]
  }
  return best
}
const CLOSE = .32, GROUP = 3
export async function ridersInView(pts, zoom, width) { // called a few times a second
  if (!herd || zoom < CLOSE || ctx.state !== 'running' || ctx.currentTime < nextRide || !set.on) return
  const [n, x] = busiest(pts); if (n < GROUP) return
  const len = 6, at = nextRide = ctx.currentTime + len + 3 + Math.random() * 6 // one ride at a time, then a rest
  const b = await herd, now = ctx.currentTime, g = gain(horses), pan = ctx.createStereoPanner()
  if (now > at) return
  pan.pan.value = Math.max(-.7, Math.min(.7, x / width * 2 - 1)); pan.connect(g)
  const loud = Math.min(1, .35 + n * .07) * Math.min(1, .5 + (zoom - CLOSE))
  g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(loud, now + 1.2); g.gain.setValueAtTime(loud, now + len - 2); g.gain.linearRampToValueAtTime(0, now + len)
  const s = play(b, pan, { offset: Math.random() * Math.max(0, b.duration - len - 1), rate: .94 + Math.random() * .12, loop: b.duration < len + .6 })
  s.stop(now + len); s.onended = () => g.disconnect()
}
