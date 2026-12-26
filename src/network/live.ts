import { Missing, Quota, type Get } from '../data'
import { validLogin, type Profile } from '../model'

export type LiveEvent = {
  kind: 'push' | 'release' | 'pull' | 'merge' | 'create' | 'fork'
  repo: string
  at: number
  label: string
}
export type WatchOptions = {
  profile: Profile
  get: Get
  signal: AbortSignal
  onEvent: (event: LiveEvent) => void
  onStatus: (message: string) => void
}
type FeedRow = {
  id?: string
  public?: boolean
  type?: string
  repo?: { name?: string }
  created_at?: string
  payload?: {
    action?: string
    ref_type?: string
    release?: { draft?: boolean }
    pull_request?: { merged?: boolean; merged_at?: string; number?: number }
    number?: number
  }
}

// GitHub can send a minimal pull request object on close. A close alone never
// counts as a merge. Optionally spend one request on a public confirmation.
export async function projectEvent(
  login: string,
  row: FeedRow,
  confirm?: Get,
): Promise<LiveEvent | undefined> {
  const at = Date.parse(row.created_at ?? '')
  const [owner, repo, ...rest] = (row.repo?.name ?? '').split('/')
  if (
    row.public !== true ||
    !validLogin(login) ||
    owner.toLowerCase() !== login.toLowerCase() ||
    !repo ||
    rest.length ||
    !Number.isFinite(at) ||
    !/^[a-z\d_.-]+$/i.test(repo) ||
    repo === '.' ||
    repo === '..'
  )
    return
  const p = row.payload
  switch (row.type) {
    case 'PushEvent':
      return { kind: 'push', repo, at, label: 'New push' }
    case 'ReleaseEvent':
      if (p?.action === 'published' && !p.release?.draft)
        return { kind: 'release', repo, at, label: 'Release published' }
      return
    case 'CreateEvent':
      if (p?.ref_type === 'repository')
        return { kind: 'create', repo, at, label: 'Repository created' }
      return
    case 'ForkEvent':
      return { kind: 'fork', repo, at, label: 'Repository forked' }
    case 'PullRequestEvent': {
      const n = p?.number ?? p?.pull_request?.number
      if (!n || !Number.isSafeInteger(n) || n < 1) return
      const title = 'Pull request #' + n
      if (p?.action === 'opened' || p?.action === 'reopened')
        return { kind: 'pull', repo, at, label: title + ' ' + p.action }
      if (p?.action !== 'closed') return
      let merged = p.pull_request?.merged === true || !!p.pull_request?.merged_at
      if (!merged && p.pull_request?.merged === undefined && confirm) {
        const { data } = await confirm(
          'repos/' + login + '/' + encodeURIComponent(repo) + '/pulls/' + n,
        )
        merged = data?.merged === true || !!data?.merged_at
      }
      return {
        kind: merged ? 'merge' : 'pull',
        repo,
        at,
        label: title + (merged ? ' merged' : ' closed'),
      }
    }
  }
}

const interval = 180_000
// Keep only event IDs and compact projections in memory. The initial fetch marks
// a baseline, so the feed will not replay old activity when the switch is enabled.
export function liveReader({
  profile,
  get,
  signal,
}: Pick<WatchOptions, 'profile' | 'get' | 'signal'>) {
  let path = ''
  const seen = new Set<string>()
  let ready = false
  return async () => {
    signal.throwIfAborted()
    const { login } = profile
    if (!validLogin(login) || profile.mode === 'demo') throw new Missing()
    if (!path) {
      const { data } = await get('users/' + login)
      signal.throwIfAborted()
      path =
        (data?.type === 'Organization'
          ? 'orgs/' + login + '/events'
          : 'users/' + login + '/events/public') + '?per_page=100'
    }
    const page = await get(path)
    signal.throwIfAborted()
    if (!Array.isArray(page.data)) throw new Error('Public feed unavailable')
    const period = Number(page.pollSeconds)
    const events: LiveEvent[] = []
    const staged = new Set<string>()
    let confirmation = true
    for (const row of [...(page.data as FeedRow[])].reverse()) {
      if (!row?.id || seen.has(row.id) || staged.has(row.id)) continue
      if (ready) {
        const event = await projectEvent(
          login,
          row,
          confirmation
            ? async (path) => {
                confirmation = false
                try {
                  return await get(path)
                } catch (error) {
                  if (error instanceof Quota || signal.aborted) throw error
                  return { data: {}, next: false }
                }
              }
            : undefined,
        )
        signal.throwIfAborted()
        if (event) events.push(event)
      }
      staged.add(row.id)
    }
    // A quota response during merge confirmation must not lose earlier events.
    for (const id of staged) seen.add(id)
    ready = true
    for (const key of seen) {
      if (seen.size <= 500) break
      seen.delete(key)
    }
    return {
      period: Number.isFinite(period)
        ? Math.min(86_400_000, Math.max(interval, period * 1000))
        : interval,
      events: events.sort((a, b) => a.at - b.at),
    }
  }
}

export function watchLive(options: WatchOptions) {
  const { profile, signal, onStatus, onEvent } = options
  if (signal.aborted) return
  if (profile.mode === 'demo') {
    onStatus('Live updates are unavailable in the offline demo.')
    return
  }
  const read = liveReader(options)
  let timer: ReturnType<typeof setTimeout> | undefined
  let next = 0,
    polling = false,
    failures = 0
  let message = 'Connecting to GitHub…'
  const visible = () => !document.hidden && !signal.aborted
  function schedule() {
    clearTimeout(timer)
    if (!visible() || polling) return
    timer = setTimeout(() => void poll(), Math.max(0, next - Date.now()))
  }
  async function poll() {
    if (!visible() || polling) return
    polling = true
    try {
      const data = await read()
      next = Date.now() + data.period
      failures = 0
      message = 'Watching public activity · every ' + Math.ceil(data.period / 60000) + ' min'
      for (const event of data.events) {
        if (signal.aborted) return
        onEvent(event)
      }
    } catch (error) {
      if (signal.aborted) return
      const capped = error instanceof Quota
      const delay = capped ? 15 : Math.min(30, 3 * 2 ** failures++)
      next = Date.now() + delay * 60000
      message =
        (capped ? 'GitHub rate limit' : 'Feed unavailable') + ' · retry in ' + delay + ' min'
    } finally {
      polling = false
      if (visible()) onStatus(message)
      schedule()
    }
  }
  const visibility = () => {
    if (signal.aborted) return
    onStatus(document.hidden ? 'Paused while this tab is hidden' : message)
    schedule()
  }
  document.addEventListener('visibilitychange', visibility, { signal })
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
  visibility()
}
