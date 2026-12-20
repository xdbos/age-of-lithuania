// Renders the 3D models in sprites.js into sprite sheets, using a headless Chrome or Edge.
// Usage: node tools/render-sprites.mjs [static|scout|ram|ship|work]
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const root = path.resolve(import.meta.dirname, '..')
const browser = process.env.BROWSER_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(p => fs.existsSync(p))
if (!browser) throw new Error('Set BROWSER_PATH to Chrome or Edge')

const page = '<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script><script type="module" src="/tools/sprites.js"></script>'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'sprites-'))
let child
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://x').pathname
  if (req.method === 'POST') {
    const parts = []
    req.on('data', d => parts.push(d)).on('end', () => {
      res.end()
      if (name === '/log') return console.log(Buffer.concat(parts).toString())
      if (name === '/done') { child.kill(); server.close(); server.closeAllConnections(); return }
      fs.mkdirSync(path.join(root, 'public/img'), { recursive: true })
      fs.writeFileSync(path.join(root, 'public/img', path.basename(name)), Buffer.concat(parts))
      console.log('saved', path.basename(name))
    })
    return
  }
  if (name === '/') { res.setHeader('content-type', 'text/html'); return res.end(page) }
  const file = path.join(root, name)
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { res.statusCode = 404; return res.end() }
  res.setHeader('content-type', path.extname(file) === '.js' ? 'text/javascript' : 'application/octet-stream')
  fs.createReadStream(file).pipe(res)
}).listen(0, '127.0.0.1', () => {
  child = spawn(browser, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run',
    `http://127.0.0.1:${server.address().port}/?only=${process.argv[2] || ''}`], { stdio: 'ignore' })
  child.on('exit', () => setTimeout(() => {
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} // temp profile, harmless if locked
  }, 500))
})
