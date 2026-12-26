import * as T from 'three'
import { DECK, type Lot } from './layout'

// The street-level signs face the road from the nearest facade. Reuse a few textures
// as the player walks, rather than allocating one canvas per source file.
export class Signs {
  private slots = Array.from({ length: 6 }, () => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 90
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    const panel = new T.Mesh(new T.PlaneGeometry(1.12, 0.24), new T.MeshBasicMaterial({ map }))
    panel.visible = false
    return { map, canvas, panel, path: '' }
  })
  constructor(scene: T.Scene) {
    for (const slot of this.slots) scene.add(slot.panel)
  }
  update(eye: T.Vector3, buildings: { lot: Lot; target: number }[]) {
    for (const { panel } of this.slots) panel.visible = false
    if (eye.y > 4.5) return
    const nearby = buildings.filter(
      ({ lot, target }) =>
        target &&
        Math.abs(eye.x - lot.x) < 17 &&
        Math.abs(eye.z - lot.z) < 17 &&
        Math.max(Math.abs(eye.x - lot.x), Math.abs(eye.z - lot.z)) >= 6,
    )
    const dist = (b: { lot: Lot }) => (eye.x - b.lot.x) ** 2 + (eye.z - b.lot.z) ** 2
    nearby.sort((a, b) => dist(a) - dist(b))
    nearby.slice(0, this.slots.length).forEach(({ lot }, i) => {
      const slot = this.slots[i]
      const { panel, canvas, map } = slot
      const x = eye.x - lot.x,
        z = eye.z - lot.z
      const east = Math.abs(x) > Math.abs(z)
      const normal = east ? (Math.sign(x) * Math.PI) / 2 : z >= 0 ? 0 : Math.PI
      panel.rotation.y = normal
      const offset = lot.size * 0.508
      const side = 2.86
      panel.position.set(
        lot.x + Math.sign(x) * (east ? offset : side),
        DECK + 1.26,
        lot.z + Math.sign(z) * (east ? side : offset),
      )
      panel.visible = true
      if (slot.path === lot.file.path) return
      slot.path = lot.file.path
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#061728'
      ctx.fillRect(0, 0, 512, 90)
      ctx.fillStyle = '#72f8e6'
      ctx.fillRect(0, 0, 13, 90)
      ctx.fillRect(0, 85, 512, 5)
      ctx.font = 'bold 41px monospace'
      ctx.textAlign = 'center'
      ctx.fillText(slot.path.split('/').pop()!, 260, 58, 456)
      map.needsUpdate = true
    })
  }
  dispose() {
    this.slots.forEach((slot) => slot.map.dispose())
  }
}
