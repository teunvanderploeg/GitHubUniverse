// Rebuild source-file surveys from public, pinned default-branch history.
// Never check out a tree. Fetch only text source blobs to count lines, then discard them.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME, order, type Profile, type Repo } from '../src/model'
import {
  eligible,
  isSha,
  issueRows,
  lineCount,
  MAX_FILES,
  type Survey,
  type Delta,
} from '../src/citydata/model'

const profile = JSON.parse(readFileSync('public/data/' + HOME + '.json', 'utf8')) as Profile
if (profile.mode !== 'snapshot' || profile.login !== HOME)
  throw new Error('Use a verified starter snapshot')
const target = 'public/cities'
mkdirSync(target, { recursive: true })
const gh = (path: string, ...args: string[]) =>
  JSON.parse(
    execFileSync('gh', ['api', ...args, path], { maxBuffer: 24_000_000, encoding: 'utf8' }),
  )
const publicRepos = new Set<string>(
  gh('users/' + HOME + '/repos?type=owner&per_page=100', '--paginate', '--slurp')
    .flat()
    .filter((r: any) => r.private === false && r.visibility === 'public' && r.owner.login === HOME)
    .map((r: any) => r.name),
)
const names = process.argv.slice(2)
type Tree = Map<string, string>
function survey(repo: Repo, cwd: string): Survey {
  const git = (args: string[], input = '') =>
    execFileSync('git', ['-c', 'credential.helper=', '-c', 'core.hooksPath=/dev/null', ...args], {
      cwd,
      input,
      maxBuffer: 40_000_000,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
      },
    })
  const id = repo.history?.commits.at(-1)?.sha
  if (!id || !isSha(id)) throw new Error('No pinned revision')
  const base = 'repos/' + HOME + '/' + repo.name + '/'
  const gaps: string[] = []
  const result: Survey = {
    schema: 1,
    login: HOME,
    name: repo.name,
    asOf: profile.asOf,
    commits: [],
    files: [],
    issues: [],
    gaps,
  }
  git(['init', '-q', '--bare'])
  git(['remote', 'add', 'origin', 'https://github.com/' + HOME + '/' + repo.name + '.git'])
  git([
    'fetch',
    '--quiet',
    '--filter=blob:none',
    '--no-tags',
    '--no-recurse-submodules',
    'origin',
    id,
  ])
  const revs = git(['rev-list', '--first-parent', '--reverse', '--timestamp', id])
    .toString()
    .trim()
    .split('\n')
  if (revs.length > 300) gaps.push('Latest 300 first-parent revisions')
  const trees: Tree[] = []
  let last = repo.created
  const frequency = new Map<string, number>()
  for (const row of revs.slice(-300)) {
    const [ts, sha] = row.split(' ')
    const at = Math.max(Number(ts) * 1000, last)
    if (!isSha(sha) || at > profile.asOf) continue
    last = at
    result.commits.push([at, sha])
    const tree: Tree = new Map()
    const files = git(['--no-lazy-fetch', 'ls-tree', '-rz', sha]).toString().split('\0')
    for (const entry of files) {
      const cut = entry.indexOf('\t')
      const meta = entry.slice(0, cut),
        path = entry.slice(cut + 1)
      if (!path || !eligible(path) || !/^100(?:644|755) blob /.test(meta)) continue
      const blob = meta.split(' ')[2]
      if (!isSha(blob)) continue
      tree.set(path, blob)
      frequency.set(path, (frequency.get(path) ?? 0) + 1)
    }
    trees.push(tree)
  }
  if (frequency.size > MAX_FILES) gaps.push('Most persistent ' + MAX_FILES + ' eligible file paths')
  const paths = [...frequency]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, MAX_FILES)
    .map(([p]) => p)
  const ids = new Set<string>()
  for (const tree of trees)
    for (const path of paths) {
      const sha = tree.get(path)
      if (sha) ids.add(sha)
    }
  const blobs = [...ids]
  const measured = new Map<string, { lines: number; bytes: number }>()
  for (let i = 0; i < blobs.length; i += 100) {
    const group = blobs.slice(i, i + 100)
    const input = group.join('\n') + '\n'
    git(
      [
        'fetch',
        '--quiet',
        '--no-tags',
        '--no-recurse-submodules',
        '--no-write-fetch-head',
        '--stdin',
        'origin',
      ],
      input,
    )
    const sizes = git(['--no-lazy-fetch', 'cat-file', '--batch-check'], input)
      .toString()
      .trim()
      .split('\n')
    const visible = sizes
      .filter((row) => Number(row.split(' ')[2]) < 320000)
      .map((row) => row.split(' ')[0])
    if (visible.length < group.length && !gaps.includes('Files above 320 kB omitted'))
      gaps.push('Files above 320 kB omitted')
    if (!visible.length) continue
    const bytes = git(['--no-lazy-fetch', 'cat-file', '--batch'], visible.join('\n') + '\n')
    let cursor = 0
    for (const key of visible) {
      const end = bytes.indexOf(10, cursor)
      const [sha, kind, size] = bytes.toString('utf8', cursor, end).split(' ')
      if (sha !== key || kind !== 'blob') throw new Error('Unexpected object')
      const body = bytes.subarray(end + 1, end + 1 + Number(size))
      const lines = lineCount(body)
      if (lines >= 0) measured.set(key, { lines, bytes: body.length })
      cursor = end + Number(size) + 2
    }
  }
  for (const path of paths) {
    const changes: Delta[] = []
    let previous = '',
      bytes = 0
    for (const [index, tree] of trees.entries()) {
      const sha = tree.get(path) ?? ''
      if (sha === previous) continue
      const info = measured.get(sha)
      if (info) {
        changes.push([index, info.lines])
        bytes = info.bytes
      } else if (previous && measured.has(previous)) changes.push([index, -1])
      previous = sha
    }
    if (changes.length) result.files.push([path, bytes, changes])
  }
  try {
    const rows = gh(base + 'issues?state=all&per_page=100')
    result.issues = issueRows(rows, profile.asOf)
    if (rows.length === 100) gaps.push('First page of issues')
  } catch {
    gaps.push('Issue survey unavailable')
  }
  return result
}
for (const repo of order(profile.repos)) {
  if (
    (names.length && !names.includes(repo.name)) ||
    !publicRepos.has(repo.name) ||
    !/^[-\w.]+$/.test(repo.name)
  )
    continue
  const cwd = mkdtempSync(join(tmpdir(), 'universe-city-'))
  try {
    const data = survey(repo, cwd)
    const raw = JSON.stringify(data) + '\n'
    writeFileSync(join(target, repo.name + '.json'), raw)
    console.log(
      repo.name,
      data.commits.length,
      'commits',
      data.files.length,
      'files',
      data.issues.length,
      'issues',
      raw.length,
      'bytes',
      ...data.gaps,
    )
  } catch (error) {
    console.error(repo.name, 'survey failed', String(error).split('\n')[0])
    process.exitCode = 1
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
