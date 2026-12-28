import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = path => readFileSync(new URL('../frontend/' + path, import.meta.url), 'utf8')
const { rewrites } = JSON.parse(read('vercel.json'))

test('every React page has a direct entry point in the Vercel project', () => {
  const pages = [...read('src/App.tsx').matchAll(/<Route\s+path=["']([^"']+)["']/g)].map(match => match[1])
  assert.ok(pages.includes('/dashboard'))
  assert.ok(pages.includes('/friends'))
  // The static index serves / directly. Only named pages need rewrites.
  assert.deepEqual(['/', ...rewrites.map(rule => rule.source)].sort(), pages.sort())
  for (const rule of rewrites) assert.equal(rule.destination, '/index.html')
})

test('rewrites are literal page paths outside API and asset namespaces', () => {
  for (const { source } of rewrites) {
    assert.match(source, /^\/[a-z0-9-]+$/)
    assert.doesNotMatch(source, /^\/(api|assets)$/)
  }
})
