import { test, expect } from '@playwright/test'

test('a planet opens on the latest activity and keeps the selected change linked through search, seeking and reload', async ({
  page,
}) => {
  await page.goto('/?flat=1&repo=BureauProfiel')
  const title = page.locator('#moment strong')
  const link = page.locator('#moment a')
  const active = page.locator('.entry[aria-current=step]')
  await expect(active).toBeInViewport()
  await expect(title).toHaveText('Upgrade to Laravel 13 and refresh project documentation')
  await expect(link).toHaveAttribute('href', /\/BureauProfiel\/commit\/6afa1a3[\da-f]{33}$/)
  await page.locator('#log-search').click()
  await page.locator('#log-filter').fill('4e72877')
  await expect(page.locator('.entry:visible')).toHaveCount(1)
  await page.locator('.entry:visible').click()
  await expect(title).toHaveText('Update README.md')
  await expect(page.locator('#date')).toHaveText('Jun 3, 2022')
  await expect(page.locator('#commit-count')).toHaveText('137 commits')
  await page.locator('#prev').click()
  await expect(active).toHaveAttribute('data-kind', 'commit')
  await page.keyboard.press('ArrowLeft')
  await expect(title).toHaveText('Merged pull request #13')
  await expect(link).toHaveAttribute('href', /\/pull\/13$/)
  await expect(page).toHaveURL(/change=merge-/)
  await page.reload()
  await expect(title).toHaveText('Merged pull request #13')
  await page.locator('#seek').press('ArrowRight')
  await expect(active).toContainText('Merge pull request #13 from')
  await expect(active).toBeInViewport()
  await page.locator('#seek').fill('0')
  await expect(title).toHaveText('Repository created')
  await expect(page.locator('#commit-count')).toHaveText('0 commits')
  await expect(link).toHaveCount(0)
  await page.locator('#info-tab').click()
  await expect(page.locator('#repo-info')).toContainText('Contributors')
  await page.locator('#play').click()
  await expect(active).toBeInViewport({ timeout: 5000 })
  await page.locator('#play').click()
  await expect(page.locator('#commit-count')).toHaveText('1 commit')
  await page.locator('#back').click()
  await expect(page.locator('#moment')).toBeHidden()
  await expect(page.locator('#prev')).toBeHidden()
})
test('phone activity uses the available width and lets you jump to a release', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/?repo=PloegShot&flat=1')
  const log = page.locator('#log')
  await expect(log).toBeVisible()
  expect((await log.boundingBox())!.width).toBeGreaterThan(320)
  await page.locator('[data-kind=release]').first().click()
  await expect(page.locator('#moment a')).toHaveAttribute('href', /\/releases\/tag\/v2026.10.26$/)
  await expect(page.locator('.entry[aria-current=step]')).toBeInViewport()
  await expect(page.locator('#next')).toBeInViewport()
  await page.locator('#next').click()
  await expect(page.locator('#moment a')).toHaveAttribute('href', /\/commit\//)
})
test('a planet click flies to orbit, and W and pointer input steer without dragging', async ({
  page,
}) => {
  await page.goto('/?mode=flight&flat=1')
  const mode = page.locator('.f-mode')
  await expect(mode).toHaveText('Manual')
  const lock = (await page.locator('.f-lock').boundingBox())!
  await page.mouse.click(lock.x + lock.width / 2, lock.y + lock.height / 2)
  await expect(mode).toHaveText('Autopilot')
  await expect(mode).toHaveText('In orbit', { timeout: 14000 })
  await expect(page.locator('.f-speed')).toHaveText('0')
  await page.locator('[data-fly=target]').selectOption('Prompt2Scroll')
  await expect(mode).toHaveText('Autopilot')
  await page.keyboard.down('w')
  await page.mouse.move(890, 264)
  await expect(page.locator('.f-helm')).toBeVisible()
  await expect(mode).toHaveText('Manual')
  await page.keyboard.down('Space')
  await expect(page.locator('.f-speed')).toHaveText('0')
  await expect(page.locator('.f-helm')).toBeHidden()
  await page.keyboard.up('w')
  await page.keyboard.up('Space')
  await page.locator('[data-fly=inspect]').click()
  await expect(page.locator('#detail h2')).toHaveText('Prompt2Scroll')
  await expect(page.locator('#log')).toBeVisible()
})

test.describe('touch flight', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('a single tap on the visible planet flies to orbit and opens its history', async ({
    page,
  }) => {
    await page.goto('/?mode=flight&flat=1')
    const lock = page.locator('.f-lock')
    await expect(lock).toBeVisible()
    const bounds = (await lock.boundingBox())!
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    await expect(page.locator('.f-mode')).toHaveText('Autopilot')
    await expect(page.locator('.f-mode')).toHaveText('In orbit', { timeout: 14000 })
    await page.locator('[data-fly=inspect]').tap()
    await expect(page.locator('#detail h2')).toHaveText('PloegShot')
    await expect(page.locator('.entry[aria-current=step]')).toBeInViewport()
  })
})

test('fresh live activity displays text safely and falls back to the SHA for unavailable titles', async ({
  page,
}) => {
  const date = '2026-01-21T11:00:00Z'
  const subject = 'Polish the <header> & <nav>'
  await page.route('https://api.github.com/**', (r) => {
    const url = new URL(r.request().url())
    const json = url.pathname.endsWith('/repos')
      ? [
          {
            id: 23,
            name: 'orbit',
            owner: { login: 'atlas' },
            private: false,
            visibility: 'public',
            created_at: '2025-01-01',
            pushed_at: date,
            language: '',
            size: 5,
            stargazers_count: 0,
            default_branch: 'main',
          },
        ]
      : url.pathname.endsWith('/commits')
        ? [
            {
              sha: 'bb11cc2',
              commit: { committer: { date }, message: subject + '\n\nSecond line excluded' },
              author: { login: 'sample-user' },
            },
            { sha: 'ff12cc8', commit: { committer: { date: '2025-12-01' } } },
          ]
        : url.pathname.endsWith('/languages')
          ? {}
          : []
    return r.fulfill({ json })
  })
  await page.goto('/?user=atlas&repo=orbit&flat=1')
  await expect(page.locator('#moment strong')).toHaveText(subject)
  await expect(page.locator('#log nav, #moment header')).toHaveCount(0)
  await expect(page.locator('#log')).not.toContainText('Second line excluded')
  await page.locator('#log-search').click()
  await page.locator('#log-filter').fill('@sample-user')
  await expect(page.locator('.entry:visible')).toHaveCount(1)
  await page.locator('#log-filter').press('Escape')
  await page.locator('#prev').click()
  await expect(page.locator('#moment strong')).toHaveText('Commit ff12cc8')
  await expect(page.locator('#moment a')).toHaveAttribute(
    'href',
    'https://github.com/atlas/orbit/commit/ff12cc8',
  )
})
