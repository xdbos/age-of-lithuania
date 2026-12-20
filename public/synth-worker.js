import * as synth from './synth.js'

onmessage = ({ data: [name, rate] }) => { const pcm = synth[name](rate); postMessage(pcm, pcm.map(c => c.buffer)) }
