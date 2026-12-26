import { Quota } from '../data'
import {
  eligible,
  isSha,
  issueRows,
  lineCount,
  MAX_FILES,
  type CityOptions,
  type Delta,
  type Survey,
} from './model'

// A live survey costs at most four GitHub API calls. Only public blob metadata
// crosses into the worker. Source bytes are counted in memory and discarded.
type BlobEntry = { path: string; sha: string; size: number }
type Tree = { at: number; sha: string; files: BlobEntry[]; truncated: boolean }
export type Sample = Omit<Survey, 'files' | 'commits'> & {
  trees: Tree[]
  measured: Map<string, number>
}
const rawCap = 64000
const maxRaw = 8

async function measure(name: string, file: BlobEntry, sha: string, signal: AbortSignal) {
  const path = file.path.split('/').map(encodeURIComponent).join('/')
  const url = 'https://raw.githubusercontent.com/' + name + '/' + sha + '/' + path
  const response = await fetch(url, {
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
  })
  const reader = response.body?.getReader()
  if (!reader) return
  // A raw URL can resolve to a large LFS object instead of its small Git pointer.
  // Enforce the size while streaming, including when Content-Length is absent.
  if (!response.ok || Number(response.headers.get('content-length')) > rawCap) {
    await reader.cancel()
    return
  }
  const body = new Uint8Array(file.size)
  let offset = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (offset + value.length > file.size) {
      await reader.cancel()
      return
    }
    body.set(value, offset)
    offset += value.length
  }
  if (offset !== file.size) return
  const n = lineCount(body)
  if (n >= 0) return n
}

export async function collect({ repo, profile, get, signal }: CityOptions): Promise<Sample> {
  const { login, asOf } = profile
  const name = login + '/' + repo.name
  const root = 'repos/' + name + '/'
  const trees: Tree[] = []
  const measured = new Map<string, number>()
  const gaps: string[] = []
  const result: Sample = {
    schema: 1,
    login,
    name: repo.name,
    asOf,
    trees,
    measured,
    issues: [],
    gaps,
  }
  const commits = repo.history?.commits.filter((c) => c.date <= asOf && isSha(c.sha)) ?? []
  const revision = commits.at(-1)
  let tip = revision && { sha: revision.sha, date: revision.date }
  if (!tip) {
    const row = (await get(root + 'commits?per_page=1')).data[0]
    if (!row) return result
    tip = { sha: row.sha, date: Date.parse(row.commit.committer.date) }
  }
  async function tree(ref: { sha: string; date: number }) {
    signal.throwIfAborted()
    if (!isSha(ref.sha) || !Number.isFinite(ref.date)) throw new Error('Missing commit')
    const { data } = await get(root + 'git/trees/' + ref.sha + '?recursive=1')
    if (!Array.isArray(data.tree)) throw new Error('Incomplete file list')
    const files: BlobEntry[] = []
    for (const row of data.tree) {
      if (
        row.type !== 'blob' ||
        row.mode === '120000' ||
        !isSha(row.sha) ||
        !eligible(row.path) ||
        !Number.isSafeInteger(row.size) ||
        row.size < 0
      )
        continue
      files.push({ path: row.path, sha: row.sha, size: row.size })
    }
    const snapshot = {
      at: Math.max(repo.created, ref.date),
      sha: ref.sha,
      files,
      truncated: !!data.truncated,
    }
    trees.push(snapshot)
    return snapshot
  }
  const current = await tree(tip)
  // Ordinary files first. Bound both the count of requests and the total size.
  const selected = new Map<string, BlobEntry>()
  let remainingBytes = 240000
  for (const entry of current.files
    .filter((x) => x.size <= rawCap)
    .sort((a, b) => b.size - a.size)) {
    if (selected.size >= maxRaw) break
    if (entry.size > remainingBytes || selected.has(entry.sha)) continue
    selected.set(entry.sha, entry)
    remainingBytes -= entry.size
  }
  const measureTask = async () => {
    const entries = [...selected.values()]
    const until = Date.now() + 3200
    async function consume() {
      while (entries.length && !signal.aborted && Date.now() < until) {
        const file = entries.shift()!
        try {
          const lines = await measure(name, file, current.sha, signal)
          if (lines !== undefined) measured.set(file.sha, lines)
        } catch {
          /* Unavailable raw content uses an explicitly labeled size estimate. */
        }
      }
    }
    await Promise.all([consume(), consume()])
  }
  const work = measureTask()
  let quota = false
  try {
    const issuePage = await get(root + 'issues?state=all&per_page=100')
    result.issues = issueRows(issuePage.data, asOf)
    if (issuePage.next) gaps.push('First page of issues')
  } catch (e) {
    quota = e instanceof Quota
    gaps.push('Issue survey unavailable')
  }
  for (const ref of [commits[0], commits[Math.floor(commits.length / 2)]]) {
    if (!ref || quota || trees.some((t) => t.sha === ref.sha)) continue
    try {
      await tree(ref)
    } catch (e) {
      quota = e instanceof Quota
      gaps.push('Earlier revision unavailable')
    }
  }
  await work
  signal.throwIfAborted()
  // Several imported revisions can share the repository creation timestamp.
  // Restore their original history order after fetching the newest tree first.
  trees.sort(
    (a, b) => commits.findIndex((c) => c.sha === a.sha) - commits.findIndex((c) => c.sha === b.sha),
  )
  return result
}

// Comparing surveys in a worker keeps recursive tree diffing off the animation loop.
export function reconstruct(sample: Sample): Survey {
  const { trees, measured, ...meta } = sample
  const gaps = [...meta.gaps]
  const files: Survey['files'] = []
  const commits: Survey['commits'] = []
  const ordered = [...trees].sort((a, b) => a.at - b.at)
  const versions = ordered.map((tree) => {
    commits.push([tree.at, tree.sha])
    return new Map(tree.files.map((entry) => [entry.path, entry]))
  })
  const paths = new Set<string>()
  for (const version of [...versions].reverse()) {
    for (const entry of [...version.values()].sort((a, b) => b.size - a.size)) {
      if (entry.size <= 320000) paths.add(entry.path)
    }
  }
  let estimates = false
  for (const path of [...paths].slice(0, MAX_FILES)) {
    let previous = '',
      bytes = 0
    const changes: Delta[] = []
    for (const [i, version] of versions.entries()) {
      const file = version.get(path)
      if (!file) {
        // No deletion can be inferred from a missing row in a truncated response.
        if (previous && !ordered[i].truncated) {
          changes.push([i, -1])
          previous = ''
        }
        continue
      }
      if (file.sha === previous) continue
      previous = file.sha
      bytes = file.size
      const exact = measured.get(file.sha)
      if (exact === undefined) {
        changes.push([i, Math.ceil(file.size / 42), 1])
        estimates = true
      } else changes.push([i, exact])
    }
    files.push([path, bytes, changes])
  }
  if (paths.size > MAX_FILES) gaps.push('Showing ' + MAX_FILES + ' eligible file paths')
  if (trees.some((t) => t.truncated)) gaps.push('Partial GitHub tree')
  if (commits.length)
    gaps.push(
      commits.length === 1 ? 'One observed revision' : commits.length + ' sampled revisions',
    )
  if (estimates) gaps.push('Some line counts estimated from bytes')
  return { ...meta, commits, files, gaps }
}
