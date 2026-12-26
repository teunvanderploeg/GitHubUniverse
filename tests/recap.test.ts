import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, type Profile } from '../src/model'
import { demo } from '../src/demo'
import { chapters, DURATION, streak, summarize, through } from '../src/recaps/stats'
import { shot } from '../src/recaps/film'

const start = Date.UTC(2024, 0, 1)
const commit = (date: number, author = 'owner') => ({ date, author, sha: String(date) })

function profile(): Profile {
  const p = demo(1)
  p.login = 'Owner'
  p.mode = 'live'
  p.asOf = Date.UTC(2024, 1, 29, 13)
  p.repos[0].created = Date.UTC(2022, 1, 1)
  p.repos[0].history!.releases = []
  p.repos[0].history!.commits = []
  return p
}

test('recap compares matching UTC periods, including a leap-day cutoff', () => {
  const p = profile()
  const h = p.repos[0].history!
  const previous = Date.UTC(2023, 1, 28, 13)
  h.commits = [previous, previous + 1, start - 1, start, start + DAY, p.asOf, p.asOf + 1].map(
    (date) => commit(date),
  )
  h.releases = [start - 1, start, p.asOf, p.asOf + 1].map((at) => ({ at, tag: 'release' }))
  const s = summarize(p, 2024)
  assert.equal(s.total, 3)
  assert.equal(s.releases, 2)
  assert.equal(s.growth?.previous, 1)
  assert.equal(s.growth?.delta, 2)
  assert.deepEqual(s.months.slice(0, 2), [2, 1])
  assert.deepEqual(s.streak, { start: 0, length: 2 })
  assert.equal(s.activity.length, 60)
  assert.equal(s.partial, false)
  assert.throws(() => summarize(p, 2025), RangeError)
})

test('recap distinguishes contributors from bots, owners, and inherited fork commits', () => {
  const p = profile()
  const r = p.repos[0]
  r.fork = true
  r.created = start + DAY
  r.history!.commits = ['origin', 'Owner', 'OWNER', 'a[bot]', '', 'other', 'Other'].map((a, i) =>
    commit(start + i * DAY, a),
  )
  const s = summarize(p, 2024)
  assert.equal(s.personal, true)
  assert.deepEqual(s.streak, { start: 1, length: 2 })
  assert.deepEqual(s.authors, [{ name: 'other', count: 2 }])
  assert.deepEqual(s.languages, [{ name: r.language, count: 7 }])
  assert.equal(s.growth, undefined)
  assert.equal(through(s.observed, r.created - 1), 0)
  assert.equal(through(s.observed, r.created), 2)
  assert.equal(through(s.births, r.created), 1)
})

test('incomplete history never generates a growth claim and unknown languages stay unknown', () => {
  const p = profile()
  const r = p.repos[0]
  r.history!.gaps.push('commits')
  r.history!.commits = [commit(start, ''), commit(start + DAY, 'guest')]
  r.language = ''
  const s = summarize(p, 2024)
  assert.equal(s.partial, true)
  assert.equal(s.growth, undefined)
  assert.equal(s.feature?.repo, r)
  assert.deepEqual(s.languages, [])
  assert.equal(s.personal, false)
  assert.equal(s.streak.length, 2)
  assert.deepEqual(streak([0, 1, 2, 0, 1, 1, 0]), { start: 1, length: 2 })
  delete r.history
  assert.equal(summarize(p, 2024).partial, true)
})

test('the contributor chapter visits a collaborative world or falls back to releases', () => {
  const p = profile()
  const released = p.repos[0]
  released.history!.releases = [{ at: start, tag: 'release' }]
  const shared = structuredClone(released)
  shared.name = 'Shared'
  shared.history!.releases = []
  shared.history!.commits = [commit(start, 'guest')]
  p.repos.push(shared)
  assert.equal(shot(summarize(p, 2024), chapters[5]).focus, shared)
  shared.history!.commits = []
  assert.equal(shot(summarize(p, 2024), chapters[5]).focus, released)
})

test('recap scrub reaches year end before focus and never reveals a future world', () => {
  const s = summarize(demo(), 2026)
  assert.equal(s.demo, true)
  assert.equal(s.total, through(s.observed, s.end))
  assert.equal(
    s.total,
    s.months.reduce((sum, n) => sum + n, 0),
  )
  assert.equal(shot(s, 0).at, s.start)
  assert.equal(shot(s, chapters[2]).at, s.end)
  assert.equal(shot(s, chapters[2]).focus, s.feature?.repo)
  let previous = s.start
  for (let t = 0; t <= DURATION + 1; t += 0.1) {
    const { at, focus, part } = shot(s, t)
    assert.ok(at >= previous && at <= s.end)
    assert.ok(!focus || focus.created <= at)
    assert.ok(part >= 0 && part < chapters.length - 1)
    previous = at
  }
  assert.equal(shot(s, DURATION).focus, undefined)
})

test('empty profiles and years before first activity have a quiet recap', () => {
  for (const p of [demo(0), demo(1)]) {
    const s = summarize(p, 2020)
    assert.equal(s.worlds, 0)
    assert.equal(s.total, 0)
    assert.equal(s.feature, undefined)
    assert.equal(s.streak.length, 0)
    assert.equal(s.activity.length, 366)
    assert.ok(chapters.every((t) => !shot(s, t).focus))
  }
})
