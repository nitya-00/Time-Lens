import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL('../frontend/' + path, import.meta.url), 'utf8')
const { rewrites } = JSON.parse(read('vercel.json'))

test('every React page has a direct entry point in the Vercel project', () => {
  const pages = [...read('src/App.tsx').matchAll(/<Route\s+path=["']([^"']+)["']/g)].map(match => match[1])
  assert.ok(pages.includes('/dashboard'))
  assert.ok(pages.includes('/experiments'))
  assert.ok(pages.includes('/friends'))
  // The static index serves / directly. Only named pages need rewrites.
  assert.deepEqual(['/', ...rewrites.map(rule => rule.source)].sort(), pages.sort())
  for (const rule of rewrites) assert.equal(rule.destination, '/index.html')
})

// Opt in with TIMELENS_ROUTING_ORIGIN to check an actual deployment without
// executing the app, loading analytics, or sending authenticated requests.
const origin = process.env.TIMELENS_ROUTING_ORIGIN
test('direct dashboard and experiments requests serve the app and its entry script', { skip: !origin }, async () => {
  async function get(path, type) {
    const url = new URL(path, origin)
    assert.equal(url.origin, new URL(origin).origin)
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000) })
    assert.equal(response.status, 200, path)
    assert.match(response.headers.get('content-type') ?? '', type, path)
    return response.text()
  }
  const home = await get('/', /^text\/html\b/)
  assert.match(home, /<div id="root"/)
  const entry = home.match(/<script type="module"[^>]*src="(\/assets\/[^"]+\.js)"/)?.[1]
  assert.ok(entry, 'Expected a Vite entry script')
  for (const path of ['/dashboard', '/experiments']) {
    assert.equal(await get(path, /^text\/html\b/), home, path)
  }
  assert.ok((await get(entry, /^(text|application)\/javascript\b/)).length > 0)
})

test('rewrites are literal page paths outside API and asset namespaces', () => {
  for (const { source } of rewrites) {
    assert.match(source, /^\/[a-z0-9-]+$/)
    assert.doesNotMatch(source, /^\/(api|assets)$/)
  }
})
