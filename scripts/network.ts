// Bundle public relationships without any account credentials or private memberships.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { HOME, type Profile } from '../src/model'
import { publicGet } from '../src/data'
import { surveyPublic } from '../src/network/graph'
const p = JSON.parse(await readFile('public/data/' + HOME + '.json', 'utf8')) as Profile
if (p.login !== HOME || p.mode !== 'snapshot') throw new Error('Expected the starter snapshot')
const signal = new AbortController().signal
const survey = await surveyPublic(
  p,
  publicGet(signal, () => {}),
  signal,
  true,
)
if (survey.limited) throw new Error('Partial relationship data, keeping the previous snapshot')
await mkdir('public/network', { recursive: true })
await writeFile('public/network/' + HOME + '.json', JSON.stringify(survey) + '\n')
console.log(
  survey.branches.length +
    ' public fork branches, ' +
    survey.memberships.length +
    ' public memberships',
)
