import * as T from 'three'
import { Lens } from './lens'
import models from './generated/models.json'
import { biome } from './palette'
import { activity, hash, random, type Repo } from './model'
import * as shader from './shaders'

const small = new T.SphereGeometry(1, 36, 24)
const ball = new T.SphereGeometry(1, 104, 76)
const tile = new T.PlaneGeometry(2, 2)
const moon = new T.SphereGeometry(1, 32, 20)
const paint = new T.MeshBasicMaterial({ vertexColors: true })
const ruins = new T.MeshStandardMaterial({ color: 0x706955, roughness: 0.89 })
function geometry(model: number[][]) {
  const [points, faces] = model
  const vertices: number[] = [],
    colors: number[] = []
  const palette = models.palette.map((hex) => new T.Color('#' + hex))
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    n = new T.Vector3()
  for (let i = 0; i < faces.length; i += 4) {
    const material = faces[i + 3]
    a.fromArray(points, faces[i] * 3)
    b.fromArray(points, faces[i + 1] * 3)
    c.fromArray(points, faces[i + 2] * 3)
    T.Triangle.getNormal(a, b, c, n)
    const color = palette[material]
      .clone()
      .multiplyScalar(material === 4 || material === 5 ? 1.55 : 0.64 + 0.33 * n.x + 0.2 * n.y)
    for (const vertex of [a, b, c]) {
      vertices.push(vertex.x, vertex.y, vertex.z)
      colors.push(color.r, color.g, color.b)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}
const spire = geometry(models.spire),
  pilot = geometry(models.pilot),
  courier = geometry(models.courier)
const rgb = (s: string) => new T.Vector3(...new T.Color(s).convertLinearToSRGB().toArray())
const plane = (
  fragmentShader: string,
  uniforms: T.ShaderMaterialParameters['uniforms'],
  additive = true,
) =>
  new T.Mesh(
    tile,
    new T.ShaderMaterial({
      vertexShader: shader.planeVertex,
      fragmentShader,
      uniforms,
      side: T.DoubleSide,
      transparent: true,
      blending: additive ? T.AdditiveBlending : T.NormalBlending,
      depthWrite: false,
    }),
  )
const up = new T.Vector3(0, 1, 0)

// A map is decoded once, then shared by all worlds of this geological family.
class Textures {
  private maps = new Map<string, T.Texture>()
  private loader = new T.TextureLoader()
  constructor(private wake: () => void) {}
  get(name: string) {
    let texture = this.maps.get(name)
    if (!texture) {
      texture = this.loader.load('./worlds/' + name + '.webp', this.wake)
      texture.wrapS = name === 'rings' ? T.ClampToEdgeWrapping : T.RepeatWrapping
      texture.anisotropy = 4
      texture.name = name
      this.maps.set(name, texture)
    }
    return texture
  }
  mapsFor(kind: number) {
    const base = ['ocean', 'rock', 'gas', 'ice', 'gas', 'ice', 'ocean', 'rock'][kind]
    const colorMap = this.get(base)
    const heightMap = base === 'gas' ? colorMap : this.get(base + '-height')
    const weatherMap =
      base === 'ocean' ? this.get('clouds') : kind === 1 ? this.get('lava') : heightMap
    return { colorMap, heightMap, weatherMap }
  }
}

function debris() {
  const rng = random(2477)
  const rock = new T.IcosahedronGeometry(1, 0)
  const dust = new T.InstancedMesh(
    rock,
    new T.MeshStandardMaterial({
      color: 0xb5b7c9,
      roughness: 0.89,
      transparent: true,
      depthWrite: false,
    }),
    2600,
  )
  const obj = new T.Object3D()
  const color = new T.Color()
  for (let i = 0; i < dust.count; i++) {
    const a = 6.283 * rng()
    const spread = rng() + rng() - 0.99
    const size = 0.007 + 0.033 * rng() ** 6
    const radius = 7.8 + spread * 0.9 + (i % 5 === 0 ? 0.81 : 0)
    obj.position.set(radius * Math.cos(a), radius * Math.sin(a), 0.31 * (rng() - 0.5))
    obj.rotation.set(3 * rng(), 6 * rng(), 6 * rng())
    obj.scale.set(size * (0.6 + rng()), size * 0.78, size)
    obj.updateMatrix()
    dust.setMatrixAt(i, obj.matrix)
    dust.setColorAt(i, color.setHSL(0.06 + rng() * 0.6, 0.17, 0.28 + 0.36 * rng()))
  }
  dust.rotation.order = 'ZXY'
  dust.frustumCulled = false
  const orbit = new T.Group()
  orbit.rotation.order = 'ZXY'
  orbit.rotation.set(1.05, 0, 0.21)
  orbit.add(dust)
  return { orbit, dust }
}
const plume = new T.MeshBasicMaterial({
  color: 0x74f4ff,
  transparent: true,
  opacity: 0.74,
  depthWrite: false,
  blending: T.AdditiveBlending,
})
const exhaust = new T.ConeGeometry(0.035, 0.8, 7)
function settlement(repo: Repo) {
  const max = 160,
    rng = random(hash(repo.name))
  const matrix = new T.Object3D()
  const towers: T.InstancedMesh = new T.InstancedMesh(spire, paint, max)
  towers.frustumCulled = false
  const residents = new T.Group()
  for (let i = 0; i < max; i++) {
    const cluster = Math.floor(i / 4) % 9
    const angle = cluster * 2.39 + 0.083 * ((i % 4) - 1.5) + 0.055 * (rng() - 0.5)
    const latitude = 0.47 * Math.sin(cluster * 3.86) + 0.21 * (rng() - 0.5)
    const dir = new T.Vector3(Math.cos(angle), latitude, Math.sin(angle)).normalize()
    matrix.quaternion.setFromUnitVectors(up, dir)
    const w = 0.018 + rng() * 0.024,
      h = 0.029 + Math.pow(rng(), 2) * 0.1
    matrix.position.copy(dir).multiplyScalar(0.994)
    matrix.scale.set(w, h, w)
    matrix.updateMatrix()
    towers.setMatrixAt(i, matrix.matrix)
    if (i < 36 && i % 2 === 0) {
      const person = new T.Mesh(pilot, paint)
      person.scale.setScalar(0.058)
      person.quaternion.copy(matrix.quaternion)
      person.position.copy(dir).multiplyScalar(0.994 + h * 1.093)
      residents.add(person)
    }
  }
  return { towers, residents }
}
class World {
  group = new T.Group()
  globe = new T.Group()
  orbiters = new T.Group()
  surface: T.ShaderMaterial
  halo: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  ring?: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  city?: ReturnType<typeof settlement>
  private sphere: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  private satellite: T.MeshStandardMaterial
  private stamp = -1
  private spin: number
  private authors = 0
  private ships = 0
  private moons = 0
  constructor(
    public repo: Repo,
    atlas: T.Texture,
    maps: Textures,
  ) {
    const { low, high, tint, kind } = biome(repo.language)
    const rng = random(hash(repo.name))
    this.spin = rng() * 6
    const { colorMap, heightMap, weatherMap } = maps.mapsFor(kind)
    const belt = maps.get('rings')
    this.satellite = new T.MeshStandardMaterial({
      map: maps.get('rock-height'),
      bumpMap: maps.get('rock-height'),
      bumpScale: 0.036,
      color: 0xbbc5d6,
      emissive: 0x070b15,
      roughness: 0.88,
    })
    this.surface = new T.ShaderMaterial({
      vertexShader: shader.surfaceVertex,
      fragmentShader: shader.surface,
      uniforms: {
        atlas: { value: atlas },
        colorMap: { value: colorMap },
        heightMap: { value: heightMap },
        weatherMap: { value: weatherMap },
        belt: { value: belt },
        moonPosition: { value: Array.from({ length: 8 }, () => new T.Vector4()) },
        moonCount: { value: 0 },
        ringAxis: { value: new T.Vector3() },
        ready: { value: 0 },
        radiusPx: { value: 100 },
        seconds: { value: 0 },
        kind: { value: kind },
        low: { value: rgb(low) },
        high: { value: rgb(high) },
        tint: { value: rgb(tint) },
        lightDir: { value: new T.Vector3() },
        phase: { value: rng() + (kind === 0 ? 0.48 : 0) },
        lights: { value: 0 },
        erosion: { value: 0 },
        diversity: { value: 0 },
      },
    })
    this.sphere = new T.Mesh(ball, this.surface)
    this.globe.add(this.sphere)
    this.globe.rotation.z = (rng() - 0.5) * 0.8
    const u = this.surface.uniforms
    this.halo = plane(shader.aura, { tint: { value: rgb(tint) }, lightDir: u.lightDir })
    this.halo.scale.setScalar(1.48)
    this.halo.position.z = -0.1
    this.group.add(this.globe, this.halo, this.orbiters)
    if (kind === 2 || (kind === 4 && rng() > 0.64)) {
      this.ring = plane(
        shader.rings,
        { tint: u.tint, lightDir: u.lightDir, rotation: { value: new T.Matrix3() }, belt: u.belt },
        false,
      )
      this.ring.scale.setScalar(1.96)
      this.ring.rotation.set(1.22, 0, 0.0)
      this.ring.rotation.order = 'ZXY'
      this.ring.rotation.z = 0.27 + rng() * 0.22
      this.ring.updateMatrix()
      this.ring.material.uniforms.rotation.value.setFromMatrix4(
        new T.Matrix4().makeRotationFromEuler(this.ring.rotation),
      )
      u.ringAxis.value.set(0, 0, 1).applyEuler(this.ring.rotation)
      this.globe.rotation.order = 'ZXY'
      this.globe.rotation.z = this.ring.rotation.z
      this.globe.rotation.x = 1.22 - Math.PI / 2
      this.group.add(this.ring)
    }
  }
  private update(at: number, detailed: boolean) {
    const { count, dormant } = activity(this.repo, at)
    const h = this.repo.history
    const u = this.surface.uniforms
    u.erosion.value = dormant ? 1 : 0
    u.lights.value = dormant ? 0 : Math.min(count / 24, 1)
    const sizes = Object.values(h?.languages ?? {})
    u.diversity.value = sizes.length ? 1 - Math.max(...sizes) / sizes.reduce((a, b) => a + b, 0) : 0
    this.halo.material.uniforms.tint.value.copy(u.tint.value).multiplyScalar(dormant ? 0.38 : 1)
    const moons = Math.min(8, h?.releases.filter((r) => r.at <= at).length ?? 0)
    const ships = Math.min(
      6,
      h?.pulls.filter((p) => p.at <= at && (!p.closed || p.closed > at)).length ?? 0,
    )
    if (moons !== this.moons || ships !== this.ships) {
      this.moons = moons
      this.ships = ships
      this.orbiters.clear()
      for (let i = 0; i < moons; i++) {
        const m = new T.Mesh(moon, this.satellite)
        m.scale.setScalar(0.052 + (i % 3) * 0.016)
        m.rotation.y = i * 1.93
        this.orbiters.add(m)
      }
      for (let i = 0; i < ships; i++) {
        const craft = new T.Mesh(courier, paint)
        craft.scale.setScalar(0.17)
        const tail = new T.Mesh(exhaust, plume)
        tail.position.y = -0.65
        tail.rotation.z = Math.PI
        craft.add(tail)
        this.orbiters.add(craft)
      }
    }
    if (detailed && h) {
      if (!this.city) {
        this.city = settlement(this.repo)
        this.globe.add(...Object.values(this.city))
      }
      this.authors = new Set(
        h.commits
          .slice(0, count)
          .map((c) => c.author)
          .filter(Boolean),
      ).size
      this.city.towers.count = Math.min(160, count * 2)
      this.city.towers.material = dormant ? ruins : paint
      this.city.residents.children.forEach((p, i) => (p.visible = !dormant && i < this.authors))
      this.city.towers.scale.setScalar(dormant ? 0.951 : 1)
    }
  }
  draw(
    x: number,
    y: number,
    r: number,
    z: number,
    at: number,
    t: number,
    turn: number,
    detail: number,
    revision: number,
  ) {
    const near = detail > 0.2 || r > 125
    const stamp = revision * 2 + Number(near)
    if (stamp !== this.stamp) {
      this.stamp = stamp
      this.update(at, near)
    }
    this.sphere.geometry = near || r > 65 ? ball : small
    if (this.city) for (const obj of Object.values(this.city)) obj.visible = near
    this.group.position.set(x, -y, z)
    this.group.scale.setScalar(r)
    const u = this.surface.uniforms
    u.ready.value = Number(
      !!(u.colorMap.value.image && u.heightMap.value.image && u.weatherMap.value.image),
    )
    u.seconds.value = t
    u.radiusPx.value = r
    const light = u.lightDir.value as T.Vector3
    light
      .set(-x, y, Math.max(28, Math.hypot(x, y) * 0.36))
      .normalize()
      .lerp(new T.Vector3(0.74, 0.52, 0.33), detail)
    this.globe.rotation.y = this.spin + t * 0.027 + turn
    this.orbiters.rotation.z = -0.4
    u.moonCount.value = this.moons
    this.orbiters.children.forEach((obj, i) => {
      const isMoon = i < this.moons
      const a = i * 2.4 + this.spin + t * (isMoon ? 0.24 : 0.93)
      const d = (isMoon ? 1.39 : 1.47) + 0.085 * (i % 4)
      obj.position.set(Math.cos(a) * d, Math.sin(a) * d * 0.57, Math.sin(a) * d * 0.82)
      obj.rotation.z = Math.atan2(Math.sin(a), 0.57 * Math.cos(a))
      if (isMoon) {
        const { x, y, z } = obj.position
        const c = Math.cos(-0.4),
          s = Math.sin(-0.4)
        u.moonPosition.value[i].set(x * c - y * s, y * c + x * s, z, obj.scale.x)
      } else obj.children[0].scale.y = 1 + 0.22 * Math.sin(25 * t + i)
    })
  }
  dispose() {
    this.surface.dispose()
    this.halo.material.dispose()
    this.ring?.material.dispose()
    this.city?.towers.dispose()
    this.satellite.dispose()
  }
}

export class Universe {
  renderer: T.WebGLRenderer
  readonly software: boolean
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 16000)
  private atlas: T.Texture
  private maps: Textures
  private star
  private belt = debris()
  private lens: Lens
  private effects = true
  private flight = 0
  private velocity = 0
  private worlds = new Map<Repo, World>()
  constructor(canvas: HTMLCanvasElement, wake: () => void) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.lens = new Lens(this.renderer)
    const gl = this.renderer.getContext()
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    this.software =
      !!debug &&
      /swiftshader|llvmpipe|software rasterizer/i.test(
        gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      )
    this.renderer.setPixelRatio(this.software ? 0.72 : Math.min(1.75, devicePixelRatio))
    this.camera.position.z = 8000
    this.maps = new Textures(wake)
    this.atlas = new T.TextureLoader().load('./terrain.webp', wake)
    this.atlas.wrapS = this.atlas.wrapT = T.RepeatWrapping
    this.star = plane(shader.star, {
      atlas: { value: this.atlas },
      time: { value: 0 },
      visibility: { value: 1 },
    })
    this.star.renderOrder = -2
    const key = new T.DirectionalLight(0xffe6c6, 3.8)
    key.position.set(5, 3, 2)
    this.scene.add(this.belt.orbit, this.star, key, new T.AmbientLight(0xacc7ff, 0.63))
  }
  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false)
    Object.assign(this.camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2 })
    this.camera.updateProjectionMatrix()
  }
  begin(
    x: number,
    y: number,
    r: number,
    time: number,
    flight: number,
    effects: boolean,
    velocity: number,
    yaw: number,
  ) {
    this.effects = effects
    this.flight = flight
    this.velocity = velocity
    const { orbit, dust } = this.belt
    orbit.visible = effects && flight < 0.67
    if (orbit.visible) {
      orbit.position.set(x, -y, -730)
      orbit.scale.setScalar(r * (innerWidth < 740 ? 1.06 : 1))
      dust.rotation.z = -yaw + time * 0.009
      dust.material.opacity = 0.58 * (1 - flight / 0.67)
    }
    this.star.material.uniforms.visibility.value = 1 - T.MathUtils.smoothstep(flight, 0.45, 0.95)
    this.star.position.set(x, -y, -1000)
    this.star.scale.setScalar(r * 6.5)
    this.star.material.uniforms.time.value = time
    for (const world of this.worlds.values()) world.group.visible = false
  }
  draw(repo: Repo, ...params: Parameters<World['draw']>) {
    let w = this.worlds.get(repo)
    if (!w) {
      w = new World(repo, this.atlas, this.maps)
      this.scene.add(w.group)
      this.worlds.set(repo, w)
    }
    w.group.visible = true
    w.draw(...params)
  }
  finish() {
    this.lens.render(this.scene, this.camera, this.effects, this.flight, this.velocity)
    if (this.worlds.size > 110)
      for (const [r, w] of this.worlds) if (!w.group.visible) this.remove(r, w)
  }
  remove(r: Repo, w: World) {
    this.scene.remove(w.group)
    w.dispose()
    this.worlds.delete(r)
  }
  clear() {
    for (const [r, w] of this.worlds) this.remove(r, w)
  }
}
