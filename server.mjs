// Serves the map and relays the live feeds (the bus feeds do not allow direct browser access).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { feeds } from './feeds.mjs'

const PORT = process.env.PORT || 8080
const PUBLIC = path.join(import.meta.dirname, 'public')
// Your own recordings in public/sound, by name: { theme: 'sound/theme.mp3' }
export const pickSounds = names => Object.fromEntries(names.map(n => /^(jingle|theme|hooves)\.(mp3|ogg|wav|m4a|flac|opus)$/i.exec(n)).filter(Boolean).map(m => [m[1].toLowerCase(), `sound/${m[0]}`]))

const api = {
  ...feeds,
  '/api/sounds': async () => JSON.stringify(pickSounds(await fs.promises.readdir(path.join(PUBLIC, 'sound')).catch(() => []))),
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp' }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost').pathname
  if (api[url]) {
    try { res.setHeader('content-type', 'application/json'); res.end(await api[url]()) }
    catch (e) { console.error(e.message); res.statusCode = 502; res.end('{"error":"Live feed unavailable"}') }
    return
  }
  let file
  try { file = path.join(PUBLIC, decodeURIComponent(url === '/' ? '/index.html' : url)) } catch { res.statusCode = 400; return res.end() }
  if (!file.startsWith(PUBLIC + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) { res.statusCode = 404; return res.end('Not found') }
  res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream')
  res.setHeader('cache-control', 'no-cache')
  fs.createReadStream(file).pipe(res)
}).listen(PORT, '127.0.0.1', () => console.log(`Map ready: http://localhost:${PORT}`))
