import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { demo } from '../src/demo'
import { HOME, type Profile } from '../src/model'
import { Quota, type Get } from '../src/data'
import { loadCity, fileAt } from '../src/citydata'
import {
  eligible,
  isSha,
  issueRows,
  lineCount,
  project,
  MAX_FILES,
  type Survey,
} from '../src/citydata/model'
import { processCity } from '../src/citydata/process'
import { reconstruct, type Sample } from '../src/citydata/live'

const sha = (digit: string) => digit.repeat(40)
const signal = new AbortController().signal
const unused: Get = async () => assert.fail('Unexpected API request')
const text = (s: string) => new TextEncoder().encode(s)

test('physical line counts include an unterminated line, ignore trailing LF and reject binary data', () => {
  assert.equal(lineCount(text('')), 0)
  assert.equal(lineCount(text('café\r\n\r\nb')), 3)
  assert.equal(lineCount(text('\n\n')), 2)
  assert.equal(lineCount(text('a\0b')), -1)
})
test('source projection rejects hidden, sensitive, third-party and non-source paths', () => {
  for (const path of [
    '.env',
    'dist/map.ts',
    'node_modules/one/index.js',
    'keys/private-key.ts',
    'docs/credentials.md',
    'private/models/info.php',
    'users/a@b.dev.ts',
    'build/main.cpp',
    'index.min.js',
    'photo.png',
    '../outside.ts',
    '/root.ts',
    'secrets.py',
    'a//b.ts',
    'x\ty.ts',
  ]) {
    assert.equal(eligible(path), false, path)
  }
  assert.ok(eligible('Sources/App/Screen Capture.swift'))
})
test('issue survey stores only issue numbers and dates, respecting the observation cutoff', () => {
  const created_at = '2025-01-01',
    at = Date.parse(created_at)
  const base = {
    number: 1,
    created_at,
    title: 'omitted',
    body: 'omitted',
    user: { login: 'omitted' },
  }
  assert.deepEqual(
    issueRows(
      [
        base,
        { ...base, pull_request: {} },
        { ...base, number: 2, created_at: '2025-02-01' },
        { ...base, number: 3, closed_at: '2025-02-01' },
        { ...base, number: 4, closed_at: '2025-01-02' },
      ],
      at + 86400000,
    ),
    [
      [1, at, 0],
      [3, at, 0],
      [4, at, at + 86400000],
    ],
  )
})

test('historical links follow changes, deletion and re-creation of the same path', () => {
  const survey: Survey = {
    schema: 1,
    login: 'Lab',
    name: 'Orbit',
    asOf: 50,
    commits: [
      [10, sha('a')],
      [20, sha('b')],
      [30, sha('c')],
      [40, sha('d')],
    ],
    files: [
      [
        'src/New File.ts',
        23,
        [
          [0, 1, 1],
          [1, 8],
          [2, -1],
          [3, 4],
        ],
      ],
    ],
    issues: [],
    gaps: [],
  }
  const { files } = project(survey, 'snapshot', [])
  assert.equal(files.length, 2)
  const [first, second] = files
  assert.equal(first.directory, 'src')
  assert.equal(fileAt(first, 9), undefined)
  assert.equal(
    fileAt(first, 10)?.url,
    'https://github.com/Lab/Orbit/blob/' + sha('a') + '/src/New%20File.ts',
  )
  assert.equal(fileAt(first, 15)?.estimated, true)
  assert.equal(fileAt(first, 20)?.lines, 8)
  assert.equal(fileAt(first, 25)?.estimated, false)
  assert.equal(fileAt(first, 25)?.sha, sha('b'))
  assert.equal(fileAt(first, 30), undefined)
  assert.equal(fileAt(second, 39), undefined)
  assert.equal(fileAt(second, 40)?.lines, 4)
})

test('starter cities are pinned, bounded, projected metadata from the matching public catalog', () => {
  const profile: Profile = JSON.parse(readFileSync('public/data/' + HOME + '.json', 'utf8'))
  const names = readdirSync('public/cities').filter((n) => n.endsWith('.json'))
  for (const repo of ['PloegShot', 'BureauProfiel', 'uva-opencode', 'Prompt2Scroll'])
    assert.ok(names.includes(repo + '.json'))
  for (const name of names) {
    const source = readFileSync('public/cities/' + name, 'utf8')
    const data: Survey = JSON.parse(source)
    const repo = profile.repos.find((r) => r.name === data.name)
    assert.ok(repo)
    assert.equal(name, data.name + '.json')
    assert.deepEqual(Object.keys(data).sort(), [
      'asOf',
      'commits',
      'files',
      'gaps',
      'issues',
      'login',
      'name',
      'schema',
    ])
    assert.equal(data.asOf, profile.asOf)
    assert.equal(data.commits.at(-1)?.[1], repo.history?.commits.at(-1)?.sha)
    assert.ok(data.commits.length <= 300 && data.files.length <= MAX_FILES)
    data.commits.forEach(([at, id], i) => {
      assert.ok(isSha(id) && at <= data.asOf && at >= (data.commits[i - 1]?.[0] ?? repo.created))
    })
    for (const [path, size, changes] of data.files) {
      assert.ok(eligible(path), path)
      assert.ok(Number.isInteger(size) && size >= 0)
      for (const row of changes) {
        assert.ok(
          row.length === 2 && data.commits[row[0]] && Number.isInteger(row[1]) && row[1] >= -1,
        )
      }
    }
    for (const row of data.issues) assert.ok(row.length === 3 && row.every(Number.isSafeInteger))
    const result = processCity({
      mode: 'snapshot',
      login: HOME,
      name: repo.name,
      source,
      dependencies: [],
    })
    assert.equal(result.mode, 'snapshot')
    assert.ok(result.files.every((f) => !f.estimated))
  }
})

test('offline demo has fictional lots, no outbound links and no HTTP requests', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', unused)
  const profile = demo(1)
  const city = await loadCity({ profile, repo: profile.repos[0], get: unused, signal })
  assert.equal(city.mode, 'demo')
  assert.ok(city.files.length && city.files.every((f) => !f.url))
  assert.ok(city.issues.length && city.issues.every((i) => !i.url))
  assert.equal(fetch.mock.callCount(), 0)
})

function live(name: string) {
  const profile = demo(1)
  profile.mode = 'live'
  const repo = profile.repos[0]
  repo.name = name
  repo.history!.commits = ['a', 'b', 'c'].map((digit, i) => ({
    sha: sha(digit),
    date: repo.created + i,
    author: '',
  }))
  repo.history!.dependencies = [{ name: 'atlas', file: 'package.json' }]
  return { profile, repo, signal }
}

test('live surveys use bounded public reads, measure available blobs and cache the projection', async (t) => {
  const options = live('Live')
  const raw = 'hello\nworld\n'
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(raw))
  const paths: string[] = []
  const get: Get = async (path) => {
    paths.push(path)
    if (path.includes('issues?'))
      return { data: [{ number: 42, created_at: '2026-01-01' }], next: true }
    const current = path.includes(sha('c'))
    const tree = [
      {
        type: 'blob',
        path: 'src/main.ts',
        size: current ? raw.length : 105,
        sha: current ? sha('d') : sha('e'),
      },
      { type: 'blob', path: 'src/large.ts', size: 84000, sha: sha('f') },
      { type: 'blob', path: 'src/secret.ts', size: 123, sha: sha('1') },
      { type: 'blob', mode: '120000', path: 'src/link.ts', size: 123, sha: sha('2') },
    ]
    return { data: { tree }, next: false }
  }
  const city = await loadCity({ ...options, get })
  assert.equal(city.mode, 'live')
  assert.deepEqual(city.dependencies, ['atlas'])
  assert.deepEqual(
    city.issues.map((i) => i.number),
    [42],
  )
  assert.equal(city.files.length, 2)
  assert.ok(city.gaps.includes('First page of issues'))
  const file = city.files.find((f) => f.path === 'src/main.ts')!
  assert.equal(file.lines, 2)
  assert.equal(file.estimated, false)
  assert.equal(fileAt(file, options.repo.created)?.estimated, true)
  assert.equal(city.files.find((f) => f.path === 'src/large.ts')?.lines, 2000)
  assert.equal(await loadCity({ ...options, get }), city)
  assert.equal(paths.length, 4)
  assert.equal(fetch.mock.callCount(), 1)
  const [url, init] = fetch.mock.calls[0].arguments
  assert.equal(
    url,
    'https://raw.githubusercontent.com/orbital-lab/Live/' + sha('c') + '/src/main.ts',
  )
  assert.equal(init?.credentials, 'omit')
})

test('quota after a successful tree preserves available data and skips further API calls', async () => {
  let requests = 0
  const get: Get = async () => {
    if (++requests > 1) throw new Quota()
    return {
      data: { tree: [{ type: 'blob', path: 'one.ts', size: 84000, sha: sha('9') }] },
      next: false,
    }
  }
  const city = await loadCity({ ...live('Limited'), get })
  assert.equal(city.files.length, 1)
  assert.ok(city.gaps.includes('Issue survey unavailable'))
  assert.equal(requests, 2)
})

test('truncated trees do not imply deletion and large trees are bounded', () => {
  const files = Array.from({ length: MAX_FILES + 10 }, (_, i) => ({
    path: 'src/file' + i + '.ts',
    size: 100 + i,
    sha: sha('1'),
  }))
  const sample: Sample = {
    schema: 1,
    login: 'Lab',
    name: 'Orbit',
    asOf: 10,
    trees: [
      { at: 1, sha: sha('a'), files, truncated: false },
      { at: 2, sha: sha('b'), files: [], truncated: true },
    ],
    measured: new Map(),
    issues: [],
    gaps: [],
  }
  const data = reconstruct(sample)
  assert.equal(data.files.length, MAX_FILES)
  assert.ok(data.gaps.includes('Partial GitHub tree'))
  assert.ok(project(data, 'live', []).files.every((f) => f.deleted === 0))
  assert.deepEqual(sample.gaps, [])
})

test('empty or unavailable surveys fall back, cancellation propagates', async () => {
  const empty = await loadCity({
    ...live('Empty'),
    get: async () => ({ data: { tree: [] }, next: false }),
  })
  assert.equal(empty.mode, 'fallback')
  const offline = await loadCity({
    ...live('Offline'),
    get: async () => {
      throw new Quota()
    },
  })
  assert.equal(offline.mode, 'fallback')
  assert.deepEqual(offline.files, [])
  await assert.rejects(
    loadCity({ ...live('Cancelled'), get: unused, signal: AbortSignal.abort() }),
    { name: 'AbortError' },
  )
})

test('raw fetches cap total advertised bytes and stop an oversized response midstream', async (t) => {
  let cancelled = 0
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(50001))
          },
          cancel() {
            cancelled++
          },
        }),
      ),
  )
  const tree = Array.from({ length: 10 }, (_, i) => ({
    type: 'blob',
    path: 'module' + i + '.ts',
    size: 50000,
    sha: sha(String(i)),
  }))
  const get: Get = async (path) => ({ data: path.includes('issues?') ? [] : { tree }, next: false })
  const city = await loadCity({ ...live('Oversize'), get })
  assert.equal(fetch.mock.callCount(), 4)
  assert.equal(cancelled, 4)
  assert.equal(city.files.length, 10)
  assert.ok(city.files.every((f) => f.estimated))
})
