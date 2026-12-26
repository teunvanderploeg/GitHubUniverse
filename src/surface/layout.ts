import { DAY, hash, random, type Repo } from '../model'
import type { City, CityFile } from '../citydata/model'
export type Lot = {
  file: CityFile
  x: number
  z: number
  shape: number
  angle: number
  size: number
  variation: number
}
export type Block = { x: number; z: number; lots: Lot[] }
export type Plan = { lots: Lot[]; blocks: Block[]; radius: number; max: number }
export const PITCH = 27,
  DECK = 1.18
export const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(n, b))
function grid(n: number) {
  const half = Math.ceil(Math.sqrt(n))
  const points: { x: number; z: number; d: number }[] = []
  for (let x = -half; x <= half; x++)
    for (let z = -half; z <= half; z++) {
      points.push({ x, z, d: x * x + z * z })
    }
  return points.sort((a, b) => a.d - b.d || a.z - b.z || a.x - b.x).slice(0, n)
}
export function footprint(files: CityFile[]): Plan {
  // Keep neighboring source files together. Reserve the central platform for the largest district.
  const neighborhoods = new Map<string, CityFile[]>()
  for (const file of files) {
    const group = neighborhoods.get(file.directory) ?? []
    group.push(file)
    neighborhoods.set(file.directory, group)
  }
  const districtWeight = ([, list]: [string, CityFile[]]) =>
    list.reduce((n, f) => n + Math.sqrt(f.lines), 0)
  const batches = [...neighborhoods]
    .sort((a, b) => districtWeight(b) - districtWeight(a))
    .flatMap(([, list]) => list)
  const sites = grid(Math.ceil(files.length / 9))
  const blocks: Block[] = [],
    lots: Lot[] = []
  const local = grid(9)
  for (const site of sites) {
    const { x, z } = site
    const block: Block = { x: PITCH * x, z: PITCH * z, lots: [] }
    blocks.push(block)
    for (const { x: ox, z: oz } of local) {
      const file = batches[lots.length]
      if (!file) break
      const rng = random(hash(file.path))
      const lot = {
        x: block.x + ox * 7,
        z: block.z + oz * 7,
        file,
        shape: lots.length === 0 ? 0 : Math.floor(rng() * 6),
        angle: (Math.floor(rng() * 4) * Math.PI) / 2,
        size: 4.15 + rng() * 1.36,
        variation: rng(),
      }
      block.lots.push(lot)
      lots.push(lot)
    }
  }
  return {
    lots,
    blocks,
    radius: Math.max(28, ...blocks.map((b) => Math.hypot(b.x, b.z) + 18)),
    max: Math.max(
      8,
      ...files.map((f) => f.changes.reduce((m, c) => Math.max(m, c.lines), f.lines)),
    ),
  }
}
export function elevation(lines: number, max: number) {
  return 3.2 + 32 * Math.pow(Math.log1p(Math.max(0, lines)) / Math.log1p(max), 2.6)
}
// Commit markers remain honest and selectable when no tree can be surveyed.
export function projection(r: Repo, city: City): City {
  if (city.files.length || city.mode !== 'fallback') return city
  const sequence = new Map<number, number>()
  const files = (r.history?.commits ?? []).slice(-180).map((commit) => {
    const day = Math.floor(commit.date / DAY)
    const n = (sequence.get(day) ?? 0) + 1
    sequence.set(day, n)
    const created = Math.max(r.created, commit.date)
    return {
      path: 'Commit ' + commit.sha.slice(0, 8),
      directory: 'Commit markers',
      lines: n,
      bytes: 0,
      estimated: true,
      created,
      deleted: 0,
      changes: [{ at: created, lines: n, sha: commit.sha, estimated: true }],
      url: '',
    }
  })
  return { ...city, files }
}
export type Tile = { x: number; z: number; size: number }
export function terrainTiles(cx: number, cy: number, cz: number, radius: number) {
  const tiles: Tile[] = []
  const walk = (x: number, z: number, size: number) => {
    const minDistance = Math.hypot(
      Math.max(0, Math.abs(cx - x) - size / 2),
      Math.max(0, Math.abs(cz - z) - size / 2),
      cy * 0.63,
    )
    if (Math.hypot(x, z) + size * Math.SQRT1_2 < radius + 10) return
    if (minDistance > 955) return
    if (size > 32 && minDistance < size * 1.32) {
      for (const i of [-1, 1])
        for (const j of [-1, 1]) walk(x + (i * size) / 4, z + (j * size) / 4, size / 2)
    } else tiles.push({ x, z, size })
  }
  walk(0, 0, 2048)
  return tiles
}

// Give short development bursts room on the timeline, and keep the real UTC date between stops.
export function cityClock(repo: Repo, city: City, last: number) {
  const events = new Set<number>([repo.created, last])
  const add = (date: number) => {
    if (date > repo.created && date < last) events.add(date)
  }
  for (const file of city.files) {
    file.changes.forEach((change) => add(change.at))
    add(file.deleted)
  }
  city.issues.forEach((i) => {
    add(i.at)
    add(i.closed)
  })
  repo.history?.commits.forEach((c) => add(c.date))
  repo.history?.pulls.forEach((p) => {
    add(p.at)
    add(p.closed)
  })
  repo.history?.releases.forEach((r) => add(r.at))
  const keys = [...events].sort((a, b) => a - b)
  const span = keys.length - 1
  function time(progress: number) {
    const index = clamp(progress, 0, 1) * span,
      i = Math.floor(index)
    return Math.round(keys[i] + ((keys[i + 1] ?? keys[i]) - keys[i]) * (index - i))
  }
  function position(at: number) {
    if (at <= keys[0]) return 0
    const i = keys.findIndex((k) => k >= at)
    if (i < 0) return 1
    return (i - 1 + (at - keys[i - 1]) / (keys[i] - keys[i - 1])) / span
  }
  return { time, position, span }
}
