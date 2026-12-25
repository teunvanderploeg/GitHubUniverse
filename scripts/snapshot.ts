// gh authenticates on the maintainer's machine. Never serialize raw responses.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { writeFile } from 'node:fs/promises'
import { catalog, history, type Get } from '../src/data'
import { HOME } from '../src/model'
const run = promisify(execFile)
const get: Get = async (path) => {
  const { stdout } = await run('gh', ['api', '--include', path], { maxBuffer: 32 * 1024 * 1024 })
  const split = stdout.search(/\r?\n\r?\n/)
  const data = JSON.parse(stdout.slice(split))
  return { data, next: /rel="next"/.test(stdout.slice(0, split)) }
}
const p = await catalog(HOME, get)
if (!p.repos.length || p.more) throw new Error('Incomplete profile')
p.mode = 'snapshot'
for (const r of p.repos) {
  r.history = await history(HOME, r, get, undefined, 15)
  console.log(
    r.name,
    r.history.commits.length,
    r.history.releases.length,
    r.history.pulls.length,
    r.history.dependencies.length,
    r.history.gaps,
  )
}
await writeFile('public/data/' + HOME + '.json', JSON.stringify(p) + '\n')
