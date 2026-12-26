import { test } from 'node:test'
import assert from 'node:assert/strict'
import { catalog, history, packages, pages, publicGet, Quota, type Get } from '../src/data'
import { demo } from '../src/demo'

const row = {
  id: 1,
  name: 'atlas',
  owner: { login: 'Atlas' },
  visibility: 'public',
  private: false,
  created_at: '2022-01-01',
  pushed_at: '2022-01-02',
  description: 'Public map',
  default_branch: 'main',
  secret: 'should not be copied',
}
test('pagination follows next links, deduplicates results and drops private data', async () => {
  const seen: string[] = []
  const get: Get = async (path) => {
    seen.push(path)
    return {
      data: [
        row,
        { ...row, private: true, id: 2 },
        { ...row, id: 3, visibility: 'internal' },
        { ...row, id: 4, owner: { login: 'someone' } },
      ],
      next: seen.length < 2,
    }
  }
  const p = await catalog('atlas', get)
  assert.equal(p.repos.length, 1)
  assert.equal(p.more, false)
  assert.equal(p.login, 'Atlas')
  assert.doesNotMatch(JSON.stringify(p), /should not be copied/)
  assert.match(seen[1], /per_page=100&page=2/)
})
test('bounded and interrupted histories are explicitly partial', async () => {
  const result = await pages(async () => ({ data: [1], next: true }), 'items', 2)
  assert.deepEqual(result, { rows: [1, 1], more: true })
  let page = 0
  const partial = await pages(
    async () => {
      if (page++) throw new Quota()
      return { data: [42], next: true }
    },
    'items',
    8,
  )
  assert.deepEqual(partial, { rows: [42], more: true })
  await assert.rejects(
    catalog('atlas', async () => {
      throw new Quota()
    }),
    Quota,
  )
})
test('commits sort by committer date, drafts are excluded and gaps are reported', async () => {
  const get: Get = async (path) => {
    if (path.includes('commits'))
      return {
        data: [2, 1].map((n) => ({
          sha: String(n),
          commit: {
            committer: { date: '2020-01-0' + n },
            message: 'Refine the orbit controls\n\nprivate email',
          },
        })),
        next: false,
      }
    if (path.includes('releases'))
      return {
        data: [
          { draft: true, published_at: '2020-01-02' },
          { tag_name: 'v2', published_at: '2020-01-03' },
        ],
        next: false,
      }
    throw new Quota()
  }
  const h = await history('atlas', { ...demo(1).repos[0], language: '' }, get)
  assert.deepEqual(
    h.commits.map((x) => x.sha),
    ['1', '2'],
  )
  assert.equal(h.commits[0].subject, 'Refine the orbit controls')
  assert.equal(h.releases.length, 1)
  assert.deepEqual(h.gaps, ['pull requests', 'languages'])
  assert.doesNotMatch(JSON.stringify(h), /private email/)
})
test('anonymous fetch stops after rate limit, including on partial pages', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async (_url: string, opt: RequestInit) => {
    assert.equal(opt.credentials, 'omit')
    assert.equal(opt.headers, undefined)
    return new Response('', {
      status: 429,
      headers: { 'x-ratelimit-remaining': '0', 'retry-after': '90' },
    })
  })
  let left = 60
  const get = publicGet(new AbortController().signal, (n) => (left = n))
  await assert.rejects(get('users/atlas/repos'), Quota)
  await assert.rejects(get('repos/atlas/map/commits'), Quota)
  assert.equal(mock.mock.callCount(), 1)
  assert.equal(left, 0)
})
test('manifest extraction only keeps package identifiers', () => {
  assert.deepEqual(
    packages(
      'package.json',
      JSON.stringify({
        scripts: { run: 'x' },
        dependencies: { '@org/lib': 'v1', '<script>': 'url' },
      }),
    ).map((d) => d.name),
    ['@org/lib'],
  )
  assert.deepEqual(
    packages('Cargo.toml', '[dependencies]\nserde = "1"\n[dev-dependencies]\nfoo = "2"').map(
      (d) => d.name,
    ),
    ['serde'],
  )
  assert.deepEqual(
    packages('requirements.txt', 'numpy==1.0\n# comment\nrequests>=2').map((d) => d.name),
    ['numpy', 'requests'],
  )
})
