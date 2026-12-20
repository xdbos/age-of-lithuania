// The Cloudflare version. Cloudflare serves the files in public/ itself and only sends other addresses here.
import { feeds } from './feeds.mjs'

const json = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'application/json' } })
export default {
  async fetch(req) {
    const url = new URL(req.url).pathname
    if (url === '/api/sounds') return json('{}') // the public version always plays the built-in sounds
    if (!Object.hasOwn(feeds, url)) return new Response('Not found', { status: 404 })
    try { return json(await feeds[url]()) } catch (e) { console.error(e.message); return json('{"error":"Live feed unavailable"}', 502) }
  },
}
