import { hash, random, type Profile, type Repo } from '../model'
import type { Get } from '../data'

export type CityOptions = { profile: Profile; repo: Repo; get: Get; signal: AbortSignal }
export type CityFile = {
  path: string
  directory: string
  lines: number
  bytes: number
  estimated: boolean
  created: number
  deleted: number
  changes: { at: number; lines: number; sha: string; estimated?: boolean }[]
  url: string
}
export type City = {
  files: CityFile[]
  issues: { number: number; at: number; closed: number; url: string }[]
  dependencies: string[]
  gaps: string[]
  asOf: number
  mode: 'snapshot' | 'live' | 'demo' | 'fallback'
}

// Each file has an ordered list of changes. A negative line count denotes removal.
// The optional third field marks byte-based estimates for incomplete live surveys.
export type Delta = [index: number, lines: number, estimated?: 1]
export type Survey = {
  schema: 1
  login: string
  name: string
  asOf: number
  commits: [at: number, sha: string][]
  files: [path: string, bytes: number, changes: Delta[]][]
  issues: [number: number, at: number, closed: number][]
  gaps: string[]
}
export const MAX_FILES = 400
export const isSha = (id: string) => /^[\da-f]{40}$/i.test(id)
export function eligible(path: string) {
  if (
    typeof path !== 'string' ||
    !path ||
    path.startsWith('/') ||
    path.includes('//') ||
    (/\.mdx?$/i.test(path) && !/(?:^|\/)README\.md$/i.test(path) && !/(^|\/)docs?\//i.test(path)) ||
    path.length > 200 ||
    /[^a-zA-Z0-9._+() @\/-]/.test(path) ||
    /(^|\/)(?:\.|obj|private|personal|node_modules|vendors?|dist|build|target|generated|coverage|cache|fixtures?|migrations|out|assets\/vendor)(?:\/|$|\.)/i.test(
      path,
    ) ||
    /(?:^|\/)\./.test(path) ||
    /(?:private[-_]?key|provisioning|secrets?|credentials?|\.min\.|password|keystore|\.pem|access[-_]?token|config\.local|env\.local|@)/i.test(
      path,
    )
  )
    return false
  return /(?:^|\/)(?:Makefile|Dockerfile|CMakeLists\.txt|README(?:\.md|\.rst)?)$|\.(?:[cm]?[jt]sx?|swift|php|py|rb|kt|kts|java|dart|scala|sh|rs|go|lua|cs|fs|vb|[ch](?:pp|xx)?|m|mm|zig|hs|jl|r|pl|asm|html?|css|less|scss|sass|vue|svelte|astro|jsx|tsx|gd|glsl|wgsl|exs?|clj|erl|sol|hx|ipynb|toml|gradle|md|mdx)$/i.test(
    path,
  )
}

export function lineCount(bytes: Uint8Array) {
  if (!bytes.length) return 0
  let lines = bytes[bytes.length - 1] === 10 ? 0 : 1
  for (const byte of bytes) {
    if (byte === 0) return -1
    if (byte === 10) lines++
  }
  return lines
}

export function issueRows(data: unknown, asOf: number): Survey['issues'] {
  if (!Array.isArray(data)) throw new Error('Missing issue history')
  return data.flatMap((item): Survey['issues'] => {
    const at = Date.parse(item.created_at)
    if (
      item.pull_request ||
      !Number.isSafeInteger(item.number) ||
      !Number.isFinite(at) ||
      at > asOf
    )
      return []
    const closed = Date.parse(item.closed_at)
    return [[item.number, at, closed <= asOf ? closed : 0]]
  })
}

export function project(survey: Survey, mode: City['mode'], dependencies: string[]): City {
  const root =
    mode === 'demo' || mode === 'fallback'
      ? ''
      : 'https://github.com/' +
        encodeURIComponent(survey.login) +
        '/' +
        encodeURIComponent(survey.name)
  const files: CityFile[] = []
  for (const [path, bytes, changes] of survey.files) {
    if (!eligible(path)) continue
    const parts = path.split('/')
    const directory = parts.slice(0, -1).join('/') || 'Root'
    const suffix = parts.map(encodeURIComponent).join('/')
    let file: CityFile | undefined
    for (const [i, lines, est] of changes) {
      const [at, sha] = survey.commits[i]
      if (!Number.isFinite(at) || (!isSha(sha) && mode !== 'demo')) continue
      if (lines < 0) {
        if (file) file.deleted = at
        file = undefined
        continue
      }
      if (!file) {
        file = {
          path,
          directory,
          bytes,
          lines,
          estimated: false,
          created: at,
          deleted: 0,
          changes: [],
          url: '',
        }
        files.push(file)
      }
      file.changes.push({ at, sha, lines, estimated: !!est })
      file.lines = lines
      file.estimated = !!est
      file.url = root ? root + '/blob/' + sha + '/' + suffix : ''
    }
  }
  // Preserve tall historical landmarks even after their demolition.
  files.sort((a, b) => b.lines - a.lines || a.path.localeCompare(b.path))
  const issues = survey.issues.map(([number, at, closed]) => ({
    number,
    at,
    closed,
    url: root ? root + '/issues/' + number : '',
  }))
  return { files, issues, dependencies, gaps: [...survey.gaps], asOf: survey.asOf, mode }
}

export function fileAt(file: CityFile, at: number) {
  if (at < file.created || (file.deleted && at >= file.deleted)) return
  let lo = 0,
    hi = file.changes.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (file.changes[mid].at <= at) lo = mid + 1
    else hi = mid
  }
  const state = file.changes[lo - 1]
  if (!state) return
  return { ...state, url: file.url.replace(/\/blob\/[a-f0-9]{40}\//i, '/blob/' + state.sha + '/') }
}

export function demoSurvey(repo: Repo, profile: Profile): Survey {
  const randomUnit = random(hash(repo.name))
  const commits: Survey['commits'] = repo.history?.commits.map((c) => [c.date, c.sha]) ?? []
  if (!commits.length) commits.push([repo.created, 'demo'])
  const districts = [
    'Kernel',
    'Charts',
    'Relay',
    'Graphics',
    'Navigation',
    'Climate',
    'Storage',
    'Signals',
  ]
  const modules = [
    'Orbit',
    'Bridge',
    'Horizon',
    'Cache',
    'Gateway',
    'Sensor',
    'Atlas',
    'Vector',
    'Router',
    'Filter',
    'SensorHub',
    'Wave',
  ]
  const files: Survey['files'] = []
  for (const directory of districts) {
    for (const name of modules) {
      const path = directory + '/' + name + '.ts'
      const created = Math.floor(randomUnit() * commits.length * 0.72)
      const n = 20 + Math.floor(randomUnit() ** 2 * 810)
      const changes: Delta[] = [[created, n]]
      const next = Math.floor((commits.length - 1 - created) * randomUnit()) + created
      if (next > created)
        changes.push([next, randomUnit() < 0.09 ? -1 : n + Math.floor(randomUnit() * 230)])
      files.push([path, n * 40, changes])
    }
  }
  const issues: Survey['issues'] = [1, 2, 3, 4].map((number) => [
    number,
    commits[Math.floor((commits.length * number) / 5)][0],
    0,
  ])
  return {
    schema: 1,
    login: profile.login,
    name: repo.name,
    asOf: profile.asOf,
    commits,
    files,
    issues,
    gaps: ['Fictional offline city'],
  }
}
