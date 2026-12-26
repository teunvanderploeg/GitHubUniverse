import { hash, random } from '../model'
import type { Neighbor } from './graph'

type Point = { x: number; y: number }
type Canvas = CanvasRenderingContext2D
const TAU = Math.PI * 2
const gold = '#ffc177'
export function hue(n: Neighbor) {
  if (n.organization) return '#d8adff'
  if (n.member || n.contributions.some((c) => !c.inherited)) return '#80f6dc'
  return '#8dbeff'
}

function glow(c: Canvas, x: number, y: number, r: number, color: string, power: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.045, color)
  g.addColorStop(0.19, color + '76')
  g.addColorStop(0.5, color + '29')
  g.addColorStop(1, color + '00')
  c.globalAlpha = power
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
  c.globalAlpha = 1
}

// Each spectral family shares a cached star sprite. Dust is sampled once from
// logarithmic arms projected into an inclined disc instead of painted per frame.
function sprite(color: string, spiral: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 420
  const c = canvas.getContext('2d')!
  const rng = random(hash(color))
  c.globalCompositeOperation = 'lighter'
  c.translate(210, 210)
  glow(c, 0, 0, 205, color, 0.65)
  if (spiral) {
    c.save()
    c.rotate(-0.43)
    c.scale(1, 0.54)
    glow(c, 0, 0, 167, color, 0.72)
    for (let i = 0; i < 6300; i++) {
      const radius = 0.07 + rng() ** 1.25
      const angle =
        Math.log(radius) * 2.65 + ((i % 3) * TAU) / 3 + (rng() - rng()) * (i % 3 === 0 ? 2.3 : 0.78)
      const x = Math.cos(angle) * radius * 172,
        y = Math.sin(angle) * radius * 172
      c.fillStyle = i % 4 === 0 ? '#b6d2ff' : i % 9 === 0 ? '#fff' : color
      c.globalAlpha = (1.2 - radius) * (0.13 + rng() * 0.6)
      const r = 0.5 + rng() ** 5 * 3.1
      c.fillRect(x, y, r, r)
      if (i % 18 === 0) glow(c, x, y, 5 + rng() * 10, color, 0.55)
    }
    c.restore()
  }
  for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
    c.save()
    c.rotate(a)
    const extent = a === 0 ? 180 : a === Math.PI / 2 ? 124 : 69
    const beam = c.createLinearGradient(-extent, 0, extent, 0)
    beam.addColorStop(0, color + '00')
    beam.addColorStop(0.5, color)
    beam.addColorStop(1, color + '00')
    c.fillStyle = beam
    c.beginPath()
    c.moveTo(-extent, 0)
    c.lineTo(0, -3)
    c.lineTo(extent, 0)
    c.lineTo(0, 3)
    c.fill()
    c.restore()
  }
  glow(c, 0, 0, 110, color, 1)
  glow(c, 0, 0, 42, '#fff6e3', 1)
  return canvas
}

function arc(c: Canvas, p: Point, r: number) {
  c.beginPath()
  c.arc(p.x, p.y, r, 0, TAU)
  c.stroke()
}

export class Starfield {
  private readonly c: Canvas
  private readonly sprites = new Map<string, HTMLCanvasElement>()
  private readonly stars: Array<{ angle: number; radius: number; speed: number }>
  private width = 0
  private height = 0
  private viewport?: { left: number; top: number; width: number; height: number }
  private focus = { x: 0, y: 0 }
  private marks: Array<Point & { node: Neighbor; size: number }> = []
  constructor(private canvas: HTMLCanvasElement) {
    this.c = canvas.getContext('2d')!
    const rng = random(842)
    this.stars = Array.from({ length: 350 }, () => ({
      angle: TAU * rng(),
      radius: rng(),
      speed: 0.29 + rng() * 0.8,
    }))
  }
  arrange(w: number, h: number, nodes: Neighbor[]) {
    const dpr = Math.min(devicePixelRatio, 2)
    if (w !== this.width || h !== this.height) {
      this.width = w
      this.height = h
      this.canvas.width = w * dpr
      this.canvas.height = h * dpr
      this.c.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const compact = w < 530 || h < 400
    this.focus = { x: w * 0.5, y: h * 0.5 - (compact ? 9 : 14) }
    const tight = compact && nodes.length <= 4
    const rx = Math.max(52, w / 2 - (tight ? 20 : compact ? 52 : 90)),
      ry = Math.max(54, h / 2 - (tight ? 34 : compact ? 51 : 76))
    this.marks = nodes.map((node, i) => {
      const angle =
        (i * TAU) / nodes.length -
        (nodes.length === 1
          ? 0.79
          : nodes.length === 2
            ? 0.62
            : nodes.length === 3
              ? Math.PI / 2
              : Math.PI / nodes.length)
      const distance = tight ? 0.94 : 0.88 + (hash(node.login) % 12) * 0.01
      const magnitude = node.contributions.reduce((n, x) => n + x.count, 0)
      const size =
        (node.organization ? 43 : 24 + Math.min(14, Math.log2(magnitude + 1) * 2.4)) *
        (compact ? 0.7 : 1)
      return {
        node,
        x: this.focus.x + Math.cos(angle) * rx * distance,
        y: this.focus.y + Math.sin(angle) * ry * distance,
        size,
      }
    })
    return { center: this.focus, marks: this.marks }
  }
  // Expand for the flight only. The local coordinate system is unchanged so
  // the first frame starts at the selected star, including on narrow screens.
  launch(bounds: DOMRect) {
    const rect = this.canvas.getBoundingClientRect()
    const left = rect.left - bounds.left,
      top = rect.top - bounds.top
    const { width, height } = bounds
    this.viewport = { left, top, width, height }
    const dpr = Math.min(devicePixelRatio, 2)
    this.canvas.width = width * dpr
    this.canvas.height = height * dpr
    Object.assign(this.canvas.style, {
      left: -left + 'px',
      top: -top + 'px',
      width: width + 'px',
      height: height + 'px',
    })
    this.c.setTransform(dpr, 0, 0, dpr, left * dpr, top * dpr)
  }
  private drawStar(p: Point, size: number, color: string, spiral: boolean) {
    const key = color + Number(spiral)
    if (!this.sprites.has(key)) this.sprites.set(key, sprite(color, spiral))
    this.c.drawImage(this.sprites.get(key)!, p.x - size, p.y - size, 2 * size, 2 * size)
  }
  draw(t: number, selected?: Neighbor, jump = 0) {
    const { c, width: w, height: h, focus: center, marks } = this
    const target = marks.find((m) => m.node === selected)
    const view = this.viewport ?? { left: 0, top: 0, width: w, height: h }
    c.clearRect(-view.left, -view.top, view.width, view.height)
    c.save()
    c.globalCompositeOperation = 'lighter'
    const size = Math.max(32, Math.min(w, h) * 0.18)
    let x0 = 0,
      y0 = 0
    if (jump && target) {
      const blend = 1 - (1 - jump) ** 3
      x0 = target.x + (view.width / 2 - view.left - target.x) * blend
      y0 = target.y + (view.height / 2 - view.top - target.y) * blend
      c.translate(x0, y0)
      const scale = 1 + 13 * jump ** 3
      c.scale(scale, scale)
      c.translate(-target.x, -target.y)
    }
    c.strokeStyle = '#b8cdff22'
    c.lineWidth = 0.8
    for (const k of [0.78, 1.3, 1.94]) {
      c.beginPath()
      c.ellipse(center.x, center.y, size * k, size * k * 0.75, -0.42, 0, TAU)
      c.stroke()
    }
    for (const [i, m] of marks.entries()) {
      const color = hue(m.node)
      // A fork's inherited author branches off the upstream account when visible.
      const source =
        marks.find(
          (other) =>
            other !== m &&
            other.node.branches.some(
              (b) =>
                b.direction === 'parent' &&
                m.node.contributions.some((k) => k.inherited && b.repo === k.repo),
            ),
        ) ?? center
      const dx = m.x - source.x,
        dy = m.y - source.y
      const control = { x: source.x + dx * 0.5 - dy * 0.18, y: source.y + dy * 0.5 + dx * 0.18 }
      const active = m === target
      c.strokeStyle = color + (active ? 'cf' : '51')
      c.setLineDash(m.node.branches.length ? [6, 5] : [])
      c.lineWidth = active ? 1.55 : 0.95
      c.beginPath()
      c.moveTo(source.x, source.y)
      c.quadraticCurveTo(control.x, control.y, m.x, m.y)
      c.stroke()
      c.setLineDash([])
      const fraction = (t * 0.115 + 0.31 + i * 0.127) % 1
      const x =
        (1 - fraction) ** 2 * source.x +
        2 * fraction * (1 - fraction) * control.x +
        fraction ** 2 * m.x
      const y =
        (1 - fraction) ** 2 * source.y +
        2 * fraction * (1 - fraction) * control.y +
        fraction ** 2 * m.y
      glow(c, x, y, active ? 13 : 7, color, 0.95)
      if (active && !jump) {
        c.lineWidth = 1.2
        c.strokeStyle = color + 'af'
        arc(c, m, m.size * 0.66)
        c.setLineDash([2, 4])
        c.strokeStyle = color + '72'
        arc(c, m, m.size * 0.82 + Math.sin(t * 1.8) * 1.5)
        c.setLineDash([])
      }
      this.drawStar(m, m.size * (m.node.organization ? 1.86 : 1.55), color, m.node.organization)
    }
    this.drawStar(center, size * 1.32, gold, true)
    c.restore()
    if (jump && target) {
      // A radial tunnel accelerates toward the chosen neighbor.
      c.save()
      c.translate(x0, y0)
      c.globalCompositeOperation = 'lighter'
      c.rotate(jump * 0.55)
      const extent = Math.hypot(view.width, view.height)
      for (const { angle, radius, speed } of this.stars) {
        const r = (0.015 + ((radius + jump * speed) % 1) ** 2) * extent * 0.62
        const l = r * (0.05 + jump * 0.65)
        c.globalAlpha = Math.min(1, jump * 2.7) * speed
        c.strokeStyle = speed > 0.74 ? '#c5fbff' : '#8c91ff'
        c.lineWidth = 0.4 + speed ** 3
        c.beginPath()
        c.moveTo(Math.cos(angle) * r, Math.sin(angle) * r)
        c.lineTo(Math.cos(angle + 0.03) * (r + l), Math.sin(angle + 0.03) * (r + l))
        c.stroke()
      }
      glow(c, 0, 0, extent * (0.04 + jump ** 7 * 1.6), hue(target.node), jump ** 2)
      c.restore()
    }
  }
}
