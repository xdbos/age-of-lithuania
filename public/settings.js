// Everything under the Settings button. Each key has an input with the id s-<key>.
const $ = id => document.getElementById(id)
const DEFAULTS = { night: true, weather: true, fog: false, on: true, jingle: true, all: 70, jinglevol: 100, music: 45, horses: 50 }
export const set = { ...DEFAULTS }
try { Object.assign(set, JSON.parse(localStorage.getItem('settings') ?? localStorage.getItem('sound'))) } catch {} // private mode or damaged settings: use the defaults

const listeners = []
export const onSetting = f => { listeners.push(f); f() } // runs now and after every change
for (const k of Object.keys(DEFAULTS)) {
  const el = $(`s-${k}`), box = el.type === 'checkbox'
  if (box) el.checked = set[k]; else el.value = set[k]
  el.addEventListener('input', () => {
    set[k] = box ? el.checked : +el.value
    for (const f of listeners) f()
    try { localStorage.setItem('settings', JSON.stringify(set)) } catch {}
  })
}
const toggle = open => { $('settings').hidden = !open; $('setbtn').setAttribute('aria-expanded', open) }
$('setbtn').onclick = () => toggle($('settings').hidden)
addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false) })
