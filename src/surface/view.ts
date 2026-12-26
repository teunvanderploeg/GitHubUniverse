import * as T from 'three'
import { fileAt, type City } from '../citydata/model'
import { hash, type Repo } from '../model'
import { Horizon } from './horizon'
import { Skyline, type fetchKit } from './skyline'
import { DECK, PITCH, clamp, footprint, type Lot, type Plan } from './layout'

const ease = (x: number) => {
  x = clamp(x, 0, 1)
  return x * x * (3 - 2 * x)
}
type Pose = { x: number; y: number; z: number; yaw: number; pitch: number; range: number }

export class View {
  plan: Plan
  flat: boolean
  walking = false
  fly = false
  ready = false
  private goal: Pose
  private aim: Pose
  private renderer?: T.WebGLRenderer
  private skyline?: Skyline
  private horizon?: Horizon
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(54, 1, 0.075, 2400)
  private ray = new T.Raycaster()
  private pointer = new T.Vector2()
  private ctx?: CanvasRenderingContext2D
  private width = 0
  private height = 0
  private last = 0
  private at = 0
  private start = 0
  private depart = 0
  private age = 0
  private canvas: HTMLCanvasElement
  private motion: boolean
  private exit: () => void
  private keys = new Set<string>()
  private dirty = true
  constructor(
    canvas: HTMLCanvasElement,
    repo: Repo,
    city: City,
    kit: Awaited<ReturnType<typeof fetchKit>> | undefined,
    motion: boolean,
    exit: () => void,
  ) {
    this.canvas = canvas
    this.motion = motion
    this.exit = exit
    if (kit) {
      const context = canvas.getContext('webgl2', { antialias: true, alpha: false })
      if (context)
        this.renderer = new T.WebGLRenderer({ canvas, context, antialias: true, alpha: false })
    }
    if (this.renderer && kit) {
      this.horizon = new Horizon(this.scene, repo, () => this.invalidate())
      this.skyline = new Skyline(this.scene, repo, city, kit)
      const light = new T.DirectionalLight(0xffddb4, 3)
      light.position.set(-5, 3, -4)
      this.scene.add(new T.AmbientLight(0xbde9ff, 1.3), light)
      this.plan = this.skyline.plan
    } else {
      this.ctx = canvas.getContext('2d')!
      this.plan = footprint(city.files)
    }
    this.flat = !this.renderer
    this.goal = this.home()
    this.aim = { ...this.goal }
  }
  private home() {
    const mobile = this.canvas.clientWidth < this.canvas.clientHeight
    const scale = mobile
      ? this.flat
        ? 1.5
        : Math.min(2.68, (1.24 * this.canvas.clientHeight) / this.canvas.clientWidth)
      : 1.47
    return {
      x: 0,
      y: 13,
      z: 0,
      yaw: mobile ? 0.72 : 0.48,
      pitch: 0.16,
      range: Math.max(55, this.plan.radius * scale),
    }
  }
  survey(at: number) {
    this.dirty = true
    this.skyline?.survey(at)
    this.at = at
  }
  reset() {
    this.walking = false
    this.fly = false
    this.goal = this.home()
    this.dirty = true
  }
  street() {
    this.walking = !this.walking
    this.fly = false
    const b = this.plan.blocks.find((block) => block.lots.some((l) => fileAt(l.file, this.at)))
    this.goal =
      this.walking && b
        ? { x: b.x + 3.5, y: 1.955, z: b.z + 10.5, yaw: 0, pitch: -0.085, range: 0.001 }
        : this.home()
    this.dirty = true
  }
  focus(lot: Lot) {
    const h = this.skyline?.height(lot) ?? 10
    this.fly = this.walking = false
    this.goal = {
      x: lot.x,
      y: DECK + h * 0.54,
      z: lot.z,
      yaw: this.goal.yaw,
      pitch: 0.42,
      range: this.flat ? Math.max(20, this.plan.radius * 0.48) : Math.max(16, h * 1.35),
    }
    this.dirty = true
  }
  leave() {
    if (!this.motion || this.flat) {
      this.exit()
      return
    }
    if (!this.depart) {
      this.depart = performance.now()
      this.reset()
    }
  }
  key(key: string, down: boolean) {
    if (down) this.keys.add(key)
    else this.keys.delete(key)
  }
  clear() {
    this.keys.clear()
  }
  zoom(dy: number) {
    this.dirty = true
    if (this.walking) {
      this.move(0, clamp(-dy * 0.035, -0.55, 0.55))
      return
    }
    this.goal.range = clamp(
      this.goal.range * Math.exp(clamp(dy, -300, 300) * 0.00165),
      6,
      Math.max(196, this.home().range * 1.36),
    )
  }
  drag(dx: number, dy: number, pan: boolean) {
    this.dirty = true
    const g = this.goal
    if (pan || this.flat) {
      const amount = this.walking ? 0.022 : g.range / this.height
      this.move(-dx * amount, dy * amount)
    } else {
      g.yaw -= dx * 0.005
      g.pitch = clamp(g.pitch + dy * 0.004, this.walking ? -1.35 : -0.13, this.walking ? 1 : 1.48)
    }
  }
  private move(side: number, forward: number) {
    const g = this.goal
    const a = this.flat ? 0 : g.yaw
    const proposedX = g.x + Math.cos(a) * side - Math.sin(a) * forward
    const proposedZ = g.z - Math.sin(a) * side - Math.cos(a) * forward
    const bound = this.plan.radius + 1
    if (this.walking) {
      const built = (b: Plan['blocks'][number]) => b.lots.some((l) => l.file.created <= this.at)
      const road = (x: number, z: number) =>
        this.plan.blocks.some((b) => {
          const dx = x - b.x,
            dz = z - b.z
          if (Math.max(Math.abs(dx), Math.abs(dz)) > 16 || !built(b)) return false
          if (Math.abs(dx) < 11.5 && Math.abs(dz) < 11.5)
            return !b.lots.some(
              (l) => Math.abs(l.x - x) < 3 && Math.abs(l.z - z) < 3 && fileAt(l.file, this.at),
            )
          // Pedestrians can change districts along the same narrow bridges shown in the scene.
          const east = dx > 11 && Math.abs(Math.abs(dz) - 3.5) < 0.65
          const south = dz > 11 && Math.abs(Math.abs(dx) - 3.5) < 0.65
          if (!(east || south)) return false
          return this.plan.blocks.some(
            (other) =>
              other.x === b.x + (east ? PITCH : 0) &&
              other.z === b.z + (south ? PITCH : 0) &&
              built(other),
          )
        })
      if (road(proposedX, g.z)) g.x = proposedX
      if (road(g.x, proposedZ)) g.z = proposedZ
    } else {
      g.x = clamp(proposedX, -bound, bound)
      g.z = clamp(proposedZ, -bound, bound)
    }
    this.dirty = true
  }
  private mapScale() {
    return (Math.min(this.width, this.height) * 0.58) / this.aim.range
  }
  pick(x: number, y: number) {
    if (this.flat) {
      const dx = this.aim.x + (x - this.width / 2) / this.mapScale()
      const dz = this.aim.z + (y - this.height / 2) / this.mapScale()
      return this.plan.lots.find(
        (l) => Math.abs(l.x - dx) < 3.25 && Math.abs(l.z - dz) < 3.25 && fileAt(l.file, this.at),
      )
    }
    this.ray.setFromCamera(
      this.pointer.set((x / this.width) * 2 - 1, 1 - (y / this.height) * 2),
      this.camera,
    )
    return this.skyline!.pick(this.ray)
  }
  private diagram(active: Lot | undefined) {
    const ctx = this.ctx!,
      zoom = this.mapScale(),
      w = this.width,
      h = this.height
    const background = ctx.createRadialGradient(w / 2, h / 2, 24, w / 2, h / 2, w)
    background.addColorStop(0, '#1c3554')
    background.addColorStop(1, '#060c20')
    ctx.fillStyle = background
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w / 2 - this.aim.x * zoom, h / 2 - this.aim.z * zoom)
    ctx.scale(zoom, zoom)
    ctx.strokeStyle = '#529bc2'
    ctx.lineWidth = 0.21
    ctx.beginPath()
    ctx.arc(0, 0, this.plan.radius + 6, 0, Math.PI * 2)
    ctx.stroke()
    for (const block of this.plan.blocks) {
      ctx.fillStyle = '#06192f'
      ctx.fillRect(block.x - 11.6, block.z - 11.6, 23.2, 23.2)
      ctx.strokeRect(block.x - 11.6, block.z - 11.6, 23.2, 23.2)
    }
    for (const lot of this.plan.lots) {
      const state = fileAt(lot.file, this.at)
      if (!state) continue
      const size = 2.7 + (Math.log1p(state.lines) / Math.log1p(this.plan.max)) * 3.25
      ctx.fillStyle =
        active === lot ? '#fff' : `hsl(${(hash(lot.file.directory) % 170) + 128} 83% 70%)`
      ctx.beginPath()
      ctx.roundRect(lot.x - size * 0.5, lot.z - size * 0.5, size, size, 0.5)
      ctx.fill()
    }
    ctx.restore()
  }
  private updateControls(dt: number) {
    if (this.fly) {
      this.goal.yaw += dt * 0.106
      this.dirty = true
    }
    if (!this.keys.size) return
    const press = (k: string) => Number(this.keys.has(k))
    const speed =
      (this.walking ? 4 : Math.max(8, this.goal.range * 0.55)) * dt * (press('shift') ? 2 : 1)
    this.move((press('d') - press('a')) * speed, (press('w') - press('s')) * speed)
    this.drag(
      (press('arrowright') - press('arrowleft')) * dt * 240,
      (press('arrowup') - press('arrowdown')) * dt * (this.walking ? -210 : 210),
      false,
    )
    this.zoom((press('-') - press('=') - press('+')) * dt * 710)
    if (!this.walking) this.goal.y = clamp(this.goal.y + (press('e') - press('q')) * speed, 1.6, 90)
  }
  draw(ms: number, active: Lot | undefined) {
    if (!this.start) this.start = ms
    const dt = this.last ? clamp((ms - this.last) * 0.001, 0, 0.1) : 0
    const { clientWidth: w, clientHeight: h } = this.canvas
    if (!w || !h) return
    if (this.width !== w || this.height !== h) {
      if (this.last && !this.walking && this.width !== w) this.goal = this.home()
      this.width = w
      this.height = h
      if (this.renderer) {
        this.renderer.setPixelRatio(Math.min(1.7, devicePixelRatio, Math.sqrt(2350000 / (w * h))))
        this.renderer.setSize(w, h, false)
        this.camera.aspect = w / h
        this.camera.fov = w < h ? 68 : 54
        this.camera.updateProjectionMatrix()
      } else {
        this.canvas.width = w * devicePixelRatio
        this.canvas.height = h * devicePixelRatio
        this.ctx!.scale(devicePixelRatio, devicePixelRatio)
      }
      this.dirty = true
    }
    const landing = this.motion && !this.flat ? 1 - ease((ms - this.start) / 3200) : 0
    const departing = this.depart ? ease((ms - this.depart) / 1430) : 0
    if (departing >= 1) {
      this.exit()
      return
    }
    this.ready = landing < 0.02 && !this.depart
    this.updateControls(dt)
    let moving = false
    for (const key of Object.keys(this.goal) as (keyof Pose)[]) {
      const difference = this.goal[key] - this.aim[key]
      const blend =
        this.motion && Math.abs(difference) > 0.0001
          ? 1 - Math.exp(-dt * (this.walking ? 21 : 7))
          : 1
      this.aim[key] += difference * blend
      if (blend < 1) moving = true
    }
    if (this.dirty || moving || (this.motion && !this.flat)) {
      this.dirty = false
      if (this.flat) this.diagram(active)
      else {
        const p = this.aim,
          cam = this.camera
        const rise = Math.max(landing, departing)
        const yaw = p.yaw + rise * 1.8,
          pitch = p.pitch + (1.27 - p.pitch) * rise
        const range = p.range + rise * (265 + this.plan.radius)
        const horizontal = Math.cos(pitch) * range
        cam.position.set(
          p.x + Math.sin(yaw) * horizontal,
          Math.max(1.5, p.y + Math.sin(pitch) * range),
          p.z + Math.cos(yaw) * horizontal,
        )
        cam.lookAt(p.x, p.y, p.z)
        cam.updateMatrixWorld()
        if (this.motion) this.age += dt
        this.skyline!.step(dt, this.age, active, !this.last || !this.motion, cam)
        this.horizon!.before(
          this.renderer!,
          cam,
          this.plan.radius,
          this.age,
          ease((rise - 0.32) / 0.64),
          !this.motion,
        )
        this.renderer!.render(this.scene, cam)
      }
    }
    this.last = ms
  }
  invalidate() {
    this.dirty = true
  }
  dispose() {
    this.skyline?.dispose()
    this.horizon?.dispose()
    const materials = new Set<T.Material>()
    const geometry = new Set<T.BufferGeometry>()
    this.scene.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose()
      if (o instanceof T.Mesh) {
        geometry.add(o.geometry)
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m)
      }
    })
    materials.forEach((m) => m.dispose())
    geometry.forEach((g) => g.dispose())
    this.renderer?.dispose()
  }
}
