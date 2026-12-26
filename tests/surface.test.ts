import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { demo } from '../src/demo'
import { project, demoSurvey, fileAt, type City } from '../src/citydata/model'
import { cityClock, elevation, footprint, projection, terrainTiles } from '../src/surface/layout'

const profile = demo(1)
const repo = profile.repos[0]
const city = project(demoSurvey(repo, profile), 'demo', [])

test('surface layout is deterministic, district-ordered and fits a capped 400-building survey', () => {
  const files = Array.from({ length: 400 }, (_, i) => ({
    ...city.files[i % city.files.length],
    path: 'src/' + i + '.ts',
  }))
  const plan = footprint(files)
  assert.deepEqual(plan, footprint(files))
  assert.equal(new Set(plan.lots.map((l) => l.x + ',' + l.z)).size, 400)
  const districts = plan.lots.map((l) => l.file.directory)
  assert.equal(districts.filter((d, i) => d !== districts[i - 1]).length, new Set(districts).size)
  assert.ok(plan.blocks.every((b) => b.lots.length <= 9))
  assert.ok(plan.lots.every((l) => Math.hypot(l.x, l.z) < plan.radius - 3))
  assert.deepEqual(footprint([]).lots, [])
})

test('height reflects historical lines of code, including files that became smaller', () => {
  const before = city.files[0]
  const file = {
    ...before,
    created: 4,
    deleted: 0,
    lines: 5,
    changes: [
      { at: 4, sha: 'a', lines: 13000 },
      { at: 5, sha: 'b', lines: 5 },
    ],
  }
  const { max } = footprint([file])
  assert.equal(max, 13000)
  assert.ok(elevation(fileAt(file, 4)!.lines, max) > elevation(fileAt(file, 5)!.lines, max))
  assert.equal(elevation(max, max), 35.2)
  assert.ok(Number.isFinite(elevation(0, max)))
})

test('city clock preserves exact dates through construction, removal, issues and releases', () => {
  const clock = cityClock(repo, city, profile.asOf)
  const events = [
    repo.created,
    profile.asOf,
    ...city.files.flatMap((f) => [...f.changes.map((c) => c.at), f.deleted]),
    ...city.issues.map((i) => i.at),
    ...repo.history!.releases.map((r) => r.at),
  ]
  for (const date of events.filter((t) => t >= repo.created && t <= profile.asOf))
    assert.equal(clock.time(clock.position(date)), date)
  for (let n = 0; n < 100; n++) assert.ok(clock.time((n + 1) / 100) >= clock.time(n / 100))
  assert.equal(cityClock(repo, city, repo.created).time(0.7), repo.created)
})

test('quadtree terrain refines near ground without overlapping coarser patches', () => {
  const low = terrainTiles(80, 2, 0, 45)
  const high = terrainTiles(80, 450, 0, 45)
  assert.ok(low.length > high.length)
  assert.ok(low.some((t) => t.size === 32))
  assert.ok(!high.some((t) => t.size === 32))
  for (const [i, tile] of low.entries()) {
    for (const other of low.slice(i + 1)) {
      assert.ok(
        Math.max(Math.abs(tile.x - other.x), Math.abs(tile.z - other.z)) >=
          (tile.size + other.size) / 2,
      )
    }
  }
})

test('missing file data falls back to actual commit markers without source URLs', () => {
  const missing: City = {
    mode: 'fallback',
    files: [],
    gaps: [],
    issues: [],
    dependencies: [],
    asOf: profile.asOf,
  }
  const result = projection(repo, missing)
  assert.ok(result.files.length > 0 && result.files.length <= 180)
  assert.ok(
    result.files.every(
      (f) => !f.url && repo.history!.commits.some((c) => c.sha === f.changes[0].sha),
    ),
  )
  assert.deepEqual(projection({ ...repo, history: undefined }, missing).files, [])
  assert.equal(projection(repo, city), city)
})

test('all six Blender kits carry triangulated, normalized coordinates and facade materials', () => {
  const kit = JSON.parse(readFileSync('public/city/towers.json', 'utf8')) as number[][][]
  assert.equal(kit.length, 6)
  for (const [vertices, faces] of kit) {
    assert.equal(vertices.length % 3, 0)
    assert.equal(faces.length % 4, 0)
    assert.ok(vertices.every((v, i) => (i % 3 === 1 ? v >= 0 && v <= 1.01 : Math.abs(v) < 0.6)))
    assert.ok(
      faces.every(
        (v, i) => Number.isInteger(v) && v >= 0 && v < (i % 4 === 3 ? 6 : vertices.length / 3),
      ),
    )
  }
})
