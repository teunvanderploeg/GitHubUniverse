import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  activity,
  countAt,
  DAY,
  histogram,
  order,
  replayClock,
  routes,
  startOf,
  validLogin,
  type Profile,
} from '../src/model'
import { demo } from '../src/demo'
import { readFileSync } from 'node:fs'
import { position, orbitSchedule } from '../src/layout'

test('snapshot fields contain only public projected metadata', () => {
  const raw = readFileSync('public/data/teunvanderploeg.json', 'utf8')
  const p = JSON.parse(raw) as Profile
  assert.equal(p.mode, 'snapshot')
  assert.ok(p.repos.length > 0)
  assert.doesNotMatch(raw, /"(email|token|message|avatar_url|private|access_token|node_id)"\s*:/)
  for (const r of p.repos) {
    assert.ok(r.history)
    let prev = 0
    for (const c of r.history.commits) {
      assert.deepEqual(
        Object.keys(c).sort(),
        c.subject ? ['author', 'date', 'sha', 'subject'] : ['author', 'date', 'sha'],
      )
      if (c.subject) {
        assert.doesNotMatch(c.subject, /[\r\n]/)
        assert.ok(Array.from(c.subject).length <= 140)
      }
      assert.match(c.sha, /^[0-9a-f]{40}$/)
      assert.ok(c.date >= prev)
      prev = c.date
    }
  }
})
test('input does not allow paths or ambiguous hosts', () => {
  for (const a of ['a', 'user-name', 'x'.repeat(39)]) assert.equal(validLogin(a), true)
  for (const a of ['', '-root', 'a-', 'a/b', 'foo.com', '@name', 'x'.repeat(40)])
    assert.equal(validLogin(a), false)
})
test('chronological counts include ties and age starts at the last observation', () => {
  const r = demo(1).repos[0],
    h = r.history!
  const t = h.commits[1].date
  h.commits[0].date = t
  assert.equal(countAt(r, t - 1), 0)
  assert.equal(countAt(r, t), 2)
  assert.equal(activity(r, r.pushed + 364 * DAY).dormant, false)
  assert.equal(activity(r, r.pushed + 366 * DAY).dormant, true)
})
test('catalog bounds and bins account for imported commits and empty maps', () => {
  const p = demo(3)
  p.repos[0].history!.commits[0].date = 1
  const list = histogram(p, 78)
  assert.equal(
    list.reduce((a, b) => a + b),
    p.repos.reduce((n, r) => n + 1 + r.history!.commits.length, 0),
  )
  const empty = demo(0)
  assert.equal(startOf(empty), empty.asOf)
  assert.equal(histogram(empty, 5).join(''), '00000')
})
test('event playback highlights bursts, keeps time monotonic and reaches the endpoint', () => {
  const p = demo(1),
    r = p.repos[0]
  const clock = replayClock(r, r.created, p.asOf)
  assert.equal(clock(0), r.created)
  assert.equal(clock(1), p.asOf)
  for (let i = 0; i < 100; i++) assert.ok(clock(i / 100) <= clock((i + 1) / 100))
})
test('a thousand repositories have stable positions and only shared package routes', () => {
  const p = demo(1000)
  const sorted = order(p.repos)
  assert.equal(new Set(sorted).size, 1000)
  assert.equal(routes(sorted).length, 996)
  for (const [i, r] of sorted.entries()) {
    assert.deepEqual(position(r, i), position(r, i))
    assert.ok(Number.isFinite(position(r, i, true).y))
  }
})

test('orbit schedule fills every available inner seat without collisions at every birth', () => {
  const sorted = order(demo(80).repos)
  sorted.forEach((r, i) => (r.created += i))
  const seat = orbitSchedule(sorted)
  let before = new Map()
  for (const { created } of [...sorted].sort((a, b) => a.created - b.created)) {
    const current = sorted.filter((r) => r.created <= created)
    const slots = new Set(current.map((r) => seat(r, created)))
    assert.equal(slots.size, current.length)
    for (let i = 0; i < Math.min(12, current.length); i++) assert.ok(slots.has(i))
    assert.ok(
      current.filter((r) => before.has(r) && before.get(r) !== seat(r, created)).length <= 1,
    )
    before = new Map(current.map((r) => [r, seat(r, created)]))
  }
})
