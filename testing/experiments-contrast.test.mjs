// Run after the frontend build. CHROME_BIN may point to a local Chromium executable.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

const chrome = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const dist = new URL('../frontend/dist/', import.meta.url)
const habits = ['No phone before sleep', 'No phone after waking', 'Productive day'].map(title => ({
  key: title, title, completionRate: 100, streak: 30, bestStreak: 30, completed: 30,
  summary: [7, 15, 30].map(days => ({ days, completed: days, tracked: days }))
}))

function luminance(rgb) {
  assert.match(rgb, /^rgb\(\d+, \d+, \d+\)$/)
  const [r, g, b] = rgb.match(/\d+/g).map(value => {
    const c = Number(value) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// The frame dimensions are CSS pixels, independent of headless browser chrome.
function measure() {
  const frame = document.querySelector('iframe')
  const doc = frame.contentDocument
  const buttons = [...doc.querySelectorAll('.manual-habit button')]
  if (buttons.length !== 6 || !doc.documentElement.dataset.theme) return
  document.title = JSON.stringify({
    theme: doc.documentElement.dataset.theme,
    width: frame.contentWindow.innerWidth,
    height: frame.contentWindow.innerHeight,
    buttons: buttons.map(button => {
      const style = frame.contentWindow.getComputedStyle(button)
      const rect = button.getBoundingClientRect()
      return [button.innerText, style.color, style.backgroundColor, rect.left, rect.right]
    })
  })
}

test('Experiments override labels meet 4.5:1 contrast', { skip: !existsSync(chrome) }, async t => {
  const html = readFileSync(new URL('index.html', dist), 'utf8')
  const server = createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self' 'unsafe-inline'")
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/') {
      const width = Number(url.searchParams.get('width'))
      const theme = url.searchParams.get('theme') === 'dark' ? 'dark' : 'light'
      return res.end(`<script>localStorage.setItem('timelens-theme','${theme}')</script>
        <iframe width="${width}" height="784" src="/experiments"></iframe>
        <script>setInterval(${measure}, 100)</script>`)
    }
    if (url.pathname === '/experiments') {
      return res.end(html.replace('</head>', `<script>
        window.fetch = async () => Response.json({authenticated:true,days:[],habits:${JSON.stringify(habits)}})
      </script></head>`))
    }
    if (/^\/assets\/[\w.-]+\.(js|css)$/.test(url.pathname)) {
      res.setHeader('Content-Type', url.pathname.endsWith('.js') ? 'text/javascript' : 'text/css')
      return res.end(readFileSync(new URL(url.pathname.slice(1), dist)))
    }
    res.writeHead(404).end()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  for (const width of [773, 1440]) for (const theme of ['light', 'dark']) {
    await t.test(`${width} × 784 ${theme}`, async context => {
      const profile = mkdtempSync(join(tmpdir(), 'timelens-contrast-'))
      context.after(() => rmSync(profile, { recursive: true, force: true, maxRetries: 3 }))
      const { stdout } = await promisify(execFile)(chrome, [
        '--headless', '--disable-extensions', '--disable-background-networking', '--no-first-run',
        '--user-data-dir=' + profile, '--virtual-time-budget=4000', '--dump-dom',
        `http://127.0.0.1:${server.address().port}/?width=${width}&theme=${theme}`
      ], { timeout: 15000 })
      const result = JSON.parse(stdout.match(/<title>(.*?)<\/title>/)?.[1] ?? 'null')
      assert.ok(result, 'Expected three rendered habit cards')
      assert.deepEqual([result.width, result.height, result.theme], [width, 784, theme])
      for (const [index, [label, ink, background, left, right]] of result.buttons.entries()) {
        assert.match(label, index % 2 ? /Break/ : /Completed/)
        assert.ok(left >= 0 && right <= width && right > left)
        const [low, high] = [luminance(ink), luminance(background)].sort((a, b) => a - b)
        const ratio = (high + 0.05) / (low + 0.05)
        const details = `${label}: ${ink} on ${background}, ${ratio.toFixed(2)}:1`
        if (index < 2) context.diagnostic(details)
        assert.ok(ratio >= 4.5, details)
      }
    })
  }
})
