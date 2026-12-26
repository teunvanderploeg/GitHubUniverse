import { hash, type Repo } from './model'
export type Position = { x: number; y: number; r: number }
const inner = [
  [364, 118, 74],
  [-310, 98, 104],
  [252, -174, 75],
  [-258, -151, 55],
  [508, -69, 40],
  [-526, -5, 37],
  [59, 212, 41],
  [-47, -230, 27],
  [129, 47, 36],
  [-120, -46, 24],
  [541, -204, 23],
  [-521, 205, 25],
]
const compact = [
  [106, 60, 35],
  [-93, 40, 47],
  [75, -123, 35],
  [-89, -122, 27],
  [155, -40, 17],
  [-157, -36, 15],
  [0, 166, 22],
  [-13, -193, 13],
  [62, -38, 12],
  [-49, -47, 13],
  [141, 173, 10],
  [-136, 164, 14],
]
export function position(r: Repo, index: number, mobile = false): Position {
  const first = (mobile ? compact : inner)[index]
  const factor = 0.87 + 0.13 * Math.min(1, Math.log2(r.size + 2) / 11)
  if (first) return { x: first[0], y: first[1], r: first[2] * factor }
  const angle = (index - 12) * 2.39996323 + 0.53
  const dist = Math.sqrt(index - 11) * 56 + 1005
  const size = 21 + (hash(r.name) % 19)
  return {
    x: Math.cos(angle) * dist * (mobile ? 0.34 : 1.04),
    y: Math.sin(angle) * dist * (mobile ? 0.47 : 0.595),
    r: size * factor * (mobile ? 0.5 : 1),
  }
}

// Reverse the history once, filling the exact seat each disappearing project leaves.
// Each arrival then displaces at most one existing world, even when scrubbing backwards.
export function orbitSchedule(sorted: Repo[]) {
  const seats = new Map(sorted.map((r, i) => [r, i]))
  const occupant = [...sorted]
  const moves = new Map(sorted.map((r, i) => [r, [{ until: Infinity, index: i }]]))
  const newest = [...sorted].sort((a, b) => b.created - a.created)
  const outer = new Set(sorted.slice(inner.length))
  for (const r of newest) {
    const seat = seats.get(r)!
    outer.delete(r)
    seats.delete(r)
    if (seat >= Math.min(inner.length, seats.size)) continue
    const replacement = outer.values().next().value ?? occupant[seats.size]
    outer.delete(replacement)
    occupant[seat] = replacement
    seats.set(replacement, seat)
    moves.get(replacement)!.push({ until: r.created, index: seat })
  }
  return (r: Repo, at: number) => moves.get(r)!.findLast((move) => at < move.until)!.index
}
