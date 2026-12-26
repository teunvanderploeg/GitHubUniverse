import { test, expect, type Page } from '@playwright/test'

// The HTML shell loads before the asynchronous public snapshot. A keyboard
// shortcut is a one-shot event, so wait for the data-bound UI first.
async function openGalaxy(page: Page) {
  await page.goto('/?flat=1')
  await expect(page.locator('#username')).toHaveText('@teunvanderploeg')
}

test('tour pause, sound, scrubbing, planet handoff and profiler', async ({ page }) => {
  await openGalaxy(page)
  await page.keyboard.press('p')
  await expect(page.locator('#profiler')).toContainText('FPS')
  await page.keyboard.press('p')
  await page.locator('#tour').click()
  await page.locator('#tour-pause').click()
  await page.locator('#tour-audio').click()
  await page.locator('#tour-time').fill('6')
  await expect(page.locator('#tour-visit')).toBeVisible()
  await page.locator('#tour-next').click()
  const name = (await page.locator('#tour-visit').innerText()).slice(8).split(' ')[0]
  await page.locator('#tour-visit').click()
  await expect(page.locator('#detail h2')).toHaveText(name)
  await expect(page.locator('main')).not.toHaveAttribute('inert')
  await expect(page.locator('#expedition')).toBeHidden()
})

test('spacecraft jumps, lands, inspects source, takes off and returns to a planet', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?flat=1&mode=flight')
  await page.locator('[data-fly=target]').selectOption('BureauProfiel')
  await page.locator('[data-fly=camera]').click()
  await expect(page.locator('.voyage')).toHaveAttribute('data-camera', 'cockpit')
  await page.locator('[data-fly=jump]').click()
  await expect(page.locator('.voyage')).toHaveAttribute('data-mode', 'In orbit')
  await page.locator('[data-fly=land]').click()
  await expect(page.locator('.surf-stats')).toContainText('125 files', { timeout: 15000 })
  await expect(page).toHaveURL(/mode=surface/)
  await page.locator('[data-surface=files]').click()
  await page.locator('.surf-catalog input').fill('resources/css/app.css')
  await page.locator('.surf-pick').first().click()
  await expect(page.locator('[data-surface=source]')).toHaveAttribute(
    'href',
    /^https:\/\/github.com\/teunvanderploeg\/BureauProfiel\/blob\/[\da-f]{40}\//,
  )
  const source = page.locator('[data-surface=source]')
  const current = await source.getAttribute('href')
  await page.locator('[data-surface=older]').click()
  await expect(source).not.toHaveAttribute('href', current!)
  await page.locator('[data-surface=newer]').click()
  await expect(source).toHaveAttribute('href', current!)
  await page.keyboard.press('Escape')
  await page.locator('[data-surface=time]').fill('0')
  await expect(page.locator('.surf-stats')).not.toContainText('125 files')
  await page.locator('[data-surface=play]').click()
  await page.locator('[data-surface=exit]').click()
  await expect(page.locator('.voyage')).toHaveAttribute('data-destination', 'BureauProfiel')
  await page.locator('[data-fly=inspect]').click()
  await expect(page.locator('#detail h2')).toHaveText('BureauProfiel')
  await expect(page).not.toHaveURL(/mode=/)
  expect(errors).toEqual([])
})

test('the starter chart follows a public organization and cleans up on travel', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('https://api.github.com/**', (r) => r.fulfill({ json: [] }))
  await openGalaxy(page)
  await page.locator('#network').click()
  await expect(page.locator('[data-net-status]')).toContainText('10 fork links')
  await page.locator('[data-net-filter=Organizations]').click()
  await page.locator('[data-net-star="bbc" i]').click()
  await page.locator('[data-net-travel]').click()
  await expect(page.locator('#username')).toHaveText(/@bbc/i)
  await expect(page.locator('#expedition')).toBeHidden()
  await expect(page.locator('#empty')).toBeVisible()
})

test('live activity starts on demand, baselines, updates and stops', async ({ page }) => {
  const now = new Date('2026-12-27T13:00:00Z')
  await page.clock.install({ time: now })
  let polls = 0
  await page.route('https://api.github.com/**', (r) => {
    const url = new URL(r.request().url())
    if (url.pathname.endsWith('/events/public')) {
      polls++
      const event = {
        type: 'PushEvent',
        id: '1',
        public: true,
        repo: { name: 'teunvanderploeg/PloegShot' },
        created_at: now.toISOString(),
      }
      return r.fulfill({ json: polls === 1 ? [event] : [{ ...event, id: '2' }, event] })
    }
    if (url.pathname.endsWith('/commits'))
      return r.fulfill({
        json: [{ sha: 'bb91abc', commit: { committer: { date: now.toISOString() } } }],
      })
    return r.fulfill({
      json: url.pathname.includes('/users/')
        ? { type: 'User' }
        : url.pathname.endsWith('languages')
          ? {}
          : [],
    })
  })
  await page.route('https://raw.githubusercontent.com/**', (r) => r.fulfill({ status: 404 }))
  await openGalaxy(page)
  await page.locator('#live').click()
  expect(polls).toBe(0)
  await page.locator('#toggle-live').click()
  await expect(page.locator('#notice')).toContainText('Watching public activity')
  expect(polls).toBe(1)
  await page.clock.fastForward(181000)
  await expect(page.locator('#source')).toContainText('+ updates')
  await page.locator('#live').click()
  await expect(page.locator('#content')).toContainText('New push')
  await page.locator('#toggle-live').click()
  await page.clock.fastForward(200000)
  expect(polls).toBe(2)
  await expect(page.locator('#live')).toHaveAttribute('aria-pressed', 'false')
})

test('instant landing link and demo never send GitHub requests', async ({ page }) => {
  const external: string[] = []
  page.on('request', (req) => {
    if (req.url().startsWith('https:')) external.push(req.url())
  })
  await page.goto('/?demo=1&flat=1&repo=Mirage&mode=surface')
  await expect(page.locator('.surf-stats')).toContainText('Offline demo')
  await page.locator('[data-surface=exit]').click()
  await page.locator('#live').click()
  await expect(page.locator('#notice')).toContainText('fictional')
  expect(external).toEqual([])
})
test('the field guide explains the active renderer and current profile', async ({ page }) => {
  await openGalaxy(page)
  await page.locator('#guide').click()
  await page.locator('.engine summary').click()
  await expect(page.locator('#engine-description')).toContainText('47 of 47')
  await page.getByRole('button', { name: 'Graphics', exact: true }).click()
  await expect(page.locator('#engine-description')).toContainText('Canvas 2D')
  await page.locator('#try-demo').click()
  await expect(page.locator('#username')).toHaveText('@orbital-lab')
})

test('portrait recap cancellation restores the selected repository and time', async ({ page }) => {
  await page.goto('/?flat=1&repo=BureauProfiel')
  await expect(page.locator('#detail h2')).toHaveText('BureauProfiel')
  await page.locator('#seek').fill('6100')
  const before = await page.locator('#date').innerText()
  await page.locator('#recap').click()
  await page.locator('#format').selectOption('portrait')
  await page.locator('#music').uncheck()
  await page.locator('#render').click()
  await page.locator('#stop').click()
  await expect(page.locator('#detail h2')).toHaveText('BureauProfiel')
  await expect(page.locator('#date')).toHaveText(before)
  await expect(page.locator('#record')).toBeHidden()
})
