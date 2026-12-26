import { test, expect, type Page } from '@playwright/test'
import { stat } from 'node:fs/promises'
test('the 3D map renders and travels to a shareable repository and back', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await page.goto('/')
  await expect(page.locator('#username')).toHaveText('@teunvanderploeg')
  await expect
    .poll(() =>
      page.evaluate(() => !!document.querySelector('canvas#space')?.getAttribute('data-engine')),
    )
    .toBe(true)
  await page.getByRole('button', { name: 'Visit BureauProfiel' }).click()
  await expect(page.locator('#detail h2')).toHaveText('BureauProfiel')
  await expect(page.locator('#detail a').first()).toHaveAttribute(
    'href',
    'https://github.com/teunvanderploeg/BureauProfiel',
  )
  await page.locator('#replay').click()
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause history')
  await page.locator('#play').click()
  await page.locator('#seek').fill('6100')
  await page.locator('#share').click()
  const link = await page.locator('#link').inputValue()
  expect(link).toContain('repo=BureauProfiel&at=')
  await page.goto(link)
  await expect(page.locator('#detail h2')).toHaveText('BureauProfiel')
  await page.keyboard.press('Escape')
  await expect(page.locator('#detail')).toBeHidden()
  expect(errors).toEqual([])
})
test('offline demo, mobile map, layers, reduced motion and keyboard search', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const external: string[] = []
  page.on('request', (req) => {
    if (req.url().startsWith('https:')) external.push(req.url())
  })
  await page.goto('/?flat=1')
  await expect(page.locator('#username')).toHaveText('@teunvanderploeg')
  await page.keyboard.press('/')
  await page.locator('#sample').click()
  await expect(page.locator('#source')).toContainText('Offline demo')
  await page.locator('#layers').click()
  await expect(page.locator('#setting-motion')).not.toBeChecked()
  await page.locator('#setting-labels').last().uncheck()
  await page.locator('#close').click()
  await expect(page.locator('.label:visible')).toHaveCount(0)
  await page.locator('#index').click()
  await page.locator('#filter').fill('Mirage')
  await page.locator('#items button').first().click()
  await expect(page.locator('#detail h2')).toHaveText('Mirage')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375)
  expect(external).toEqual([])
})
function repoRow(i: number, login: string) {
  return {
    id: i,
    name: 'planet-' + i,
    owner: { login },
    created_at: '2020-01-01',
    pushed_at: '2024-01-01',
    private: false,
    visibility: 'public',
    stargazers_count: i,
    language: '',
    size: 10,
    fork: false,
    description: '<img onerror=alert(1)>',
    default_branch: 'main',
  }
}
async function mockProfile(page: Page, login: string, size: number) {
  let calls = 0
  await page.route('https://api.github.com/**', (r) => {
    const u = new URL(r.request().url())
    if (u.pathname === '/users/' + login + '/repos') {
      calls++
      const offset = (Number(u.searchParams.get('page')) - 1) * 100
      return r.fulfill({
        json: Array.from({ length: Math.min(100, size - offset) }, (_, i) =>
          repoRow(offset + i, login),
        ),
        headers: {
          'access-control-expose-headers': 'link',
          link: offset + 100 < size ? '<next>; rel="next"' : '',
        },
      })
    }
    return r.fulfill({ json: u.pathname.endsWith('/languages') ? {} : [] })
  })
  return () => calls
}
for (const size of [0, 1, 1000]) {
  test('public lookup and cache for ' + size + ' repositories', async ({ page }) => {
    const calls = await mockProfile(page, 'atlas', size)
    await page.goto('/?flat=1')
    await page.locator('#search').click()
    await page.locator('#login').fill('atlas')
    await page.locator('#lookup .primary').click()
    await expect(page.locator('#username')).toHaveText('@atlas')
    await expect(page.locator('#repo-count')).toHaveText(
      size.toLocaleString('en-US') + (size === 1 ? ' repository' : ' repositories'),
    )
    if (size === 0) await expect(page.locator('#empty')).toBeVisible()
    else {
      await page.locator('#index').click()
      await page.locator('#filter').fill('planet-' + (size - 1))
      await page.locator('#items button').first().click()
      await expect(page.locator('#detail img')).toHaveCount(0)
      await expect(page.locator('#detail h2')).toHaveText('planet-' + (size - 1))
    }
    await page.reload()
    await expect(page.locator('#username')).toHaveText('@atlas')
    expect(calls()).toBe(Math.max(1, size / 100))
  })
}
test('rate limit and missing profiles leave an explorable map', async ({ page }) => {
  await page.route('https://api.github.com/**', (r) =>
    r.fulfill({ status: r.request().url().includes('missing') ? 404 : 429, json: {} }),
  )
  await page.goto('/?user=missing')
  await expect(page.locator('#notice')).toContainText('No public GitHub profile')
  await page.goto('/?user=capped')
  await expect(page.locator('#notice')).toContainText('request limit')
  await expect(page.locator('#username')).toHaveText('@teunvanderploeg')
})
test('annual recap encodes, plays, downloads and restores the clock', async ({ page }, info) => {
  await page.setViewportSize({ width: 960, height: 600 })
  await page.goto('/?demo=1&flat=1')
  await page.locator('#recap').click()
  await page.locator('#year').selectOption('2025')
  await page.locator('#render').click()
  const video = page.locator('video')
  await expect(video).toBeVisible({ timeout: 26000 })
  const dimensions = await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true
    await v.play()
    return [v.videoWidth, v.videoHeight]
  })
  expect(dimensions).toEqual([1280, 720])
  const downloading = page.waitForEvent('download')
  await page.locator('[download]').click()
  const file = await downloading
  const path = info.outputPath(file.suggestedFilename())
  await file.saveAs(path)
  expect((await stat(path)).size).toBeGreaterThan(30000)
  await page.locator('#close').click()
  await expect(page.locator('#date')).toHaveText('Dec 2026')
})
