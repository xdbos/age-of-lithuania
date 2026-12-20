// Original sounds, computed as plain samples: an opening jingle, a looping theme and a few horses galloping past.
// Every function returns [left, right].
const SCALE = [0, 2, 3, 5, 7, 9, 10] // D dorian
const note = d => 146.83 * 2 ** ((SCALE[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7)) / 12) // 0 = D3, 7 = D4
const track = (rate, sec) => [new Float32Array(rate * sec | 0), new Float32Array(rate * sec | 0)]
// Writes past the end wrap to the start, so loops have no seam.
const add = (out, i, v, pan) => { i %= out[0].length; out[0][i] += v * (1 - pan) * .7; out[1][i] += v * (1 + pan) * .7 }

function pluck(out, rate, at, freq, vel, pan = 0, ring = 2.6) { // Karplus-Strong string, like a kanklės
  const n = Math.round(rate / freq), s = new Float32Array(n), start = Math.round(at * rate), len = ring * rate | 0
  for (let i = 0, p = 0; i < n; i++) s[i] = p = p * .45 + (Math.random() * 2 - 1) * .55
  for (let i = 0; i < len; i++) {
    const k = i % n, v = s[k]
    s[k] = (v + s[(k + 1) % n]) * .4985
    add(out, start + i, v * vel * Math.min(1, (len - i) / (rate * .3)), pan)
  }
}
function horn(out, rate, at, freq, dur, vel, pan = 0) {
  const start = Math.round(at * rate), len = (dur + .25) * rate | 0
  for (let i = 0; i < len; i++) {
    const t = i / rate, env = Math.min(1, t / .07) * Math.min(1, (len - i) / (rate * .25)), w = 2 * Math.PI * freq * t + .03 * freq / 100 * Math.sin(t * 31)
    let v = 0; for (let h = 1; h < 8; h++) v += Math.sin(w * h) / h ** (1.9 - .5 * env)
    add(out, start + i, v * env * vel, pan)
  }
}
function drum(out, rate, at, vel, pan = 0) {
  const start = Math.round(at * rate); let lp = 0
  for (let i = 0; i < rate * .45; i++) {
    const t = i / rate; lp += (Math.random() * 2 - 1 - lp) * .12
    add(out, start + i, (Math.sin(2 * Math.PI * (62 * t + 2.2 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 9) + lp * 1.6 * Math.exp(-t * 45)) * vel, pan)
  }
}
function level(out, peak) {
  let m = 0; for (const c of out) for (const v of c) m = Math.max(m, Math.abs(v))
  for (const c of out) for (let i = 0; i < c.length; i++) c[i] *= peak / m
  return out
}

export function jingle(rate) {
  const out = track(rate, 6)
  drum(out, rate, 0, 1)
  for (const [t, d, len] of [[0, 4, .38], [.45, 7, .38], [.9, 9, .3], [1.2, 8, .3], [1.5, 7, .55], [2.1, 11, 2.2]]) { horn(out, rate, t, note(d), len, .2, -.2); horn(out, rate, t + .012, note(d - 4), len, .12, .3) }
  for (const t of [1.5, 2.1]) drum(out, rate, t, .9);
  [0, 4, 7, 9, 11, 14].forEach((d, i) => pluck(out, rate, 2.1 + i * .07, note(d), .5, i / 4 - .6))
  return level(out, .8)
}

const CHORDS = [0, 0, -1, 0, 2, -1, -3, 0, 0, 3, 0, -1, 2, -1, -3, 0] // one root per bar
const _ = null
const TUNE = [
  [7, _, 8, 9, 11, _, 9, _], [8, 9, 8, 7, 4, _, _, _], [6, _, 8, _, 10, 9, 8, _], [7, _, _, _, 4, 5, 6, _],
  [9, _, 11, _, 13, 12, 11, _], [10, 9, 8, _, 6, _, 8, _], [8, _, 7, 6, 4, _, 6, _], [7, _, _, _, _, _, _, _],
  [11, _, 11, 12, 14, _, 12, 11], [10, _, 12, _, 10, _, _, _], [11, _, 9, _, 7, 8, 9, _], [8, _, 6, _, 8, _, _, _],
  [9, 11, 13, _, 11, _, 9, _], [8, _, 10, 9, 8, _, 6, _], [4, _, 6, _, 8, 7, 6, _], [7, _, _, _, 4, _, _, _],
]
export function theme(rate) {
  const beat = 60 / 84, out = track(rate, beat * 4 * TUNE.length), n = out[0].length
  TUNE.forEach((bar, b) => {
    const t0 = b * 4 * beat, root = CHORDS[b]
    bar.forEach((d, i) => { if (d !== _) pluck(out, rate, t0 + i * beat / 2 + Math.random() * .008, note(d), i % 4 ? .34 : .44, .15) });
    [0, 4, 7, 9, 7, 4, 7, 4].forEach((d, i) => pluck(out, rate, t0 + i * beat / 2 + .006, note(root + d), .15, -.45, 1.8))
    pluck(out, rate, t0, note(root - 7), .42, 0, 3)
    for (const [q, v] of [[0, .4], [1.5, .16], [2, .28], [3, .14], [3.5, .16]]) if (b > 3) drum(out, rate, t0 + q * beat, v, .1)
    if (b > 7) for (const d of [root + 7, root + 11]) horn(out, rate, t0, note(d), beat * 3.8, .018, d > root + 7 ? .5 : -.5)
  })
  for (let i = 0; i < n; i++) { // quiet drone on D and A; whole cycles per loop keep the seam silent
    const w = 2 * Math.PI * i / n, k = f => Math.round(f * n / rate), breathe = .75 + .25 * Math.sin(w * 4)
    add(out, i, (Math.sin(w * k(73.42)) + .5 * Math.sin(w * k(146.83)) + .35 * Math.sin(w * k(220))) * .035 * breathe, 0)
  }
  return level(out, .75)
}

export function hooves(rate, horses = 4) { // a small group riding for six seconds
  const sec = 6, out = track(rate, sec + .5)
  for (let h = 0; h < horses; h++) {
    const stride = .46 + Math.random() * .07, pan = h / horses * 1.2 - .5, far = .55 + Math.random() * .45
    for (let t = Math.random() * stride; t < sec; t += stride) for (const [o, v] of [[0, .7], [.13, .8], [.25, 1]]) { // the three beats of a gallop
      const start = Math.round((t + o + Math.random() * .014) * rate), f = 88 + Math.random() * 40, hard = .25 + Math.random() * .2; let a = 0, b = 0
      for (let i = 0; i < rate * .12; i++) {
        const s = i / rate, n = Math.random() * 2 - 1; a += (n - a) * .22; b += (a - b) * .05
        add(out, start + i, (Math.sin(2 * Math.PI * f * s) * Math.exp(-s * 42) + (a - b) * hard * 2 * Math.exp(-s * 70)) * v * far * (1 - i / (rate * .12)), pan)
      }
    }
  }
  return level(out, .7)
}
