import type { Profile } from './model'
const ttl = 30 * 60 * 1000
const prefix = 'universe.1.'
// Persist only projected public records. Avoid evicting other apps on the same origin.
export function read(login: string, stale = false): Profile | undefined {
  try {
    const p = JSON.parse(localStorage.getItem(prefix + login.toLowerCase()) ?? 'null')
    if (
      p?.login.toLowerCase() === login.toLowerCase() &&
      p.mode === 'live' &&
      Date.now() - p.asOf < (stale ? 24 * 60 * 60 * 1000 : ttl)
    )
      return p
  } catch {
    /* Storage can be disabled. */
  }
}
export function save(p: Profile) {
  if (p.mode !== 'live') return
  try {
    const key = prefix + p.login.toLowerCase()
    const records = Object.keys(localStorage).filter((k) => k.startsWith(prefix) && k !== key)
    const oldest = records
      .map((k) => [k, JSON.parse(localStorage.getItem(k)!).asOf] as const)
      .sort((a, b) => a[1] - b[1])
    oldest.forEach(([k, date], i) => {
      if (i < oldest.length - 3 || Date.now() - date > 86400000) localStorage.removeItem(k)
    })
    const data = JSON.stringify(p)
    if (data.length < 900000) localStorage.setItem(key, data)
  } catch {
    /* Quota exceeded. Keep the current map in memory. */
  }
}
