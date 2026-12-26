import { activity, countAt, DAY, startOf, type Profile, type Repo } from './model'

export type Stop = {
  at: number
  title: string
  detail: string
  repo?: Repo
  kind: 'birth' | 'city' | 'settler' | 'flight' | 'moon' | 'ruin' | 'present'
}

// Celebrate one concrete event per chapter. Prefer different worlds, and do
// not let imported commits or fork ancestors predate the repo in this system.
export function itinerary(profile: Profile): Stop[] {
  const { repos, asOf } = profile
  if (!repos.length) return []
  const first = startOf(profile)
  const candidates = [...repos].sort(
    (a, b) =>
      Number(a.fork) - Number(b.fork) ||
      countAt(b, asOf) - countAt(a, asOf) ||
      a.name.localeCompare(b.name),
  )
  const stops: Stop[] = []
  function choose(make: (repo: Repo) => Stop | undefined) {
    const choices = candidates
      .map(make)
      .filter((s): s is Stop => !!s && s.at <= asOf && s.at >= s.repo!.created)
    const stop = choices.find((s) => !stops.some((x) => x.repo === s.repo)) ?? choices[0]
    if (stop) stops.push(stop)
  }
  choose((repo) => {
    const count = countAt(repo, asOf)
    if (!count) return
    const at = Math.max(repo.created, repo.history!.commits[count - 1].date)
    return {
      repo,
      at,
      kind: 'city',
      title: 'A skyline rises',
      detail:
        count.toLocaleString('en-US') +
        ' loaded commit' +
        (count === 1 ? '' : 's') +
        ' shape the city.',
    }
  })
  choose((repo) => {
    const pull = repo.history?.pulls.find(
      (x) => x.at >= repo.created && x.at <= asOf && (!x.closed || x.closed > x.at),
    )
    if (pull)
      return {
        repo,
        at: pull.at,
        kind: 'flight',
        title: 'In transit',
        detail: 'Pull request #' + pull.number + ' enters orbit.',
      }
  })
  choose((repo) => {
    const releases = repo.history?.releases
      .filter((x) => x.at <= asOf && x.at >= repo.created)
      .sort((a, b) => b.at - a.at)
    const moon = releases?.[0]
    if (moon)
      return {
        repo,
        at: moon.at,
        kind: 'moon',
        title: 'A new moon',
        detail: 'Release ' + moon.tag + ' joins the constellation.',
      }
  })
  choose((repo) => {
    const author = repo.history?.commits.find(
      (c) =>
        c.date >= repo.created &&
        c.author &&
        c.author.toLowerCase() !== profile.login.toLowerCase(),
    )
    if (author)
      return {
        repo,
        at: author.date,
        kind: 'settler',
        title: 'First contact',
        detail: '@' + author.author + ' contributes to this world.',
      }
  })
  choose((repo) => {
    if (!activity(repo, asOf).dormant) return
    const at = repo.archived
      ? asOf
      : Math.min(
          asOf,
          Math.max(repo.pushed, repo.created, repo.history?.commits.at(-1)?.date ?? 0) + 366 * DAY,
        )
    return {
      repo,
      at,
      kind: 'ruin',
      title: 'The quiet years',
      detail: repo.archived
        ? 'An archived world falls silent.'
        : 'A year without observed changes leaves ruins.',
    }
  })
  if (!stops.length)
    stops.push({
      repo: candidates[0],
      at: candidates[0].created,
      kind: 'birth',
      title: 'A planet forms',
      detail: 'A new repository enters orbit.',
    })
  return [
    {
      at: first,
      kind: 'birth',
      title: 'First light',
      detail: 'The earliest repository in the loaded record.',
    },
    ...stops.sort((a, b) => a.at - b.at),
    {
      at: asOf,
      kind: 'present',
      title: '@' + profile.login,
      detail:
        repos.length.toLocaleString('en-US') +
        ' public ' +
        (repos.length === 1 ? 'repository' : 'repositories') +
        ' in view.',
    },
  ]
}
