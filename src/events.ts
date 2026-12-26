import { type Repo } from './model'

export type Entry = {
  kind: 'commit' | 'release' | 'open' | 'merge' | 'close'
  title: string
  author?: string
  ref: string
  path: string
  date: number
  at: number
}
export function activityLog(repo: Repo, end: number): Entry[] {
  const h = repo.history
  if (!h) return []
  const events: Entry[] = []
  function add(data: Omit<Entry, 'at'>) {
    const at = Math.max(repo.created, data.date)
    if (at <= end) events.push({ ...data, at })
  }
  for (const pull of h.pulls) {
    const info = { path: '/pull/' + pull.number, ref: '#' + pull.number }
    add({ ...info, kind: 'open', date: pull.at, title: 'Opened pull request ' + info.ref })
    if (pull.closed)
      add({
        ...info,
        kind: pull.merged ? 'merge' : 'close',
        date: pull.closed,
        title: (pull.merged ? 'Merged' : 'Closed') + ' pull request ' + info.ref,
      })
  }
  for (const release of h.releases)
    add({
      kind: 'release',
      title: 'Released ' + release.tag,
      ref: release.tag,
      path: '/releases/tag/' + encodeURIComponent(release.tag),
      date: release.at,
    })
  for (const c of h.commits)
    add({
      kind: 'commit',
      title: c.subject || 'Commit ' + c.sha.slice(0, 7),
      ref: c.sha.slice(0, 7),
      date: c.date,
      path: '/commit/' + encodeURIComponent(c.sha),
      author: c.author,
    })
  return events.sort((a, b) => a.date - b.date)
}

// Give every observed change room on the scrubber, including bursts on a single
// day. Dates with simultaneous events share a tick but can be stepped separately.
export function eventScale(events: Entry[], start: number, end: number) {
  const ticks = [...new Set([start, ...events.map((e) => e.at), end])]
  function upper(time: number, list: number[] | Entry[]) {
    let lo = 0,
      hi = list.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1,
        point = list[mid]
      if ((typeof point === 'number' ? point : point.at) <= time) lo = mid + 1
      else hi = mid
    }
    return lo - 1
  }
  function position(time: number) {
    const index = upper(time, ticks)
    if (index < 0) return 0
    if (index >= ticks.length - 1) return 1
    return (index + (time - ticks[index]) / (ticks[index + 1] - ticks[index])) / (ticks.length - 1)
  }
  function snap(progress: number) {
    return ticks[Math.round(Math.max(0, Math.min(1, progress)) * (ticks.length - 1))]
  }
  return { ticks, position, snap, current: (time: number) => upper(time, events) }
}
