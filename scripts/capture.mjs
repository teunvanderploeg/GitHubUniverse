// Record complete browser frames from the production build. No API credentials,
// external profiles or injected scene data are used in these takes.
import { chromium } from '@playwright/test'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
const dir = '.local/reel/'
await mkdir(dir, { recursive: true })
const app = await preview({ preview: { host: '127.0.0.1', port: 4194, strictPort: true } })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const view = { width: 1600, height: 900 }
const base = 'http://127.0.0.1:4194/'
const frames = {}
const shot = async (page, name) => page.screenshot({ path: dir + name + '.png' })
async function take(name, url, prepare, action) {
  const context = await browser.newContext({ viewport: view, recordVideo: { dir, size: view } })
  const p = await context.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(base + url)
  await p.locator('#space[data-engine]').waitFor()
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(1400)
  await prepare(p)
  await p.mouse.move(1, 1)
  const start = performance.now()
  await action(p)
  const elapsed = (performance.now() - start) / 1000
  await p.waitForTimeout(400)
  const video = p.video()
  await context.close()
  const file = dir + name + '.webm'
  await video.saveAs(file)
  await video.delete()
  const duration = Number(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      file,
    ]),
  )
  frames[name] = { duration, elapsed, start: Math.max(0, duration - elapsed - 0.42) }
  console.log(name, frames[name], errors)
  await writeFile(dir + 'takes.json', JSON.stringify(frames, null, 2))
  if (errors.length) throw Error(errors.join('\n'))
}
const idle = (ms) => (p) => p.waitForTimeout(ms)
const click = async (p, selector) => {
  await p.locator(selector).click()
  await p.mouse.move(1, 1)
}
try {
  await take(
    'launch',
    '',
    async (p) => {
      await shot(p, 'galaxy')
      await click(p, '#fly')
      await p.locator('.voyage').waitFor()
      await p.waitForTimeout(1450)
      await shot(p, 'flight')
    },
    async (p) => {
      await p.waitForTimeout(980)
      await p.keyboard.down('w')
      await p.waitForTimeout(1150)
      await p.keyboard.up('w')
      await click(p, '[data-fly=jump]')
      await p.waitForTimeout(2360)
    },
  )
  await take(
    'growth',
    '',
    async (p) => {
      await click(p, '#speed')
      await click(p, '#speed')
      await p.locator('#seek').fill('0')
      await p.waitForTimeout(420)
    },
    async (p) => {
      await click(p, '#play')
      await p.waitForFunction(() => document.querySelector('#seek').value === '10000')
      await p.waitForTimeout(1200)
    },
  )
  await take('settlement', '', idle(180), async (p) => {
    await p.getByRole('button', { name: 'Visit BureauProfiel' }).click()
    await p.mouse.move(1, 1)
    await p.waitForTimeout(1190)
    await click(p, '#speed')
    await click(p, '#replay')
    await p.waitForFunction(() => document.querySelector('#seek').value === '10000')
    await p.waitForTimeout(740)
    await shot(p, 'planet')
  })
  await take('descent', '?repo=BureauProfiel', idle(440), async (p) => {
    await click(p, '#land')
    await p.locator('.surf-stats').waitFor()
    await p.waitForTimeout(3800)
    await shot(p, 'city')
    await click(p, '[data-surface=fly]')
    await p.waitForTimeout(2200)
  })
  await take(
    'construction',
    '?repo=BureauProfiel&mode=surface',
    async (p) => {
      await p.locator('.surf-stats').waitFor()
      await p.waitForTimeout(3400)
      await p.locator('[data-surface=time]').fill('0')
      await click(p, '[data-surface=fly]')
    },
    async (p) => {
      await click(p, '[data-surface=play]')
      await p.waitForTimeout(16650)
    },
  )
  await take(
    'links',
    '?mode=connections',
    async (p) => {
      await p.locator('[data-net-star="daanpos"]').waitFor()
      await shot(p, 'connections')
    },
    async (p) => {
      await p.waitForTimeout(1220)
      await click(p, '[data-net-star="bbc" i]')
      await p.waitForTimeout(2050)
    },
  )
  await take(
    'final',
    '?repo=PloegShot',
    async (p) => {
      await shot(p, 'ocean')
    },
    async (p) => {
      await p.waitForTimeout(1640)
      await click(p, '#back')
      await p.waitForTimeout(2200)
    },
  )
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
  })
  await phone.goto(base)
  await phone.locator('#space[data-engine]').waitFor()
  await phone.waitForTimeout(2000)
  await shot(phone, 'phone')
} finally {
  await browser.close()
  app.httpServer.close()
}
