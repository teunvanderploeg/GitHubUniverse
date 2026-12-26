export type Commit = { date: number; sha: string; author: string; subject?: string }
export type Pull = { at: number; closed: number; merged: boolean; number: number }
export type Release = { at: number; tag: string }
export type Dependency = { name: string; file: string }
export type History = {
  commits: Commit[]
  languages: Record<string, number>
  releases: Release[]
  pulls: Pull[]
  dependencies: Dependency[]
  gaps: string[]
}
export type Repo = {
  name: string
  created: number
  pushed: number
  language: string
  size: number
  stars: number
  fork: boolean
  archived?: boolean
  description: string
  branch: string
  history?: History
}
export type Profile = {
  login: string
  asOf: number
  repos: Repo[]
  more: boolean
  mode: 'snapshot' | 'live' | 'demo'
}
export const DAY = 86400000
export const HOME = 'teunvanderploeg'
export const validLogin = (s: string) => /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(s)
export function hash(s: string) {
  let h = 2166136261
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}
export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function year(t: number) {
  return new Date(t).getUTCFullYear()
}
const dates = [false, true].map(
  (day) =>
    new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: day ? 'numeric' : undefined,
      timeZone: 'UTC',
    }),
)
export function month(t: number, day = false) {
  return dates[Number(day)].format(t)
}
export function startOf(p: Profile) {
  return Math.min(p.asOf, ...p.repos.map((r) => r.created))
}
export function countAt(r: Repo, at: number) {
  const events = r.history?.commits ?? []
  let l = 0,
    h = events.length
  while (l < h) {
    const i = (l + h) >>> 1
    if (events[i].date <= at) l = i + 1
    else h = i
  }
  return l
}
export function activity(r: Repo, at: number) {
  const count = countAt(r, at)
  const last = Math.max(
    r.created,
    count ? r.history!.commits[count - 1].date : 0,
    r.pushed <= at ? r.pushed : 0,
  )
  return {
    count,
    age: (at - last) / DAY,
    dormant:
      (!!r.archived && at >= r.pushed) || (at - last > 365 * DAY && (r.pushed <= at || !!count)),
  }
}
export function histogram(
  p: Profile,
  bins: number,
  focus?: Repo,
  start = startOf(p),
  end = p.asOf,
) {
  const data = Array<number>(bins).fill(0)
  for (const r of focus ? [focus] : p.repos) {
    const add = (date: number) => {
      if (date >= start && date <= end)
        data[Math.min(bins - 1, Math.floor((bins * (date - start)) / Math.max(end - start, 1)))]++
    }
    add(r.created)
    for (const c of r.history?.commits ?? []) add(Math.max(c.date, r.created))
  }
  return data
}
export function order(repos: Repo[]) {
  // Keep the inner system varied, then fill it in order of last push.
  const sorted = [...repos].sort(
    (a, b) =>
      Number(a.fork) - Number(b.fork) || b.pushed - a.pushed || a.name.localeCompare(b.name),
  )
  const featured = new Map<string, Repo>()
  for (const r of sorted)
    if (r.language && !r.fork && !featured.has(r.language)) featured.set(r.language, r)
  return [...new Set([...Array.from(featured.values()).slice(0, 7), ...sorted])]
}
export function routes(repos: Repo[]) {
  const byName = new Map(repos.map((r) => [r.name.toLowerCase(), r]))
  const hubs = new Map<string, Repo>()
  const paths: { a: Repo; b: Repo; name: string }[] = []
  for (const a of repos)
    for (const { name } of a.history?.dependencies ?? []) {
      const key = name.toLowerCase()
      const b = byName.get(key) ?? hubs.get(key)
      if (b && a !== b) paths.push({ a, b, name })
      hubs.set(key, a)
    }
  return paths
}

// An event-weighted clock keeps short bursts visible while preserving chronological order.
export function replayClock(r: Repo, from: number, to: number) {
  const h = r.history
  const keys = [
    from,
    ...new Set(
      [
        ...(h?.commits.map((c) => c.date) ?? []),
        ...(h?.releases.map((x) => x.at) ?? []),
        ...(h?.pulls.flatMap((x) => [x.at, x.closed]) ?? []),
      ]
        .filter((t) => t > from && t < to)
        .sort((a, b) => a - b),
    ),
    to,
  ]
  return (progress: number) => {
    const segment = Math.min(1, Math.max(0, progress)) * (keys.length - 1)
    const i = Math.min(keys.length - 2, Math.floor(segment))
    return keys[i] + (keys[i + 1] - keys[i]) * (segment - i)
  }
}
