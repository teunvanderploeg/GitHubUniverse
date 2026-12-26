import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { readFile } from 'node:fs/promises'
import os from 'node:os'
const app = await preview({ preview: { host: '127.0.0.1', port: 4192, strictPort: true } })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const snap = JSON.parse(await readFile('dist/data/teunvanderploeg.json', 'utf8'))
console.log(os.cpus()[0].model, process.version, 'Chromium', browser.version())
try {
  for (const [total, flat] of [
    [0, true],
    [1, true],
    [snap.repos.length, false],
    [1000, true],
    [1000, false],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    })
    if (total !== snap.repos.length) {
      const repos = Array.from({ length: total }, (_, i) => ({
        ...snap.repos[i % snap.repos.length],
        name: 'planet-' + i,
        history: undefined,
      }))
      await page.route('**/data/teunvanderploeg.json', (r) =>
        r.fulfill({ json: { ...snap, repos } }),
      )
    }
    await page.goto('http://127.0.0.1:4192/' + (flat ? '?flat=1' : ''))
    await page.waitForSelector('#username:not(:empty)')
    if (!flat) await page.waitForSelector('#space[data-engine]')
    const data = await page.evaluate(async (useFlat) => {
      const gl = useFlat ? null : document.querySelector('#space').getContext('webgl2')
      const ext = gl?.getExtension('WEBGL_debug_renderer_info')
      const backend = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : useFlat ? '2D' : 'WebGL'
      const tick = () => new Promise(requestAnimationFrame)
      for (let i = 0; i < 15; i++) await tick()
      const deltas = []
      let then = await tick()
      for (let i = 0; i < 90; i++) {
        const now = await tick()
        deltas.push(now - then)
        then = now
      }
      deltas.sort((a, b) => a - b)
      return {
        backend,
        meanFps: +(90000 / deltas.reduce((a, b) => a + b)).toFixed(1),
        p50ms: +deltas[44].toFixed(1),
        p95ms: +deltas[85].toFixed(1),
      }
    }, flat)
    console.log(JSON.stringify({ total, ...data }))
    await page.close()
  }
} finally {
  await browser.close()
  app.httpServer.close()
}
