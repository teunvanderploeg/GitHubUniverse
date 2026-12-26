import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Missing, Quota, type Get } from '../src/data'
import { demo } from '../src/demo'
import { HOME, type Profile } from '../src/model'
import { connections, matches, provenance, surveyPublic, type Survey } from '../src/network/graph'
import { liveReader, projectEvent, watchLive } from '../src/network/live'

function profile(total = 1): Profile {
  const p = demo(total)
  p.login = 'Atlas'
  p.mode = 'live'
  return p
}
const signal = new AbortController().signal

test('shared contributors need both accounts on the same original, excluding inherited fork authors', () => {
  const p = profile(3)
  const [original, other, fork] = p.repos
  for (const [repo, authors] of [
    [original, ['Atlas', 'Rhea', 'rhea', '', 'renovate[bot]']],
    [other, ['Neo']],
    [fork, ['atlas', 'Luna', 'Rhea']],
  ] as const) {
    repo.history!.commits = authors.map((author, i) => ({ author, date: i, sha: 'a' + i }))
  }
  fork.fork = true
  const chart = connections(p)
  assert.equal(chart.length, 3)
  const rhea = chart[0]
  assert.equal(rhea.login, 'Rhea')
  assert.equal(provenance(rhea), 'Shared history')
  assert.equal(rhea.contributions[0].count, 2)
  assert.equal(rhea.contributions[0].sha, 'a2')
  assert.ok(matches(rhea, 'Forks', fork.name))
  assert.ok(matches(rhea, 'Contributors', ' @RHEA '))
  const luna = chart.find((n) => n.login === 'Luna')!
  assert.equal(provenance(luna), 'Author in a fork')
  assert.ok(!matches(luna, 'Contributors'))
  assert.equal(provenance(chart.find((n) => n.login === 'Neo')!), 'Commit author')
  assert.deepEqual(connections(profile(0)), [])
})

test('the starter chart includes public organization and fork links without a live lookup', async () => {
  const p: Profile = JSON.parse(await readFile('public/data/' + HOME + '.json', 'utf8'))
  const s: Survey = JSON.parse(await readFile('public/network/' + HOME + '.json', 'utf8'))
  assert.equal(s.login, p.login)
  assert.ok(!s.limited && s.branches.length > 0)
  assert.ok(s.branches.some((b) => b.direction === 'parent'))
  assert.ok(s.branches.some((b) => b.direction === 'child'))
  const chart = connections(p, s)
  assert.ok(chart.some((n) => matches(n, 'Organizations') && matches(n, 'Forks')))
  assert.ok(chart.some((n) => provenance(n) === 'Shared history'))
  assert.equal(
    connections(profile(), s).some((n) => n.branches.length > 0),
    false,
  )
  for (const b of s.branches) {
    assert.deepEqual(Object.keys(b).sort(), [
      'direction',
      'organization',
      'owner',
      'project',
      'repo',
    ])
    assert.ok(p.repos.some((r) => r.name === b.repo))
  }
})

test('a live survey caps GitHub calls, marks partial coverage and projects public fields only', async () => {
  const p = profile(7)
  const calls: string[] = []
  for (const r of p.repos) r.fork = true
  const rows = p.repos.map((r) => ({
    name: r.name,
    owner: { login: p.login },
    fork: true,
    private: false,
    visibility: 'public',
    forks_count: 1,
  }))
  const get: Get = async (path) => {
    calls.push(path)
    if (path === 'users/Atlas') return { data: { type: 'User' }, next: false }
    if (path.includes('/orgs?'))
      return { data: [{ login: 'Space', email: 'omitted' }, { login: '../invalid' }], next: true }
    if (path.includes('/repos?')) return { data: rows, next: false }
    if (path.includes('/forks?'))
      return {
        data: [
          { ...rows[0], owner: { login: 'Juno' } },
          { ...rows[0], owner: { login: 'Hidden' }, private: true },
          { ...rows[0], owner: { login: 'Internal' }, visibility: 'internal' },
        ],
        next: false,
      }
    const row = rows.find((r) => path.endsWith(r.name))!
    return {
      data: {
        ...row,
        parent: { ...row, owner: { type: 'Organization', login: 'Kepler' }, notes: 'omitted' },
      },
      next: false,
    }
  }
  const survey = await surveyPublic(p, get, signal)
  assert.equal(calls.length, 8)
  assert.ok(survey.limited)
  assert.deepEqual(survey.memberships, ['Space'])
  assert.equal(survey.branches.filter((b) => b.direction === 'parent').length, 3)
  assert.equal(survey.branches.filter((b) => b.direction === 'child').length, 2)
  assert.doesNotMatch(JSON.stringify(survey), /Hidden|Internal|omitted|invalid/)
  const chart = connections(p, survey)
  assert.equal(provenance(chart.find((n) => n.login === 'Space')!), 'Public organization')
  assert.equal(provenance(chart.find((n) => n.login === 'Kepler')!), 'Upstream organization')
})

test('organization survey uses public membership, keeps partial data and respects cancellation', async () => {
  const p = profile(0)
  const get: Get = async (path) => {
    if (path === 'users/Atlas') return { data: { type: 'Organization' }, next: false }
    if (path === 'orgs/Atlas/public_members?per_page=100')
      return { data: [{ login: 'Luna' }], next: false }
    throw new Missing()
  }
  const s = await surveyPublic(p, get, signal)
  assert.ok(s.organization && s.limited)
  assert.equal(provenance(connections(p, s)[0]), 'Public member')
  await assert.rejects(surveyPublic(demo(), get, signal), /Public profile/)
  await assert.rejects(surveyPublic(p, get, AbortSignal.abort()), { name: 'AbortError' })
  await assert.rejects(
    surveyPublic(
      p,
      async () => {
        throw new Quota()
      },
      signal,
    ),
    Quota,
  )
})

const push = {
  id: '1',
  public: true,
  type: 'PushEvent',
  repo: { name: 'atlas/Cinder' },
  created_at: '2026-03-14T12:06:26Z',
}
const closed = {
  ...push,
  id: '2',
  type: 'PullRequestEvent',
  payload: { action: 'closed', number: 9 },
}
test('live projection keeps only public, owned updates and never infers merges from closure', async () => {
  assert.equal((await projectEvent('Atlas', push))?.kind, 'push')
  for (const fields of [
    { public: false },
    { repo: { name: 'Other/Cinder' } },
    { created_at: '' },
    { repo: { name: 'Atlas/../Cinder' } },
  ]) {
    assert.equal(await projectEvent('Atlas', { ...push, ...fields }), undefined)
  }
  const release = { ...push, type: 'ReleaseEvent', payload: { action: 'published' } }
  assert.equal((await projectEvent('Atlas', release))?.kind, 'release')
  assert.equal(
    await projectEvent('Atlas', {
      ...release,
      payload: { action: 'published', release: { draft: true } },
    }),
    undefined,
  )
  assert.equal((await projectEvent('Atlas', closed))?.label, 'Pull request #9 closed')
  assert.equal(
    (
      await projectEvent('Atlas', closed, async (path) => {
        assert.equal(path, 'repos/Atlas/Cinder/pulls/9')
        return { data: { merged: true }, next: false }
      })
    )?.kind,
    'merge',
  )
  const merged = {
    ...closed,
    payload: { ...closed.payload, pull_request: { merged_at: '2026-03-14T12:06:26Z' } },
  }
  assert.equal((await projectEvent('Atlas', merged))?.kind, 'merge')
})

test('live reader uses a baseline, honors slower GitHub intervals and deduplicates delayed event IDs', async () => {
  const paths: string[] = []
  let rows: unknown[] = [push]
  const read = liveReader({
    profile: profile(),
    signal,
    get: async (path) => {
      paths.push(path)
      if (path === 'users/Atlas') return { data: { type: 'User' }, next: false }
      return { data: rows, next: true, pollSeconds: 420 }
    },
  })
  assert.deepEqual(await read(), { events: [], period: 420_000 })
  rows = [
    { ...push, id: '3', created_at: '2026-03-14T12:16:26Z' },
    push,
    { ...push, id: '2' },
    { ...push, id: '2' },
  ]
  const { events } = await read()
  assert.equal(events.length, 2)
  assert.ok(events[0].at < events[1].at)
  assert.deepEqual((await read()).events, [])
  assert.deepEqual(paths, [
    'users/Atlas',
    ...Array(3).fill('users/Atlas/events/public?per_page=100'),
  ])
})
test('polling an organization confirms at most one ambiguous merge, recovers after quota and aborts', async () => {
  let populated = false,
    confirmations = 0
  const controller = new AbortController()
  const read = liveReader({
    profile: profile(),
    signal: controller.signal,
    get: async (path) => {
      if (path === 'users/Atlas') return { data: { type: 'Organization' }, next: false }
      if (path.includes('/pulls/')) {
        if (!confirmations++) throw new Quota()
        return { data: { merged: true }, next: false }
      }
      assert.equal(path, 'orgs/Atlas/events?per_page=100')
      return {
        data: populated ? [{ ...closed, id: '3' }, closed, push] : [],
        next: false,
        pollSeconds: 30,
      }
    },
  })
  assert.equal((await read()).period, 180_000)
  populated = true
  await assert.rejects(read(), Quota)
  assert.deepEqual(
    (await read()).events.map((e) => e.kind),
    ['push', 'merge', 'pull'],
  )
  assert.equal(confirmations, 2)
  controller.abort()
  await assert.rejects(read(), { name: 'AbortError' })
})

test('offline demo never starts a live feed', () => {
  let status = ''
  watchLive({
    profile: demo(),
    signal,
    get: async () => assert.fail(),
    onEvent: () => assert.fail(),
    onStatus: (message) => (status = message),
  })
  assert.match(status, /offline demo/)
})

test('hidden tabs pause polling, visibility does not bypass the interval and abort removes listeners', async (t) => {
  const tab = Object.assign(new EventTarget(), { hidden: true })
  const controller = new AbortController()
  Object.defineProperty(globalThis, 'document', { configurable: true, value: tab })
  t.after(() => {
    controller.abort()
    Reflect.deleteProperty(globalThis, 'document')
  })
  let calls = 0
  const messages: string[] = []
  let resolveReady!: () => void
  const connected = new Promise<void>((resolve) => {
    resolveReady = resolve
  })
  const toggle = () => {
    tab.hidden = !tab.hidden
    tab.dispatchEvent(new Event('visibilitychange'))
  }
  watchLive({
    profile: profile(),
    signal: controller.signal,
    get: async () => ({ data: ++calls === 1 ? { type: 'User' } : [], next: false }),
    onEvent: () => assert.fail(),
    onStatus: (message) => {
      messages.push(message)
      if (message.includes('Watching')) resolveReady()
    },
  })
  assert.match(messages[0], /Paused/)
  assert.equal(calls, 0)
  toggle()
  await connected
  assert.equal(calls, 2)
  toggle()
  toggle()
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(calls, 2)
  controller.abort()
  const count = messages.length
  toggle()
  assert.equal(messages.length, count)
})
