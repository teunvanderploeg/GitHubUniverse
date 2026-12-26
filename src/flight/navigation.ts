import { MathUtils, Vector3 } from 'three'
import { hash, order, random, type Repo } from '../model'

export interface Body {
  center: Vector3
  radius: number
}
export interface World extends Body {
  repo: Repo
}

export const sun: Body = { center: new Vector3(39, 45, -220), radius: 10 }
export const detailRange = 730
const opening = [
  [-17, 13, -95, 21],
  [59, 7, -145, 18],
  [-115, -12, -164, 15],
  [-113, 61, -211, 9],
  [137, -16, -186, 11],
  [-87, -52, -239, 7],
  [112, 64, -218, 8],
]

// A sparse spiral beyond the opening view. Each shell adds capacity in proportion to
// its circumference. Heights vary within a slot, so adjacent safety volumes stay disjoint.
export function system(repos: Repo[], at: number): World[] {
  const sorted = order(repos.filter((r) => r.created <= at))
  const front = ['Swift', 'TypeScript', 'Rust'].map((language) =>
    sorted.find((r) => r.language === language),
  )
  const visible = [...new Set([...front.filter((r): r is Repo => !!r), ...sorted])]
  let distance = 825,
    slot = 0,
    slots = 51,
    phase = 1
  return visible.map((repo, i) => {
    const rng = random(hash(repo.name))
    if (i < opening.length) {
      const [x, y, z, radius] = opening[i]
      return { repo, center: new Vector3(x, y, z), radius }
    }
    if (slot >= slots) {
      slot = 0
      distance += 100
      slots = Math.floor((Math.PI * distance) / 50)
      phase += 2.4
    }
    const a = phase + (Math.PI * 2 * slot++) / slots
    const center = new Vector3(
      Math.sin(a) * distance,
      (rng() - 0.5) * Math.min(560, distance * 0.68),
      Math.cos(a) * distance,
    )
    return { repo, center, radius: 8 + Math.round(rng() * 12) }
  })
}

export type Command = { yaw: number; pitch: number; thrust: number; brake: boolean; boost: boolean }
const { clamp, damp } = MathUtils
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const halfTurn = Math.PI * 0.499
export const orbitRadius = (body: Body) => body.radius * 2.55 + 1

// Mouse flight is a spring-centred stick. A neutral zone lets you fly straight
// without finding an exact pixel. Keep diagonal turns within the same envelope.
export function stick(x: number, y: number) {
  const d = Math.hypot(x, y)
  if (d <= 0.105) return { yaw: 0, pitch: 0 }
  const magnitude = Math.pow(Math.min(1, (d - 0.105) / 0.895), 1.4)
  return { yaw: (x * magnitude) / d, pitch: (y * magnitude) / d }
}

export class Pilot {
  readonly position = new Vector3()
  readonly forward = new Vector3(0, 0, -1)
  readonly obstacles: Body[]
  private readonly ray = new Vector3()
  private readonly offset = new Vector3()
  private readonly avoid = new Vector3()
  private readonly safePoint = new Vector3()
  private readonly flightStart = new Vector3()
  private bypass?: Body
  private jumping = false
  private requested = false
  private elapsed = 0
  private duration = 0
  private dive = 0
  private arrived = false
  private yawRate = 0
  private pitchRate = 0
  private heading?: { yaw: number; pitch: number }
  yaw = 0
  pitch = 0
  bank = 0
  speed = 0
  warp = 0
  approach = 0
  auto = false
  target: World
  constructor(
    readonly worlds: World[],
    readonly motion: boolean,
    selected?: Repo,
  ) {
    if (!worlds.length) throw new RangeError('No destinations')
    this.obstacles = [sun, ...worlds]
    const current = worlds.find((world) => world.repo.name === selected?.name)
    this.target = current ?? worlds[0]
    if (current) this.arrive()
  }
  get distance() {
    return this.position.distanceTo(this.target.center)
  }
  get altitude() {
    return Math.max(0, this.distance - this.target.radius)
  }
  get nearby() {
    return this.distance <= orbitRadius(this.target) + 2
  }
  get mode() {
    if (this.jumping) return 'Hyperspace'
    if (this.dive) return 'Descending'
    if (this.requested) return 'Approach'
    if (this.auto) return 'Autopilot'
    if (this.nearby) return 'In orbit'
    return 'Manual'
  }
  get landing() {
    return this.requested
  }
  get transit() {
    return this.jumping || this.dive > 0
  }
  cancel() {
    this.auto = this.requested = this.jumping = false
    this.warp = this.approach = this.dive = 0
    this.bypass = undefined
    this.heading = undefined
  }
  flyTo(world: World) {
    if (this.transit) return
    this.cancel()
    this.target = world
    this.auto = true
  }
  select(world: World) {
    this.cancel()
    this.target = world
    this.speed = 0
  }
  autopilot() {
    const busy = this.auto || this.transit
    this.cancel()
    this.auto = !busy
    if (busy) this.speed = 0
  }
  jump(land = false) {
    this.cancel()
    this.requested = land
    this.speed = 0
    this.elapsed = 0
    this.duration = this.motion ? 1.64 : 0.3
    this.jumping = true
  }
  land() {
    if (this.requested) {
      this.cancel()
      this.speed = 0
      return
    }
    if (this.distance > 210) {
      this.jump(true)
      return
    }
    this.cancel()
    this.auto = true
    this.requested = true
  }
  // Choose an arrival on the illuminated side with an oblique view of the terminator.
  private arrive() {
    const { center } = this.target
    const dir = this.ray.subVectors(sun.center, center).normalize()
    const tangent = this.offset.crossVectors(dir, new Vector3(0, 1, 0)).normalize()
    dir.multiplyScalar(0.57).addScaledVector(tangent, 0.82).normalize()
    this.position.copy(center).addScaledVector(dir, orbitRadius(this.target))
    this.face(dir.negate(), Infinity)
    this.speed = 0
    this.yawRate = this.pitchRate = this.bank = 0
    this.updateDirection()
  }
  private face(direction: Vector3, rate: number) {
    const dx = wrap(Math.atan2(direction.x, -direction.z) - this.yaw)
    const dy = Math.asin(clamp(direction.y, -1, 1)) - this.pitch
    this.yaw += clamp(dx, -rate, rate)
    this.pitch += clamp(dy, -rate, rate)
    return dx
  }
  private updateDirection() {
    this.pitch = clamp(this.pitch, -halfTurn, halfTurn)
    this.forward.set(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    )
  }
  steer(x: number, y: number) {
    if (this.transit) return
    this.cancel()
    this.heading = { yaw: this.yaw + x, pitch: clamp(this.pitch + y, -halfTurn, halfTurn) }
  }
  // When leaving the surface, a chase camera can hit terrain behind the ship.
  // Pull the camera forward to the nearest safe position along its sightline.
  cameraClearance(offset: Vector3) {
    const lengthSq = offset.lengthSq()
    if (lengthSq < 1 || this.transit) return 1
    let scale = 1
    for (const body of this.obstacles) {
      const rel = this.offset.subVectors(body.center, this.position)
      const along = rel.dot(offset)
      if (along <= 0) continue
      const gap = rel.lengthSq() - (body.radius + 0.5) ** 2
      const discriminant = along ** 2 - lengthSq * gap
      if (discriminant <= 0) continue
      scale = Math.min(scale, (along - Math.sqrt(discriminant)) / lengthSq)
    }
    return Math.max(0.01, scale)
  }
  // Return a normalized steering direction, holding a waypoint until the ship has
  // a clear line around a planet. Avoids a left/right oscillation at the limb.
  private route() {
    const dir = this.ray.subVectors(this.target.center, this.position)
    const distance = dir.length()
    dir.normalize()
    let nearest = distance
    let blocked: Body | undefined
    for (const body of this.obstacles) {
      if (body === this.target) continue
      const rel = this.offset.subVectors(body.center, this.position)
      const along = rel.dot(dir)
      if (along <= 0 || along >= nearest) continue
      const clearance = body.radius + 7
      if (rel.lengthSq() - along * along < clearance * clearance) {
        nearest = along
        blocked = body
      }
    }
    if (blocked) {
      if (this.bypass !== blocked) {
        this.bypass = blocked
        const normal = this.avoid
          .subVectors(this.position, blocked.center)
          .addScaledVector(dir, nearest)
        if (normal.lengthSq() < 0.01) normal.set(0, 1, 0)
        this.safePoint
          .copy(blocked.center)
          .addScaledVector(normal.normalize(), (blocked.radius + 8) * 1.6)
      }
      dir.subVectors(this.safePoint, this.position).normalize()
    } else this.bypass = undefined
    return dir
  }
  // Keep the entire craft above the physical surface, including during boost and reverse.
  private avoidCollision() {
    for (const body of this.obstacles) {
      const clearance = body.radius + 4
      if (this.position.distanceToSquared(body.center) >= clearance ** 2) continue
      const out = this.offset.subVectors(this.position, body.center).normalize()
      this.position.copy(body.center).addScaledVector(out, clearance)
      this.speed = 0
    }
  }
  step(dt: number, input: Command) {
    if (this.arrived) return false
    dt = clamp(dt, 0, 0.06)
    if (input.brake) {
      this.cancel()
      this.pitchRate = this.yawRate = 0
      this.speed = 0
      this.bank = damp(this.bank, 0, 9, dt)
      return false
    }
    if (this.jumping) {
      const before = this.elapsed / this.duration
      this.elapsed += dt
      const fraction = Math.min(1, this.elapsed / this.duration)
      this.warp = this.motion ? Math.sin(Math.PI * fraction) ** 1.5 : 0
      if (before < 0.5 && fraction >= 0.5) this.arrive()
      if (fraction >= 1) {
        this.jumping = false
        this.warp = 0
        this.auto = this.requested
      }
      return false
    }
    if (this.dive > 0) {
      this.dive = Math.min(1, this.dive + dt / (this.motion ? 1.4 : 0.24))
      this.approach = this.motion ? this.dive : 0
      const goal = this.offset.subVectors(this.flightStart, this.target.center).normalize()
      this.position
        .copy(this.target.center)
        .addScaledVector(goal, 1.04 * this.target.radius)
        .lerp(this.flightStart, 1 - this.approach ** 2)
      if (this.dive === 1) {
        this.arrived = true
        return true
      }
      return false
    }
    if (input.thrust || input.yaw || input.pitch) this.cancel()
    let turn = input.yaw
    if (this.auto) {
      const goal = this.route()
      const angle = Math.acos(clamp(this.forward.dot(goal), -1, 1))
      const rate = Math.min(2.28 * dt, angle * (1 - Math.exp(-7 * dt)))
      this.yawRate = this.pitchRate = 0
      turn = clamp(this.face(goal, rate) * 2, -1, 1)
      this.updateDirection()
      const gap = this.distance - orbitRadius(this.target)
      const alignment = this.forward.dot(goal)
      const demand = clamp(gap * 1.7, 0, Math.min(198, Math.max(60, this.distance * 0.42)))
      this.speed = damp(this.speed, demand * MathUtils.smoothstep(alignment, 0.78, 0.994), 5.5, dt)
      if (gap <= 0.58 && alignment > 0.999) {
        this.speed = 0
        this.auto = false
        if (this.requested) {
          this.flightStart.copy(this.position)
          this.dive = 0.001
        }
      }
    } else {
      if (this.heading) {
        const dx = wrap(this.heading.yaw - this.yaw),
          dy = this.heading.pitch - this.pitch
        this.yawRate = this.pitchRate = 0
        turn = clamp(dx * 2.7, -1, 1)
        this.yaw += dx * (1 - Math.exp(-7.8 * dt))
        this.pitch += dy * (1 - Math.exp(-7.8 * dt))
        if (Math.hypot(dx, dy) < 0.001) this.heading = undefined
      } else {
        this.yawRate = damp(this.yawRate, input.yaw * 1.67, input.yaw ? 9 : 14, dt)
        this.pitchRate = damp(this.pitchRate, input.pitch * 1.24, input.pitch ? 9 : 14, dt)
        this.yaw += this.yawRate * dt
        this.pitch += this.pitchRate * dt
        turn = this.yawRate / 1.67
      }
      this.updateDirection()
      const thrust = input.thrust > 0 ? (input.boost ? 105 : 35) : input.thrust * 17
      this.speed = damp(this.speed, thrust, input.thrust ? 2.45 : 3.1, dt)
      if (Math.abs(this.speed) < 0.04) this.speed = 0
    }
    this.bank = damp(this.bank, this.motion ? -0.46 * turn : 0, 4.7, dt)
    this.position.addScaledVector(this.forward, this.speed * dt)
    this.avoidCollision()
    return false
  }
}
