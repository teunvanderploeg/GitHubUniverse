import { reconstruct, type Sample } from './live'
import { project, type City, type Survey } from './model'

export type Job = { login: string; name: string; dependencies: string[] } & (
  | { mode: 'snapshot'; source: string }
  | { mode: 'live'; source: Sample }
  | { mode: 'demo'; source: Survey }
)
export function processCity(job: Job): City {
  const data: Survey =
    job.mode === 'snapshot'
      ? JSON.parse(job.source)
      : job.mode === 'live'
        ? reconstruct(job.source)
        : job.source
  if (data.schema !== 1 || data.name !== job.name || data.login !== job.login)
    throw new Error('Unknown file survey')
  const city = project(data, job.mode, job.dependencies)
  if (!city.files.length) {
    city.mode = 'fallback'
    city.gaps.push('No eligible source files in this survey')
  }
  return city
}
