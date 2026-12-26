import { HOME, validLogin } from '../model'
import { collect } from './live'
import { demoSurvey, type City, type CityOptions } from './model'
import { processCity, type Job } from './process'
export { fileAt, type City, type CityFile, type CityOptions } from './model'

const memory = new Map<string, { city: City; until: number }>()
const ttl = 30 * 60 * 1000
async function process(job: Job, signal: AbortSignal) {
  signal.throwIfAborted()
  if (typeof Worker === 'undefined') return processCity(job)
  let worker: Worker
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  } catch {
    return processCity(job)
  }
  return new Promise<City>((resolve, reject) => {
    const stop = () => {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
    }
    const cancel = () => {
      stop()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = (event: MessageEvent<City | null>) => {
      stop()
      if (event.data) resolve(event.data)
      else reject(new Error('File survey unavailable'))
    }
    worker.onerror = (event) => {
      event.preventDefault()
      stop()
      try {
        resolve(processCity(job))
      } catch (error) {
        reject(error)
      }
    }
    worker.postMessage(job)
  })
}

export async function loadCity(options: CityOptions): Promise<City> {
  const { profile, repo, signal } = options
  signal.throwIfAborted()
  const { mode, login, asOf } = profile
  const key = [
    mode,
    login.toLowerCase(),
    repo.name,
    asOf,
    repo.pushed,
    repo.history?.commits.at(-1)?.sha,
  ].join('/')
  const cached = memory.get(key)
  if (cached && cached.until > Date.now()) return cached.city
  const dependencies = repo.history?.dependencies.map((x) => x.name) ?? []
  const meta = { login, name: repo.name, dependencies }
  try {
    if (!validLogin(login) || !/^[-\w.]+$/.test(repo.name) || /^\.{1,2}$/.test(repo.name))
      throw new Error('Invalid public path')
    let job: Job
    if (mode === 'demo') job = { ...meta, mode, source: demoSurvey(repo, profile) }
    else if (mode === 'snapshot') {
      if (login !== HOME) throw new Error('No bundled file survey')
      const response = await fetch('./cities/' + encodeURIComponent(repo.name) + '.json', {
        credentials: 'omit',
        signal,
      })
      if (!response.ok) throw new Error('No bundled file survey')
      job = { ...meta, mode, source: await response.text() }
    } else job = { ...meta, mode, source: await collect(options) }
    const city = await process(job, signal)
    signal.throwIfAborted()
    memory.delete(key)
    if (memory.size >= 6) memory.delete(memory.keys().next().value!)
    memory.set(key, { city, until: Date.now() + ttl })
    return city
  } catch {
    signal.throwIfAborted()
    return {
      files: [],
      issues: [],
      dependencies,
      asOf,
      mode: 'fallback',
      gaps: ['File survey unavailable'],
    }
  }
}
