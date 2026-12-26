import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demo } from '../src/demo'
import { Pilot, stick, orbitRadius, sun, system, type Command } from '../src/flight/navigation'
import { design } from '../src/flight/ship'

const idle: Command = { yaw: 0, pitch: 0, thrust: 0, brake: false, boost: false }
const sample = demo(60)
const worlds = system(sample.repos, sample.asOf)

function simulate(pilot: Pilot, seconds: number, inputs: Partial<Command> = {}) {
  const cmd = { ...idle, ...inputs }
  let landings = 0
  for (let frame = 0; frame < Math.ceil(seconds * 30); frame++)
    if (pilot.step(1 / 30, cmd)) landings++
  return landings
}

test('flight destinations respect the date, deduplicate featured worlds and support empty profiles', () => {
  const first = Math.min(...sample.repos.map((r) => r.created))
  assert.deepEqual(system(sample.repos, first - 1), [])
  assert.deepEqual(system([], sample.asOf), [])
  assert.deepEqual(
    new Set(system(sample.repos, first).map((w) => w.repo)),
    new Set(sample.repos.filter((r) => r.created === first)),
  )
  assert.deepEqual(worlds, system([...sample.repos].reverse(), sample.asOf))
  assert.deepEqual(new Set(worlds.map((w) => w.repo)), new Set(sample.repos))
  assert.equal(worlds.length, sample.repos.length)
  const one = system(sample.repos.slice(0, 1), sample.asOf)
  assert.equal(new Pilot(one, true).target.repo, sample.repos[0])
})

test('large flight maps keep ship arrivals clear of every other body', () => {
  const many = demo(1000)
  const map = system(many.repos, many.asOf)
  const pilot = new Pilot(map, true)
  for (const w of map) {
    for (const obstacle of pilot.obstacles)
      if (obstacle !== w)
        assert.ok(w.center.distanceTo(obstacle.center) > orbitRadius(w) + obstacle.radius + 4)
  }
  assert.ok(pilot.obstacles.includes(sun))
})

test('a profile has a stable ship regardless of login capitalization', () => {
  assert.deepEqual(design('Orbital-Lab'), design('orbital-lab'))
  assert.notDeepEqual(design('Orbital-Lab'), design('Orbital-Labs'))
})

test('manual flight can turn, boost, reverse, brake and safely stop at a planet', () => {
  const pilot = new Pilot(worlds, true)
  simulate(pilot, 0.5, { thrust: 1, yaw: 1, pitch: 1, boost: true })
  assert.ok(pilot.speed > 35)
  assert.ok(pilot.position.x > 0 && pilot.position.y > 0 && pilot.position.z < 0)
  assert.ok(pilot.bank < 0)
  simulate(pilot, 1, { thrust: -1 })
  assert.ok(pilot.speed < 0)
  simulate(pilot, 1 / 30, { brake: true })
  assert.equal(pilot.speed, 0)
  const parked = new Pilot(worlds, true, worlds[0].repo)
  assert.equal(parked.mode, 'In orbit')
  simulate(parked, 2, { thrust: 1, boost: true })
  assert.ok(Math.abs(parked.altitude - 4) < 1e-6)
  assert.equal(parked.speed, 0)
  const behind = parked.forward.clone().multiplyScalar(9)
  const clearance = parked.cameraClearance(behind)
  assert.ok(Math.abs(9 * clearance - 3.5) < 1e-6)
  assert.equal(parked.cameraClearance(behind.negate()), 1)
})

test('autopilot flies to a selected destination and gives way to manual steering', () => {
  for (const w of worlds.slice(0, 10)) {
    const pilot = new Pilot(worlds, true)
    pilot.select(w)
    pilot.autopilot()
    assert.equal(pilot.mode, 'Autopilot')
    simulate(pilot, 10)
    assert.equal(pilot.mode, 'In orbit', w.repo.name)
    assert.equal(pilot.speed, 0)
  }
  const manual = new Pilot(worlds, true)
  manual.autopilot()
  manual.steer(0.1, 0.2)
  assert.equal(manual.mode, 'Manual')
})

test('hyperspace reaches orbit, landing fires only once, and braking cancels an approach', () => {
  const pilot = new Pilot(worlds, true)
  pilot.select(worlds.at(-1)!)
  pilot.jump()
  assert.equal(pilot.mode, 'Hyperspace')
  simulate(pilot, 0.8)
  assert.ok(pilot.warp > 0.95)
  simulate(pilot, 1)
  assert.equal(pilot.mode, 'In orbit')
  assert.equal(pilot.warp, 0)
  pilot.land()
  assert.equal(pilot.mode, 'Approach')
  simulate(pilot, 1 / 30, { brake: true })
  assert.equal(pilot.landing, false)
  pilot.land()
  assert.equal(simulate(pilot, 3), 1)
  assert.equal(simulate(pilot, 3), 0)
})

test('a distant landing with reduced motion emits no warp, banking or descent animation', () => {
  const pilot = new Pilot(worlds, false)
  pilot.select(worlds.at(-1)!)
  pilot.land()
  let landed = false
  for (let frame = 0; frame < 60; frame++) {
    if (pilot.step(1 / 30, idle)) landed = true
    assert.equal(pilot.warp, 0)
    assert.equal(pilot.approach, 0)
    assert.equal(pilot.bank, 0)
  }
  assert.ok(landed)
})

test('point steering has a neutral center, progressive response and a bounded diagonal', () => {
  assert.deepEqual(stick(0.055, 0.055), { yaw: 0, pitch: 0 })
  assert.ok(stick(0.3, 0).yaw > 0 && stick(0.3, 0).yaw < stick(0.6, 0).yaw / 2)
  const corner = stick(-3, 4)
  assert.equal(corner.yaw, -0.6)
  assert.equal(corner.pitch, 0.8)
  const pilot = new Pilot(worlds, true)
  pilot.steer(0.72, -0.3)
  assert.equal(pilot.yaw, 0)
  simulate(pilot, 0.1)
  assert.ok(pilot.yaw > 0 && pilot.yaw < 0.72)
  simulate(pilot, 1)
  assert.ok(Math.abs(pilot.yaw - 0.72) < 0.002 && Math.abs(pilot.pitch + 0.3) < 0.002)
  simulate(pilot, 0.5, { thrust: 1, yaw: 1 })
  simulate(pilot, 0.1, { brake: true, thrust: 1 })
  assert.equal(pilot.speed, 0)
})
test('one action steers, avoids other bodies and stops at the requested planet', () => {
  for (const origin of worlds.slice(0, 6)) {
    for (const to of worlds.slice(0, 12)) {
      if (to === origin) continue
      const pilot = new Pilot(worlds, true, origin.repo)
      pilot.flyTo(to)
      assert.equal(pilot.mode, 'Autopilot')
      simulate(pilot, 18)
      assert.equal(pilot.mode, 'In orbit', origin.repo.name + ' to ' + to.repo.name)
      assert.equal(pilot.speed, 0)
      assert.equal(pilot.target, to)
    }
  }
})
