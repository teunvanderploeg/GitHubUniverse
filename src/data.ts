import { validLogin, type Profile, type Repo, type History, type Dependency } from './model'
import { subject } from './subject'
export type Page = { data: any; next: boolean; pollSeconds?: number }
export type Get = (path: string) => Promise<Page>
export class Quota extends Error {}
export class Missing extends Error {}
export class Offline extends Error {}
export function publicGet(
  signal: AbortSignal,
  onQuota: (left: number, reset: number) => void,
): Get {
  let blocked = 0
  return async (path) => {
    if (Date.now() < blocked) throw new Quota()
    blocked = 0
    const res = await fetch('https://api.github.com/' + path, {
      credentials: 'omit',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    })
    const left = Number(res.headers.get('x-ratelimit-remaining') ?? 60)
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000 || Date.now() + 60000
    if (left === 0 || res.status === 429 || res.status === 403)
      blocked = Math.max(reset, Date.now() + 1000 * Number(res.headers.get('retry-after')))
    onQuota(blocked ? 0 : left, blocked || reset)
    if (res.status === 404) throw new Missing()
    if (res.status === 409 && path.includes('/commits?')) return { data: [], next: false }
    if (!res.ok) throw blocked ? new Quota() : new Offline()
    return {
      data: await res.json(),
      pollSeconds: Number(res.headers.get('x-poll-interval')) || undefined,
      next: /rel="next"/.test(res.headers.get('link') ?? ''),
    }
  }
}
export async function pages(get: Get, path: string, limit: number, partial = false) {
  const rows: any[] = []
  for (let page = 1; page <= limit; page++) {
    try {
      const result = await get(
        path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page,
      )
      rows.push(...result.data)
      if (!result.next) return { rows, more: false }
    } catch (error) {
      if ((!partial && !rows.length) || (error instanceof Error && error.name === 'AbortError'))
        throw error
      return { rows, more: true }
    }
  }
  return { rows, more: true }
}
export async function catalog(login: string, get: Get, limit = 10): Promise<Profile> {
  if (!validLogin(login)) throw new Error('Invalid username')
  const { rows, more } = await pages(
    get,
    'users/' + login + '/repos?type=owner&sort=pushed&direction=desc',
    limit,
  )
  const repos = new Map<number, Repo>()
  for (const r of rows) {
    if (
      r.private !== false ||
      r.visibility !== 'public' ||
      r.owner.login.toLowerCase() !== login.toLowerCase()
    )
      continue
    repos.set(r.id, {
      name: r.name,
      created: Date.parse(r.created_at),
      pushed: Date.parse(r.pushed_at) || Date.parse(r.created_at),
      language: r.language ?? '',
      size: r.size,
      stars: r.stargazers_count,
      fork: r.fork,
      archived: r.archived === true,
      description: (r.description ?? '').slice(0, 240),
      branch: r.default_branch,
    })
  }
  return {
    login:
      rows.find((r) => r.owner.login.toLowerCase() === login.toLowerCase())?.owner.login ?? login,
    asOf: Date.now(),
    repos: [...repos.values()],
    mode: 'live',
    more,
  }
}

const manifests: Record<string, string> = {
  JavaScript: 'package.json',
  TypeScript: 'package.json',
  Vue: 'package.json',
  Svelte: 'package.json',
  Python: 'requirements.txt',
  PHP: 'composer.json',
  Rust: 'Cargo.toml',
  Swift: 'Package.swift',
  Go: 'go.mod',
}
export function packages(file: string, body: string): Dependency[] {
  let names: string[] = []
  if (file.endsWith('.json')) {
    const manifest = JSON.parse(body)
    names = Object.keys(
      file === 'composer.json' ? (manifest.require ?? {}) : (manifest.dependencies ?? {}),
    )
  } else if (file === 'Package.swift') {
    names = Array.from(
      body.matchAll(/\.package\(\s*url:\s*"https:\/\/github.com\/([^"]+)"/g),
      (m) => m[1].replace(/\.git$/, ''),
    )
  } else if (file === 'Cargo.toml') {
    names = Array.from(
      (body.split(/^\[dependencies\]\s*$/m)[1]?.split(/^\[/m)[0] ?? '').matchAll(/^([\w-]+)\s*=/gm),
      (m) => m[1],
    )
  } else if (file === 'go.mod') {
    names = Array.from(body.matchAll(/^(?:require\s+|\s+)([\w./-]+)\s+v\d/gm), (m) => m[1])
  } else names = Array.from(body.matchAll(/^([\w.-]+)(?=[<>=~!\s\[]|$)/gm), (m) => m[1])
  return [...new Set(names)]
    .filter((n) => /^[@\w.-][\w./-]{0,100}$/.test(n) && n !== 'php')
    .slice(0, 60)
    .map((name) => ({ name, file }))
}
export async function history(
  login: string,
  r: Repo,
  get: Get,
  signal?: AbortSignal,
  limit = 3,
): Promise<History> {
  const base = 'repos/' + login + '/' + encodeURIComponent(r.name) + '/'
  const gaps: string[] = []
  async function collect(path: string, label: string) {
    const { rows, more } = await pages(get, base + path, limit, true)
    if (more) gaps.push(label)
    return rows
  }
  const commits = (await collect('commits', 'commits'))
    .filter((c) => c.commit?.committer?.date)
    .map((c) => ({
      date: Date.parse(c.commit.committer.date),
      sha: c.sha,
      author: c.author?.login ?? '',
      subject: subject(c.commit.message),
    }))
    .sort((a, b) => a.date - b.date)
  const releases = (await collect('releases', 'releases'))
    .filter((x) => !x.draft && x.published_at)
    .map((x) => ({ at: Date.parse(x.published_at), tag: x.tag_name }))
  const pulls = (await collect('pulls?state=all&sort=created&direction=desc', 'pull requests')).map(
    (x) => ({
      at: Date.parse(x.created_at),
      closed: Date.parse(x.closed_at) || 0,
      merged: !!x.merged_at,
      number: x.number,
    }),
  )
  let languages: Record<string, number> = {}
  try {
    languages = (await get(base + 'languages')).data
  } catch {
    gaps.push('languages')
  }
  let dependencies: Dependency[] = []
  const file = manifests[r.language]
  if (file) {
    try {
      const res = await fetch(
        'https://raw.githubusercontent.com/' +
          login +
          '/' +
          encodeURIComponent(r.name) +
          '/HEAD/' +
          file,
        {
          credentials: 'omit',
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(7000)])
            : AbortSignal.timeout(7000),
        },
      )
      if (res.ok && Number(res.headers.get('content-length')) < 500000) {
        const body = await res.text()
        if (body.length <= 500000) dependencies = packages(file, body)
        else gaps.push('dependencies')
      } else if (res.status !== 404) gaps.push('dependencies')
    } catch {
      gaps.push('dependencies')
    }
  }
  signal?.throwIfAborted()
  return { commits, releases, pulls, languages, dependencies, gaps }
}
