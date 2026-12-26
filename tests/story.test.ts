import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itinerary } from '../src/story'
import { demo } from '../src/demo'
import { activity, startOf } from '../src/model'

test('tour follows dated evidence and visits a variety of real events', () => {
  const profile = demo()
  const stops = itinerary(profile)
  assert.equal(stops[0].at, startOf(profile))
  assert.equal(stops.at(-1)?.at, profile.asOf)
  assert.deepEqual(
    stops.map((x) => x.at),
    stops.map((x) => x.at).sort((a, b) => a - b),
  )
  assert.deepEqual(
    new Set(stops.map((s) => s.kind)),
    new Set(['birth', 'city', 'moon', 'settler', 'ruin', 'flight', 'present']),
  )
  for (const { repo, at, kind } of stops) {
    if (!repo) continue
    assert.ok(at >= repo.created)
    if (kind === 'flight') assert.ok(repo.history?.pulls.some((p) => p.at === at))
    if (kind === 'moon') assert.ok(repo.history?.releases.some((p) => p.at === at))
    if (kind === 'ruin') assert.ok(activity(repo, at).dormant)
  }
})
test('metadata and empty profiles never manufacture milestones', () => {
  assert.deepEqual(itinerary(demo(0)), [])
  const p = demo(1)
  delete p.repos[0].history
  assert.deepEqual(
    itinerary(p).map((s) => s.kind),
    ['birth', 'birth', 'present'],
  )
  p.repos[0].archived = true
  assert.equal(activity(p.repos[0], p.repos[0].pushed - 1).dormant, false)
  assert.equal(activity(p.repos[0], p.repos[0].pushed).dormant, true)
})
