import { Color, PerspectiveCamera, Vector3 } from 'three'
import { biome } from '../palette'
import { detailRange, sun, type Body, type Pilot, type World } from './navigation'
import { design } from './ship'

// Keep the camera and physical simulation intact even if WebGL is unavailable.
// Each biome is composed into a small reusable 2D tile when its maps arrive.
function tiles() {
  const sources = new Map<string, HTMLImageElement>()
  const cache = new Map<number, HTMLCanvasElement>()
  function map(name: string) {
    let source = sources.get(name)
    if (!source) {
      source = new Image()
      source.src = './worlds/' + name + '.webp'
      sources.set(name, source)
    }
    return source
  }
  return (palette: ReturnType<typeof biome>) => {
    const { kind, tint, high } = palette
    const saved = cache.get(kind)
    if (saved) return saved
    const base = map(['ocean', 'rock', 'gas', 'ice', 'gas', 'ice', 'ocean', 'rock'][kind])
    const clouds = kind === 0 || kind === 6 ? map('clouds') : undefined
    if (!base.naturalWidth || (clouds && !clouds.naturalWidth)) return
    const tile = document.createElement('canvas')
    const size = 440
    tile.width = tile.height = size
    const c = tile.getContext('2d')!
    c.beginPath()
    c.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
    c.clip()
    c.drawImage(base, -size * 0.5, 0, size * 2, size)
    if (clouds) {
      c.globalCompositeOperation = 'screen'
      c.drawImage(clouds, -size * 0.5, 0, size * 2, size)
    }
    c.globalCompositeOperation = kind >= 4 ? 'color' : 'soft-light'
    c.fillStyle = kind === 1 ? '#ff5000' : high
    c.fillRect(0, 0, size, size)
    c.globalCompositeOperation = 'source-over'
    const shadow = c.createRadialGradient(
      size * 0.72,
      size * 0.18,
      0,
      size * 0.54,
      size * 0.37,
      size * 0.64,
    )
    shadow.addColorStop(0, '#fff5')
    shadow.addColorStop(0.46, '#11152b12')
    shadow.addColorStop(0.83, '#050a1ad9')
    shadow.addColorStop(1, '#020817fc')
    c.fillStyle = shadow
    c.fillRect(0, 0, size, size)
    const rim = c.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.42,
      size / 2,
      size / 2,
      size / 2,
    )
    rim.addColorStop(0, tint + '00')
    rim.addColorStop(0.87, tint + '31')
    rim.addColorStop(1, tint)
    c.fillStyle = rim
    c.fillRect(0, 0, size, size)
    cache.set(kind, tile)
    return tile
  }
}
export function chart(
  canvas: HTMLCanvasElement,
  camera: PerspectiveCamera,
  pilot: Pilot,
  login: string,
) {
  const c = canvas.getContext('2d')!
  const p = new Vector3()
  const tile = tiles()
  const { span, accent } = design(login)
  const paint = '#' + new Color(accent).getHexString()
  const objects: (Body | World)[] = [sun, ...pilot.worlds]
  let w = 0,
    h = 0
  return {
    resize(width: number, height: number) {
      canvas.width = w = width
      canvas.height = h = height
    },
    dispose() {},
    draw(_dt: number, cockpit: boolean) {
      c.clearRect(0, 0, w, h)
      objects.sort(
        (a, b) =>
          camera.position.distanceToSquared(b.center) - camera.position.distanceToSquared(a.center),
      )
      for (const b of objects) {
        p.copy(b.center).applyMatrix4(camera.matrixWorldInverse)
        if (p.z > -0.5) continue
        const distant = b !== pilot.target && p.lengthSq() > detailRange ** 2
        const r = (-b.radius * h * camera.projectionMatrix.elements[5]) / (p.z * 2)
        p.applyMatrix4(camera.projectionMatrix)
        const x = ((p.x + 1) * w) / 2,
          y = ((1 - p.y) * h) / 2
        if (x < -r * 2 || x > w + r * 2 || y < -r * 2 || y > h + r * 2) continue
        if (distant) {
          c.fillStyle = '#bad8ff'
          c.fillRect(x - 1, y - 1, 2, 2)
          continue
        }
        const palette = 'repo' in b ? biome(b.repo.language) : null
        const texture = palette && tile(palette)
        function rings(start: number) {
          for (let i = 0; i < 5; i++) {
            c.strokeStyle = (palette?.tint ?? '#fff') + ['61', 'bc', 'd3', '54', 'ac'][i]
            c.lineWidth = r * 0.038
            c.beginPath()
            c.ellipse(
              x,
              y,
              r * (1.55 + i * 0.057),
              r * (0.33 + i * 0.015),
              -0.32,
              start,
              start + Math.PI,
            )
            c.stroke()
          }
        }
        if (palette?.kind === 2) rings(Math.PI)
        if (texture) c.drawImage(texture, x - r, y - r, r * 2, r * 2)
        else {
          const g = c.createRadialGradient(x + r * 0.36, y - r * 0.36, 0, x, y, r)
          g.addColorStop(0, '#fff')
          g.addColorStop(0.21, palette?.high ?? '#fff8bd')
          g.addColorStop(0.61, palette?.low ?? '#ff9133')
          g.addColorStop(0.96, b === sun ? '#ffae46' : '#111626')
          g.addColorStop(1, palette?.tint ?? '#ffcf7e')
          c.fillStyle = g
          c.beginPath()
          c.arc(x, y, r, 0, Math.PI * 2)
          c.fill()
        }
        if (palette?.kind === 2) rings(0)
      }
      if (!cockpit) {
        c.save()
        c.translate(w / 2, h * 0.7)
        const scale = Math.min(w / 440, h / 600)
        c.scale(scale, scale)
        c.rotate(-pilot.bank)
        c.lineWidth = 2
        for (const s of [-1, 1]) {
          c.fillStyle = '#bad5f7'
          c.strokeStyle = '#e7ffff'
          c.beginPath()
          c.moveTo(0, -29)
          c.lineTo(s * span * 35, 16)
          c.lineTo(s * 14, 11)
          c.lineTo(0, 19)
          c.closePath()
          c.fill()
          c.stroke()
          c.strokeStyle = paint
          c.lineWidth = 4
          c.beginPath()
          c.moveTo(s * 18, -8)
          c.lineTo(s * span * 27, 12)
          c.stroke()
          c.fillStyle = '#293955'
          c.fillRect(s * 18 - 7, 1, 14, 15)
        }
        c.fillStyle = '#51e3ff'
        c.shadowColor = '#36aaff'
        c.shadowBlur = 14
        for (const x of [-18, 18]) c.fillRect(x - 5, 13, 10, 5 + Math.abs(pilot.speed) * 0.43)
        c.restore()
      }
    },
  }
}
