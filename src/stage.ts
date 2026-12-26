import { Nebula } from './nebula'
import { activity, order, routes, type Profile, type Repo } from './model'
import { biome } from './palette'
import { orbitSchedule, position, type Position } from './layout'
import type { Universe } from './worlds'
type Body = Position & { repo: Repo; z: number; index: number }
const tau = 2 * Math.PI
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const circle = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, tau)
  ctx.fill()
}
export class Stage {
  sky = new Image()
  nebula = document.querySelector<HTMLCanvasElement>('#nebula')!
  clouds = new Nebula(this.nebula, () => (this.dirty = true))
  effects = true
  private directed = false
  private pulses = new Map<string, { time: number; kind: string }>()
  private previousZoom = 1
  private initialYaw = 0
  space = document.querySelector<HTMLCanvasElement>('#space')!
  lines = document.querySelector<HTMLCanvasElement>('#lines')!
  ctx = this.lines.getContext('2d')!
  ui = document.querySelector<HTMLElement>('#labels')!
  gpu?: Universe
  profile!: Profile
  sorted: Repo[] = []
  paths: ReturnType<typeof routes> = []
  now = 0
  revision = 0
  labels = true
  pathsOn = true
  tracks = true
  motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
  time = 0
  dirty = true
  w = 0
  h = 0
  mobile = false
  private points: Body[] = []
  private tags = new Map<Repo, HTMLButtonElement>()
  private poses = new Map<Repo, Position & { index: number }>()
  private seat = orbitSchedule([])
  private aimed?: Repo
  private target = 0
  private flight = 0
  private spin = 0
  private yaw = 0
  private lift = 0
  private focusZoom = 1
  private zoom = 1
  private scale = 1
  private drag?: { x: number; y: number; id: number; distance: number }
  private touch = new Map<number, [number, number]>()
  private pinch = 0
  private indicator = document.querySelector<HTMLElement>('#zoom')!
  constructor(
    public select: (repo: Repo) => void,
    public fallback: () => void,
  ) {
    this.sky.src = './sky.webp'
    this.sky.onload = () => (this.dirty = true)
    window.addEventListener('resize', () => this.resize())
    this.resize()
    this.controls()
  }
  async init(flat: boolean) {
    if (!flat)
      try {
        const { Universe } = await import('./worlds')
        this.gpu = new Universe(this.space, () => (this.dirty = true))
        if (this.gpu.software) this.effects = false
        this.resize()
        void this.clouds.init().catch(() => (this.nebula.hidden = true))
        this.space.addEventListener('webglcontextlost', () => {
          this.gpu = undefined
          this.fallback()
          this.dirty = true
        })
      } catch {
        this.fallback()
      }
    else this.fallback()
  }
  resize() {
    this.w = innerWidth
    this.h = innerHeight
    this.mobile = this.w < 740
    const ratio = Math.min(devicePixelRatio, 2)
    this.lines.width = this.w * ratio
    this.lines.height = this.h * ratio
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    this.gpu?.resize(this.w, this.h)
    this.poses.clear()
    this.tags.clear()
    this.ui.replaceChildren()
    this.dirty = true
  }
  set(p: Profile, at: number) {
    this.gpu?.clear()
    this.pulses.clear()
    this.tags.clear()
    this.ui.replaceChildren()
    this.profile = p
    this.sorted = order(p.repos)
    this.seat = orbitSchedule(this.sorted)
    this.aimed = undefined
    this.target = this.flight = 0
    this.poses.clear()
    this.scale = 1
    this.reset()
    this.refresh(at)
  }
  refresh(at: number) {
    this.paths = routes(this.sorted)
    this.seek(at)
  }
  seek(at: number) {
    this.now = at
    this.revision++
    this.dirty = true
  }
  pulse(name: string, kind: string) {
    this.pulses.set(name, { time: this.time, kind })
    this.dirty = true
  }
  direct(repo?: Repo, part?: number) {
    if (part === undefined) {
      this.directed = false
      this.yaw = this.initialYaw
      this.target = this.flight = 0
      this.aimed = undefined
      this.dirty = true
      return
    }
    if (!this.directed) this.initialYaw = this.yaw
    this.directed = true
    const ease = (x: number) => {
      const a = clamp(x, 0, 1)
      return a * a * (3 - 2 * a)
    }
    const close = repo && repo.created <= this.now
    this.aimed = close ? repo : undefined
    const zoom = this.motion ? ease((part - 0.2) * 4.4) * (1 - ease((part - 0.83) * 5.9)) : 1
    this.flight = this.target = close ? zoom : 0
    this.focusZoom = this.motion ? 1.09 + part * 0.1 : 1
    this.spin = this.motion ? part * 0.72 : 0
    this.yaw = this.initialYaw + (this.motion ? Math.sin(part * Math.PI) * 0.11 : 0)
  }
  focus(r?: Repo) {
    if (r) {
      this.aimed = r
      this.spin = 0
      this.focusZoom = 1
    }
    this.target = r ? 1 : 0
    this.dirty = true
  }
  reset() {
    this.yaw = this.lift = this.spin = 0
    this.zoom = 1
    this.dirty = true
  }
  adjust(k: number) {
    if (this.target) this.focusZoom = clamp(this.focusZoom * k, 0.67, 1.42)
    else this.zoom = clamp(this.zoom * k, 0.25, 3.8)
    this.dirty = true
  }
  private hit(x: number, y: number) {
    return this.points
      .filter((p) => Math.hypot(x - p.x, y - p.y) < Math.max(14, p.r + 4))
      .sort((a, b) => b.z - a.z)[0]
  }
  private controls() {
    const el = this.space
    el.onwheel = (e) => {
      e.preventDefault()
      this.adjust(Math.exp(-clamp(e.deltaY, -140, 140) * 0.002))
    }
    el.onpointerdown = (e) => {
      this.touch.set(e.pointerId, [e.clientX, e.clientY])
      this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId, distance: 0 }
      el.setPointerCapture(e.pointerId)
      el.style.cursor = 'grabbing'
    }
    el.onpointermove = (e) => {
      const d = this.drag
      if (!d) {
        el.style.cursor = !this.target && this.hit(e.clientX, e.clientY) ? 'pointer' : 'grab'
        return
      }
      if (!this.touch.has(e.pointerId)) return
      this.touch.set(e.pointerId, [e.clientX, e.clientY])
      if (this.touch.size === 2) {
        const [p, q] = [...this.touch.values()],
          dist = Math.hypot(q[0] - p[0], q[1] - p[1])
        if (this.pinch) this.adjust(dist / this.pinch)
        this.pinch = dist
        d.distance = 100
      } else if (d.id === e.pointerId) {
        const dx = e.clientX - d.x,
          dy = e.clientY - d.y
        d.distance += Math.hypot(dx, dy)
        if (this.target) this.spin += dx * 0.009
        else {
          this.yaw += dx * 0.0045
          this.lift = clamp(this.lift + dy * 0.002, -0.26, 0.42)
        }
        this.dirty = true
      }
      d.x = e.clientX
      d.y = e.clientY
    }
    el.onpointerup = el.onpointercancel = (e) => {
      this.touch.delete(e.pointerId)
      this.pinch = 0
      if (this.drag && this.drag.distance < 5 && e.type === 'pointerup' && !this.target) {
        const p = this.hit(e.clientX, e.clientY)
        if (p) this.select(p.repo)
      }
      if (!this.touch.size) {
        this.drag = undefined
        el.style.cursor = 'grab'
      }
    }
  }
  frame(elapsed: number, force = false) {
    if (!this.profile) return
    if (!this.motion && !this.dirty && !force) return
    this.dirty = false
    const dt = Math.min(0.09, elapsed),
      ease = this.motion ? 1 - Math.exp(-dt * 6.7) : 1
    if (this.motion) this.time += dt
    this.scale = mix(this.scale, this.zoom, ease)
    this.flight = mix(this.flight, this.target, ease)
    if (Math.abs(this.flight - this.target) < 0.001) this.flight = this.target
    if (!this.flight && !this.target) this.aimed = undefined
    const { w, h, mobile, flight: f, ctx: c, aimed } = this
    const originX = w * 0.505,
      originY = h * (mobile ? 0.485 : 0.47)
    const unit = mobile ? Math.min(w / 395, (h - 200) / 455) : Math.min(w / 1350, (h - 100) / 745)
    const base = Math.max(0.085, unit) * this.scale
    const yaw = this.yaw,
      cs = Math.cos(yaw),
      sn = Math.sin(yaw)
    const positions = new Map<Repo, Body>()
    for (const repo of this.sorted) {
      if (repo.created > this.now) {
        this.poses.delete(repo)
        continue
      }
      const index = this.seat(repo, this.now)
      const aim = position(repo, index, mobile)
      const prev = this.poses.get(repo)
      if (!aimed && this.motion) {
        const initial =
          prev?.index === index
            ? prev.r
            : this.now === this.profile.asOf && !prev
              ? aim.r
              : aim.r * 0.14
        aim.r = mix(initial, aim.r, Math.min(1, ease * 1.6))
      }
      this.poses.set(repo, { ...aim, index })
      const stretch = mobile ? 1 : 0.59
      const x = aim.x * cs - (aim.y / stretch) * sn,
        y = aim.y * cs + aim.x * sn * stretch
      positions.set(repo, { x, y: y * (1 + this.lift), r: aim.r, z: y * 0.3, index, repo })
    }
    const selected = aimed ? positions.get(aimed) : undefined
    const shortLandscape = mobile && !this.directed && h <= 520 && w > h
    const margin = shortLandscape
      ? w * 0.5
      : mobile
        ? 0
        : this.directed
          ? -w * 0.28
          : Math.min(w * 0.36, 426)
    const focusR = shortLandscape
      ? Math.min(w * 0.16, h * 0.27)
      : mobile
        ? this.directed
          ? Math.min(w * 0.32, h * 0.185)
          : Math.min(w * 0.277, h * 0.134)
        : Math.min((w - margin) * 0.295, h * 0.29)
    const multiplier = selected ? Math.pow((focusR * this.focusZoom) / (base * selected.r), f) : 1
    const zoom = base * multiplier
    const ox = originX + f * (-margin * 0.5 - (selected?.x ?? 0) * zoom)
    const elevation = shortLandscape
      ? 0.08
      : this.directed
        ? mobile
          ? 0.16
          : 0
        : mobile
          ? 0.235
          : 0.052
    const oy = originY + f * (-elevation * h - (selected?.y ?? 0) * zoom)
    const sun = (mobile ? 24 : 48) * zoom
    this.indicator.textContent = Math.round(this.scale * 100) + '%'
    this.points = []
    c.clearRect(0, 0, w, h)
    this.clouds.frame(w, h, this.time, yaw, this.effects && !!this.gpu, force)
    const velocity = this.motion ? clamp(Math.log(zoom / this.previousZoom), -0.16, 0.16) : 0
    this.previousZoom = zoom
    this.gpu?.begin(ox - w / 2, oy - h / 2, sun, this.time, f, this.effects, velocity, yaw)
    const seen = new Map<Repo, Body>()
    for (const p of positions.values()) {
      const point = { ...p, x: ox + p.x * zoom, y: oy + p.y * zoom, r: p.r * zoom }
      seen.set(p.repo, point)
      if (f > 0.87 && p !== selected) continue
      if (
        point.x < -point.r * 2 ||
        point.x > w + point.r * 2 ||
        point.y < -point.r * 2 ||
        point.y > h + point.r * 2
      )
        continue
      this.points.push(point)
    }
    if (this.tracks && f < 0.91) this.orbits(ox, oy, zoom, f)
    if (this.pathsOn && f < 0.82) this.drawRoutes(seen, f)
    if (this.effects && this.motion) {
      for (const point of this.points) {
        const { repo, x, y, r, index } = point
        const signal = this.pulses.get(repo.name)
        const age = signal ? this.time - signal.time : 10
        if (age > 3 && signal) this.pulses.delete(repo.name)
        if (age < 3) {
          const k = age / 3
          c.save()
          c.globalAlpha = 1 - k
          c.strokeStyle =
            signal?.kind === 'release'
              ? '#ffcd72'
              : signal?.kind === 'merge'
                ? '#cf94ff'
                : '#83f8e7'
          c.lineWidth = 2
          c.beginPath()
          c.arc(x, y, r + 5 + 85 * Math.sqrt(k), 0, tau)
          c.stroke()
          c.restore()
        }
        // Material condenses onto new planets as their seats fill in.
        if (!f && r < position(repo, index, mobile).r * zoom * 0.94) {
          c.fillStyle = '#ffdeb791'
          for (let j = 0; j < 68; j++) {
            const angle = index + j * 2.39 + this.time * 2
            const d = (1.15 + (j % 17) * 0.18) * r
            circle(c, x + d * Math.cos(angle), y + d * 0.58 * Math.sin(angle), 0.6 + (j % 3) * 0.42)
          }
        }
      }
    }
    if (!this.gpu) {
      const g = c.createRadialGradient(ox, oy, 0, ox, oy, sun * 3)
      g.addColorStop(0, 'white')
      g.addColorStop(0.31, '#ffd888')
      g.addColorStop(0.34, '#ff9944a1')
      g.addColorStop(1, '#ff803000')
      c.fillStyle = g
      circle(c, ox, oy, sun * 3)
    }
    for (const p of this.points) {
      const { x, y, r, repo } = p,
        focused = repo === aimed
      if (this.gpu && (p.index < 80 || focused)) {
        this.gpu.draw(
          repo,
          x - w / 2,
          y - h / 2,
          r,
          focused ? 1000 : p.z,
          this.now,
          this.time,
          focused ? this.spin : 0,
          focused ? f : 0,
          this.revision,
        )
      } else this.simple(p)
    }
    this.gpu?.finish()
    this.label(f)
  }
  private orbits(x: number, y: number, scale: number, f: number) {
    const c = this.ctx
    c.save()
    c.globalAlpha = 1 - f
    c.lineWidth = 0.85
    for (const radius of [155, 289, 360, 464, 538, 679, 811]) {
      c.strokeStyle = 'rgba(170,205,252,' + (radius > 550 ? 0.17 : 0.31) + ')'
      c.beginPath()
      c.ellipse(x, y, radius * scale, radius * (0.5 + this.lift * 0.46) * scale, -0.21, 0, tau)
      c.stroke()
      for (let j = 0; j < 4; j++) {
        const a = j * 1.76 + radius + this.time * 0.009
        const u = Math.cos(a) * radius * scale,
          v = Math.sin(a) * radius * (0.5 + this.lift * 0.46) * scale
        c.fillStyle = '#cedfff8f'
        circle(c, x + u * 0.978 + v * 0.208, y - u * 0.208 + v * 0.978, 1.3)
      }
    }
    c.restore()
  }
  private drawRoutes(seen: Map<Repo, Body>, f: number) {
    const c = this.ctx
    c.save()
    c.globalAlpha = 0.7 * (1 - f)
    c.lineWidth = 1.1
    c.setLineDash([3, 5])
    const used = new Set<string>()
    for (const route of this.paths) {
      const a = seen.get(route.a),
        b = seen.get(route.b)
      if (!a || !b || used.size > 50 || !this.points.includes(a) || !this.points.includes(b))
        continue
      const key = a.index + '-' + b.index
      if (used.has(key)) continue
      used.add(key)
      const x = (a.x + b.x) * 0.5 + (a.y - b.y) * 0.18,
        y = (a.y + b.y) * 0.5 - (a.x - b.x) * 0.18
      c.strokeStyle = '#69f2de8a'
      c.beginPath()
      c.moveTo(a.x, a.y)
      c.quadraticCurveTo(x, y, b.x, b.y)
      c.stroke()
      const t = (this.time * 0.092 + used.size * 0.23) % 1
      c.fillStyle = '#a5ffec'
      circle(
        c,
        a.x * (1 - t) ** 2 + 2 * t * (1 - t) * x + t * t * b.x,
        a.y * (1 - t) ** 2 + 2 * t * (1 - t) * y + t * t * b.y,
        2,
      )
    }
    c.restore()
  }
  private simple(p: Body) {
    const { repo, x, y, r } = p,
      c = this.ctx
    const { tint, low, high } = biome(repo.language)
    const g = c.createRadialGradient(x + r * 0.36, y - r * 0.56, 0.03 * r, x, y, 1.02 * r)
    g.addColorStop(0, 'white')
    g.addColorStop(0.18, high)
    g.addColorStop(0.58, low)
    g.addColorStop(0.94, '#0c1022')
    g.addColorStop(1, tint)
    c.fillStyle = g
    circle(c, x, y, r)
    if (r > 10) {
      const { count, dormant } = activity(repo, this.now)
      c.fillStyle = dormant ? '#888' : '#ffdc90'
      for (let i = 0; i < Math.min(count, 70); i++)
        circle(
          c,
          x + r * 0.68 * Math.sin(i * 2.39),
          y + r * (0.26 + 0.23 * Math.cos(i * 73)),
          r * 0.014,
        )
    }
  }
  private label(f: number) {
    const taken: number[][] = []
    const unused = new Set(this.tags.values())
    if (!this.labels || this.directed || f > 0.24) {
      for (const el of unused) el.hidden = true
      return
    }
    for (const p of this.points) {
      const { repo, r, x, y } = p
      if ((p.index > 15 && r < 26) || r < 13 || x < 15 || x > this.w - 15) continue
      const text =
        repo.name.length > (this.mobile ? 14 : 19)
          ? repo.name.slice(0, this.mobile ? 10 : 17) + '…'
          : repo.name
      const width = text.length * (this.mobile ? 5.8 : 7.3) + 26
      const left = clamp(x, width / 2 + 8, this.w - width / 2 - 8)
      const top = y + r + (this.mobile ? 13 : 18)
      if (
        top > this.h - (this.mobile ? 97 : 125) ||
        (top > this.h - (this.mobile ? 139 : 173) &&
          Math.abs(left - this.w / 2) < (this.mobile ? 165 : 200) + width / 2) ||
        top < (this.mobile ? 145 : 89) ||
        (top < 180 && left < 300 && !this.mobile)
      )
        continue
      if (
        taken.some(([a, b, w]) => Math.abs(a - left) < (w + width) * 0.5 && Math.abs(b - top) < 29)
      )
        continue
      taken.push([left, top, width])
      let tag = this.tags.get(repo)
      if (!tag) {
        tag = document.createElement('button')
        tag.className = 'label'
        tag.textContent = text
        tag.title = repo.name
        tag.setAttribute('aria-label', 'Visit ' + repo.name)
        tag.style.setProperty('--color', biome(repo.language).tint)
        tag.onclick = () => this.select(repo)
        this.tags.set(repo, tag)
        this.ui.append(tag)
      }
      unused.delete(tag)
      if (tag.hidden) tag.hidden = false
      tag.style.transform = 'translate(' + left + 'px,' + top + 'px) translate(-50%,-50%)'
    }
    for (const el of unused) el.hidden = true
  }
}
