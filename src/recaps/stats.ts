import { DAY, countAt, type Profile, type Repo } from '../model'

export const DURATION = 26
export const chapters = [0, 3, 8, 12, 15.75, 19.5, 23, DURATION] as const

function tally(map: Map<string, number>, key: string, value: number) {
  map.set(key, (map.get(key) ?? 0) + value)
}

function ranked(map: Map<string, number>) {
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

export function streak(days: number[]) {
  let start = 0,
    length = 0,
    running = 0
  for (const [index, count] of days.entries()) {
    running = count ? running + 1 : 0
    if (running > length) {
      length = running
      start = index + 1 - running
    }
  }
  return { start, length }
}

// A partial year is compared with the same UTC interval one year earlier.
// Clamp 29 February to the end of February for non-leap years.
function previousYear(end: number) {
  const d = new Date(end)
  const month = d.getUTCMonth()
  d.setUTCFullYear(d.getUTCFullYear() - 1)
  if (d.getUTCMonth() !== month) d.setUTCDate(0)
  return d.getTime()
}

function count(repo: Repo, start: number, end: number) {
  return repo.created > end ? 0 : countAt(repo, end) - countAt(repo, start - 1)
}

export function summarize(p: Profile, year: number) {
  const start = Date.UTC(year, 0, 1)
  const end = Math.min(Date.UTC(year + 1, 0, 1) - 1, p.asOf)
  if (!Number.isFinite(start) || end < start || !Number.isInteger(year))
    throw new RangeError('Year outside the loaded profile')
  const baseline = Date.UTC(year - 1, 0, 1),
    cutoff = previousYear(end)
  const days = Array<number>(Math.floor((end - start) / DAY) + 1).fill(0)
  const ownerDays = days.slice()
  const months = Array<number>(12).fill(0)
  const authors = new Map<string, number>()
  const languages = new Map<string, number>()
  const repos = p.repos.filter((r) => r.created <= end)
  const owner = p.login.toLowerCase()
  const births: number[] = []
  const observed: number[] = []
  let total = 0,
    releases = 0,
    partial = p.more
  const projects = repos.map((repo) => {
    if (repo.created >= start) births.push(repo.created)
    const h = repo.history
    const commits = count(repo, start, end)
    const previous = count(repo, baseline, cutoff)
    total += commits
    const published = h?.releases.filter((r) => r.at >= start && r.at <= end).length ?? 0
    releases += published
    const complete = !!h && !h.gaps.includes('commits')
    if (!complete || h?.gaps.includes('releases')) partial = true
    // Current primary language is a proxy for the project, never a line-level attribution.
    if (repo.language && commits) tally(languages, repo.language, commits)
    let contributed = 0
    for (const c of h?.commits ?? []) {
      if (c.date < start || c.date > end) continue
      // Inherited history enters the scene when the planet exists. Daily statistics
      // still use the real committer date, consistent with the annual count.
      observed.push(Math.max(c.date, repo.created))
      const index = Math.floor((c.date - start) / DAY)
      days[index]++
      months[new Date(c.date).getUTCMonth()]++
      const author = c.author.toLowerCase()
      if (author === owner) ownerDays[index]++
      else if (author && !author.endsWith('[bot]') && (!repo.fork || c.date >= repo.created)) {
        tally(authors, author, 1)
        contributed++
      }
    }
    return { repo, commits, previous, published, contributed, complete, delta: commits - previous }
  })
  const active = projects
    .filter((x) => x.commits > 0)
    .sort(
      (a, b) =>
        b.commits - a.commits ||
        Number(a.repo.fork) - Number(b.repo.fork) ||
        a.repo.name.localeCompare(b.repo.name),
    )
  const growth = active
    .filter((x) => x.complete && x.delta > 0 && !x.repo.fork)
    .sort((a, b) => b.delta - a.delta)[0]
  const feature =
    growth ?? active[0] ?? projects.find((x) => x.repo.created >= start) ?? projects[0]
  const releaseLeader = projects
    .filter((x) => x.published)
    .sort((a, b) => b.published - a.published)[0]
  const collaboration = active
    .filter((x) => x.contributed)
    .sort((a, b) => b.contributed - a.contributed)[0]
  const personal = ownerDays.some(Boolean)
  const activity = personal ? ownerDays : days
  return {
    year,
    start,
    end,
    total,
    releases,
    months,
    partial,
    feature,
    growth,
    releaseLeader,
    collaboration,
    profile: p.login,
    demo: p.mode === 'demo',
    authors: ranked(authors),
    languages: ranked(languages),
    personal,
    activity,
    streak: streak(activity),
    active: active.length,
    worlds: repos.length,
    observed: observed.sort((a, b) => a - b),
    births: births.sort((a, b) => a - b),
  }
}
export type Summary = ReturnType<typeof summarize>

export function through(times: number[], now: number) {
  let l = 0,
    h = times.length
  while (l < h) {
    const m = (l + h) >>> 1
    if (times[m] <= now) l = m + 1
    else h = m
  }
  return l
}
