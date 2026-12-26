import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo } from '../src/demo'
import { activityLog, eventScale } from '../src/events'
import { subject } from '../src/subject'

test('commit previews discard the body, suppress sensitive lines and clip by code point', () => {
  assert.equal(subject('  Repair\t lights\r\n\nprivate body'), 'Repair lights')
  assert.equal(subject('Launch 🚀'.repeat(35))?.endsWith('…'), true)
  assert.equal(Array.from(subject('🌍'.repeat(170))!).length, 140)
  for (const sample of [
    null,
    '',
    '\nBody',
    'Visit https://example.com',
    'user@' + 'example.com',
    'token = example',
    '/home/example/file',
    'sk-' + 'a'.repeat(13),
  ]) {
    assert.equal(subject(sample), undefined)
  }
})
test('the activity log preserves imported dates, GitHub links, ties and the coverage cutoff', () => {
  const r = demo(1).repos[0]
  r.created = 100
  r.history!.commits = [
    { sha: 'abcd123456', author: '', date: 25 },
    { sha: 'b', author: 'orbit', date: 202, subject: 'Update harbor' },
  ]
  r.history!.pulls = [
    { at: 101, number: 4, closed: 202, merged: true },
    { at: 250, number: 5, closed: 280, merged: false },
  ]
  r.history!.releases = [
    { at: 203, tag: 'test/a' },
    { at: 310, tag: 'outside' },
  ]
  const log = activityLog(r, 300)
  assert.deepEqual(
    log.map((e) => e.kind),
    ['commit', 'open', 'merge', 'commit', 'release', 'open', 'close'],
  )
  assert.deepEqual(
    log.map((e) => e.at),
    [100, 101, 202, 202, 203, 250, 280],
  )
  assert.equal(log[0].date, 25)
  assert.equal(log[0].title, 'Commit abcd123')
  assert.equal(log[2].path, '/pull/4')
  assert.equal(log[4].path, '/releases/tag/test%2Fa')
  const scale = eventScale(log, 100, 300)
  assert.equal(scale.current(202), 3)
  assert.equal(scale.current(99), -1)
  assert.equal(scale.current(260), 5)
  assert.deepEqual(scale.ticks, [100, 101, 202, 203, 250, 280, 300])
  for (const t of scale.ticks) assert.equal(scale.snap(scale.position(t)), t)
  assert.equal(scale.snap(0.5), 203)
  assert.equal(scale.position(150) > scale.position(101), true)
})
test('unavailable history and a single instant have safe timeline endpoints', () => {
  const r = demo(1).repos[0]
  r.history = undefined
  assert.deepEqual(activityLog(r, r.created), [])
  const scale = eventScale([], r.created, r.created)
  assert.equal(scale.position(r.created), 1)
  assert.equal(scale.snap(0), r.created)
  assert.equal(scale.current(r.created), -1)
})
