import { type Get, Missing, Quota } from '../data'
import { validLogin, type Profile } from '../model'

export type Branch = {
  repo: string
  owner: string
  project: string
  direction: 'parent' | 'child'
  organization: boolean
}
export type Survey = {
  login: string
  asOf: number
  organization: boolean
  branches: Branch[]
  memberships: string[]
  limited: boolean
}
export type Contribution = {
  repo: string
  count: number
  sha: string
  inherited: boolean
  common: boolean
}
export type Neighbor = {
  login: string
  organization: boolean
  member: boolean
  contributions: Contribution[]
  branches: Branch[]
}
export const kinds = ['All', 'Contributors', 'Forks', 'Organizations'] as const
export type Filter = (typeof kinds)[number]

const username = (s: unknown): s is string => typeof s === 'string' && validLogin(s)
const projectName = (s: unknown): s is string =>
  typeof s === 'string' && /^[a-z\d_.-]{1,100}$/i.test(s) && s !== '.' && s !== '..'
function publicRepository(row: any) {
  return (
    row?.private === false &&
    row.visibility === 'public' &&
    username(row.owner?.login) &&
    projectName(row.name)
  )
}
function ownProject(row: any, login: string, repo: string) {
  return (
    publicRepository(row) &&
    row.owner.login.toLowerCase() === login.toLowerCase() &&
    row.name.toLowerCase() === repo.toLowerCase()
  )
}

export function connections(p: Profile, survey?: Survey) {
  const neighbors = new Map<string, Neighbor>()
  const owner = p.login.toLowerCase()
  function person(login: string) {
    const key = login.toLowerCase()
    if (!username(login) || key === owner) return
    if (!neighbors.has(key))
      neighbors.set(key, {
        login,
        organization: false,
        member: false,
        contributions: [],
        branches: [],
      })
    return neighbors.get(key)!
  }
  for (const r of p.repos) {
    if (!r.history) continue
    const accounts = new Map<string, Contribution>()
    const common = !r.fork && r.history.commits.some((c) => c.author.toLowerCase() === owner)
    for (const c of r.history.commits) {
      const neighbor = person(c.author)
      if (!neighbor) continue
      const key = neighbor.login.toLowerCase()
      let evidence = accounts.get(key)
      if (!evidence) {
        evidence = { repo: r.name, count: 0, sha: c.sha, inherited: r.fork, common }
        accounts.set(key, evidence)
        neighbor.contributions.push(evidence)
      }
      evidence.sha = c.sha
      evidence.count++
    }
  }
  if (survey?.login.toLowerCase() === owner) {
    const names = new Set(p.repos.map((r) => r.name))
    for (const b of survey.branches) {
      const n = person(b.owner)
      if (!n || !names.has(b.repo) || !projectName(b.project)) continue
      n.organization ||= b.organization
      n.branches.push(b)
    }
    for (const login of survey.memberships) {
      const n = person(login)
      if (!n) continue
      n.organization ||= !survey.organization
      n.member = true
    }
  }
  // Home-grown collaborations and proven upstreams outrank imported author lists.
  const rank = (n: Neighbor) =>
    Number(n.organization) * 7 +
    Number(n.member) * 4 +
    n.branches.length * 2 +
    n.contributions.reduce(
      (sum, c) => sum + (c.common ? 8 : c.inherited ? 0.01 : 3) + Math.log1p(c.count) / 8,
      0,
    )
  return [...neighbors.values()].sort((a, b) => rank(b) - rank(a) || a.login.localeCompare(b.login))
}

export function matches(n: Neighbor, filter: Filter, query = '') {
  const q = query.toLowerCase().trim().replace(/^@/, '')
  if (
    q &&
    ![
      n.login,
      ...n.branches.flatMap((b) => [b.repo, b.project]),
      ...n.contributions.map((c) => c.repo),
    ].some((x) => x.toLowerCase().includes(q))
  )
    return false
  switch (filter) {
    case 'Contributors':
      return n.contributions.some((c) => !c.inherited)
    case 'Forks':
      return n.branches.length > 0 || n.contributions.some((c) => c.inherited)
    case 'Organizations':
      return n.organization
    default:
      return true
  }
}

export function provenance(n: Neighbor) {
  if (n.member) return n.organization ? 'Public organization' : 'Public member'
  if (n.contributions.some((c) => c.common)) return 'Shared history'
  if (n.branches.some((b) => b.direction === 'parent'))
    return n.organization ? 'Upstream organization' : 'Upstream owner'
  if (n.branches.length) return n.organization ? 'Organization fork' : 'Fork owner'
  return n.contributions.some((c) => !c.inherited) ? 'Commit author' : 'Author in a fork'
}

// A live survey uses at most eight requests. Only an explicit scan loads data.
// Snapshot creation can check every fork parent once, outside the browser.
export async function surveyPublic(
  p: Profile,
  get: Get,
  signal: AbortSignal,
  snapshot = false,
): Promise<Survey> {
  if (!username(p.login) || p.mode === 'demo') throw new Error('Public profile required')
  const base = 'users/' + p.login
  const result: Survey = {
    login: p.login,
    organization: false,
    asOf: Date.now(),
    branches: [],
    memberships: [],
    limited: p.more,
  }
  const known = new Map(p.repos.map((r) => [r.name, r]))
  const read = async (path: string) => {
    signal.throwIfAborted()
    try {
      const response = await get(path)
      signal.throwIfAborted()
      result.limited ||= response.next
      return response.data
    } catch (error) {
      if (!(error instanceof Missing)) throw error
      result.limited = true
    }
  }
  const user = await read(base)
  if (!user?.type) throw new Missing()
  result.organization = user.type === 'Organization'
  try {
    const members = await read(
      (result.organization ? 'orgs/' + p.login + '/public_members' : base + '/orgs') +
        '?per_page=100',
    )
    if (Array.isArray(members))
      result.memberships = members.map((row) => row.login).filter(username)
    const forks = p.repos.filter((r) => r.fork && projectName(r.name))
    const checked = snapshot ? forks : forks.slice(0, 3)
    result.limited ||= checked.length < forks.length
    const branch = (repo: string, other: any, direction: Branch['direction']) => {
      if (!publicRepository(other) || other.owner.login.toLowerCase() === p.login.toLowerCase())
        return
      result.branches.push({
        repo,
        owner: other.owner.login,
        project: other.name,
        direction,
        organization: other.owner.type === 'Organization',
      })
    }
    for (const r of checked) {
      const row = await read('repos/' + p.login + '/' + encodeURIComponent(r.name))
      if (ownProject(row, p.login, r.name) && row.fork && publicRepository(row.parent))
        branch(r.name, row.parent, 'parent')
      else result.limited = true
    }
    const catalog = await read(base + '/repos?type=owner&sort=pushed&direction=desc&per_page=100')
    const downstream = Array.isArray(catalog)
      ? catalog.filter(
          (r) => ownProject(r, p.login, r?.name) && known.has(r.name) && r.forks_count > 0,
        )
      : []
    const children = snapshot ? downstream : downstream.slice(0, 2)
    result.limited ||= children.length < downstream.length
    for (const r of children) {
      const rows = await read(
        'repos/' + p.login + '/' + encodeURIComponent(r.name) + '/forks?per_page=100',
      )
      if (Array.isArray(rows)) for (const fork of rows) if (fork.fork) branch(r.name, fork, 'child')
    }
  } catch (error) {
    if (signal.aborted || snapshot || error instanceof Quota) throw error
    result.limited = true
  }
  return result
}
