// Build frontend first. Set CHROME_BIN outside macOS. No API or database needed.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const chrome = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const dist = new URL('../frontend/dist/', import.meta.url)

// Run in the page before React boots. All API responses are local fixtures.
async function scenario() {
  const find = selector => document.querySelector(selector)
  const wait = async predicate => {
    for (let i = 0; i < 150; i++) {
      if (predicate()) return
      await new Promise(resolve => setTimeout(resolve, 30))
    }
    throw Error('Timed out waiting for ' + predicate)
  }
  const fill = (field, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  let authenticated = true
  let events = 0
  let probes = 0
  window.addEventListener('timelens-unauthorized', () => events++)
  window.fetch = async (path, options) => {
    const url = new URL(path, location.href).pathname
    if (url === '/api/auth/session') {
      probes++
      return Response.json({ authenticated })
    }
    if (url === '/api/friends/presence') return new Response(null, { status: 204 })
    if (url === '/api/auth/account') return Response.json({
      email: 'fixture@example.test', displayName: 'Fixture', timeZone: 'UTC',
      productiveDayRule: { enabled: false, study: 0, work: 0, fun: 0, health: 0 },
      categories: [], distractionOptions: []
    })
    if (options.method === 'PUT') return Response.json({ message: 'Rejected ' + url }, { status: 401 })
    throw Error('Unexpected request ' + url)
  }
  await wait(() => find('[name=newPassword]'))
  const password = find('[name=newPassword]').form
  const profile = find('[name=email]').form
  fill(password.elements.newPassword, 'new-fixture')
  fill(password.elements.confirmPassword, 'new-fixture')
  fill(profile.elements.email, 'changed@example.test')
  for (const [form, action] of [[password, 'password'], [profile, 'profile']]) {
    const before = probes
    fill(form.elements.currentPassword, 'wrong-fixture')
    form.requestSubmit()
    await wait(() => probes > before && form.innerText.includes('Rejected /api/auth/account/' + action))
    if (!form.isConnected || !find('.main-nav')) throw Error('Valid session lost')
  }
  authenticated = false
  password.requestSubmit()
  await wait(() => find('.auth-submit'))
  if (events !== 3 || find('.main-nav') || password.isConnected) throw Error('Expired session still visible')
}

test('Account rechecks 401s and only signs out on session loss', { skip: !existsSync(chrome), timeout: 20000 }, async t => {
  const html = readFileSync(new URL('index.html', dist), 'utf8')
  const profile = mkdtempSync(join(tmpdir(), 'timelens-test-'))
  let finish
  const result = new Promise(resolve => { finish = resolve })
  const server = createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self' 'unsafe-inline'")
    if (req.url === '/account') {
      res.setHeader('Content-Type', 'text/html')
      return res.end(html.replace('</head>', () => `<script>
        (${scenario})().then(() => navigator.sendBeacon('/result', 'ok'),
          error => navigator.sendBeacon('/result', String(error)))
      </script></head>`))
    }
    if (req.url === '/result') {
      req.once('data', data => finish(String(data)))
      return res.end()
    }
    if (/^\/assets\/[\w.-]+\.(js|css)$/.test(req.url)) {
      res.setHeader('Content-Type', req.url.endsWith('.js') ? 'text/javascript' : 'text/css')
      return res.end(readFileSync(new URL(req.url.slice(1), dist)))
    }
    res.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const browser = spawn(chrome, ['--headless', '--no-first-run', '--disable-background-networking',
    '--user-data-dir=' + profile, 'http://127.0.0.1:' + server.address().port + '/account'])
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    if (browser.kill()) await once(browser, 'exit')
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  })
  assert.equal(await result, 'ok')
})
