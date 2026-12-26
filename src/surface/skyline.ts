import * as T from 'three'
import { activity, hash, type Repo } from '../model'
import { fileAt, type City } from '../citydata/model'
import { biome } from '../palette'
import models from '../generated/models.json'
import { Signs } from './signs'
import { air, sun } from './horizon'
import { DECK, PITCH, elevation, footprint, type Lot, type Plan } from './layout'

const facadeVertex = `
  attribute float kind;
  varying float surface,seed,selected;
  varying vec3 p,n,localPos,district;
  void main(){
    vec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
    p=(instanceMatrix*vec4(position,1.)).xyz;
    n=normalize(mat3(instanceMatrix)*(normal/max(sc*sc,vec3(.00001))));
    localPos=position*sc;
    seed=instanceMatrix[3].x*31.19+instanceMatrix[3].z*10.8;
    district=instanceColor;
    selected=step(1.05,instanceColor.r);
    surface=kind;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`
const facade =
  air +
  `
  varying float surface,seed,selected;
  varying vec3 p,n,localPos,district;
  uniform float abandoned;
  float rand(vec2 v){
    vec3 h=fract(vec3(v.xyx)*.1031);
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  void main(){
    vec3 eye=normalize(cameraPosition-p);
    float facing=max(0.,dot(n,lightDir));
    float warmth=pow(max(0.,dot(reflect(-eye,n),lightDir)),13.);
    float fresnel=pow(1.-abs(dot(n,eye)),4.);
    float balcony=step(.49,n.y);
    vec3 districtColor=selected>.5?vec3(.38,1.,.89):district;
    vec3 col=vec3(.112,.165,.26)+balcony*vec3(.16,.19,.218);
    if(surface<.5){
      vec2 uv=vec2(dot(localPos.xz,vec2(.88,1.08))*2.36,p.y*1.96);
      vec2 row=floor(uv);
      vec2 cut=abs(fract(uv)-.5);
      float side=rand(vec2(seed,row.y));
      float light=rand(row+seed);
      float edge=(1.-smoothstep(.26,.41,cut.x))*(1.-smoothstep(.155,.266,cut.y));
      float lit=smoothstep(.64,.92,light+.32*side)*edge;
      float farFade=smoothstep(.66,1.8,fwidth(uv.y));
      vec3 bulbs=mix(districtColor,vec3(1.,.723,.384),step(.74,side));
      col*=.67+side*.29;
      col+=.062*edge+fresnel*vec3(.08,.14,.27)+warmth*vec3(.8,.33,.15);
      col+=mix(lit,.114,farFade)*bulbs*(1.-abandoned)*1.22;
      col+=vec3(.04,.053,.085)*step(.94,fract(uv.x/5.));
    }else if(surface<1.5){
      col*=.7;
      if(p.y<3.73&&abs(n.y)<.3){
        float u=localPos.x+localPos.z;
        float panel=abs(fract(u*1.72)-.5);
        float shade=1.-smoothstep(.42,.49,panel);
        float door=smoothstep(1.27,1.31,p.y)*(1.-smoothstep(1.89,1.94,p.y));
        col+=shade*door*mix(districtColor*.48,vec3(.95,.56,.27),step(.59,rand(floor(vec2(u*1.72,seed)))))*(1.-abandoned);
        col+=vec3(.23,.71,.88)*(1.-smoothstep(.012,.019,abs(p.y-1.955)))*(1.-abandoned);
        col+=vec3(.085)*step(.476,panel);
        col+=vec3(.035)*step(.40,fract(p.y*8.21));
      }
    }else if(surface<2.5){
      col=vec3(.323,.397,.5)+.095*balcony;
    }else if(surface<4.5){
      col=(surface<3.5?districtColor:vec3(1.,.55,.20))*(1.12-.93*abandoned);
    }else col=vec3(.046,.249,.239);
    col+=facing*vec3(.46,.20,.10)+warmth*vec3(.33,.128,.018);
    col*=.69+.38*smoothstep(0.,12.,p.y)+.08*balcony;
    col=mix(col,col*vec3(.69,.78,.62)+vec3(.035,.076,.022)*rand(floor(localPos.xz*4.)),abandoned);
    col+=selected*(.19+fresnel*.87)*vec3(.21,1.,.81);
    gl_FragColor=vec4(haze(col,p),1.);
  }`

type Data = number[][]
function geometry([xyz, faces]: Data, miniature = false) {
  const pos: number[] = [],
    values: number[] = [],
    palette = models.palette.map((h) => new T.Color('#' + h))
  for (let i = 0; i < faces.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      const index = faces[i + k] * 3
      pos.push(xyz[index], xyz[index + 1], xyz[index + 2])
      if (miniature) values.push(...palette[faces[i + 3]].toArray())
      else values.push(faces[i + 3])
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute(
    miniature ? 'color' : 'kind',
    new T.Float32BufferAttribute(values, miniature ? 3 : 1),
  )
  geo.computeVertexNormals()
  return geo
}
export async function fetchKit(signal: AbortSignal) {
  const response = await fetch('./city/towers.json', { signal })
  if (!response.ok) throw new Error('Tower library unavailable')
  return (await response.json()) as Data[]
}

const palette = [0x71ddff, 0x6ff7f0, 0xffbb60, 0x98bfff, 0xc0adff, 0xff8772]
const helper = new T.Object3D()
function set(
  m: T.InstancedMesh,
  i: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  angle = 0,
  tilt = 0,
) {
  helper.position.set(x, y, z)
  helper.scale.set(w, h, d)
  helper.rotation.set(tilt, angle, 0, 'YXZ')
  helper.updateMatrix()
  m.setMatrixAt(i, helper.matrix)
}
const reset = (m: T.InstancedMesh) => {
  m.count = 0
  m.instanceMatrix.needsUpdate = true
}
type Body = {
  lot: Lot
  h: number
  target: number
  mesh: T.InstancedMesh
  slot: number
  box: T.Box3
  color: T.Color
}
type Bridge = { x: number; z: number; horizontal: boolean }

export class Skyline {
  plan: Plan
  private cluster: Body[] = []
  private buckets: { bounds: T.Box3; list: Body[] }[] = []
  private towers: T.InstancedMesh[] = []
  private decks: T.InstancedMesh
  private transport: T.Group
  private signs: Signs
  private vehicles: T.InstancedMesh
  private signals: T.InstancedMesh
  private pilots: T.InstancedMesh
  private couriers: T.InstancedMesh
  private scaffolding: T.InstancedMesh
  private cranes: T.InstancedMesh
  private vegetation: T.InstancedMesh
  private lamp: T.InstancedMesh
  private roads: Bridge[] = []
  private ring = 0
  private wreck = { value: 0 }
  private clock = { value: 0 }
  private probe: T.Mesh
  private population = 0
  private ruin = false
  private construction = 0
  private arrivals: { angle: number; at: number }[] = []
  private lifts: number[] = []
  private layoutKey = ''
  private last = -1
  private dockCount = 0
  constructor(
    scene: T.Scene,
    private repo: Repo,
    private city: City,
    kit: Data[],
  ) {
    this.plan = footprint(city.files)
    const uniforms = {
      seconds: this.clock,
      lightDir: { value: sun },
      accent: { value: new T.Color(biome(repo.language).tint) },
      abandoned: this.wreck,
    }
    const glass = new T.ShaderMaterial({
      vertexShader: facadeVertex,
      fragmentShader: facade,
      uniforms,
    })
    const steel = new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.76,
      metalness: 0.1,
      emissive: 0x061124,
    })
    const alloy = new T.MeshStandardMaterial({ color: 0xffae3e, emissive: 0x4f2607 })
    const beacon = new T.MeshBasicMaterial({ color: 0xfad08a })
    const model = new T.MeshBasicMaterial({ vertexColors: true })
    const cube = new T.BoxGeometry()
    const { lots, blocks, radius } = this.plan
    const make = (geo: T.BufferGeometry, mat: T.Material, count: number) => {
      const m = new T.InstancedMesh(geo, mat, Math.max(count, 1))
      m.count = 0
      // Bounds are conservative and shared by each kit part, with individual district tests below.
      m.boundingSphere = new T.Sphere(new T.Vector3(), radius + 94)
      scene.add(m)
      return m
    }
    this.towers = kit.map((data, k) =>
      make(geometry(data), glass, lots.filter((l) => l.shape === k).length),
    )
    this.probe = new T.Mesh(this.towers[0].geometry, glass)
    for (const tower of this.towers) tower.setColorAt(0, new T.Color())
    this.signs = new Signs(scene)
    this.decks = make(cube, steel, blocks.length * 144)
    this.vehicles = make(cube, new T.MeshBasicMaterial({ color: 0xffffff }), 1750)
    this.signals = make(cube, new T.MeshBasicMaterial({ color: 0xffc777 }), blocks.length * 16)
    this.pilots = make(geometry(models.pilot, true), model, 60)
    this.couriers = make(geometry(models.courier, true), model, 24)
    this.scaffolding = make(
      new T.BoxGeometry(1, 1, 1, 2, 8, 2),
      new T.MeshBasicMaterial({ color: 0xf9b465, wireframe: true }),
      16,
    )
    this.cranes = make(cube, alloy, 24)
    this.vegetation = make(
      new T.ConeGeometry(0.42, 1, 6),
      new T.MeshStandardMaterial({ color: 0x268e66, emissive: 0x021611 }),
      Math.max(1, lots.length * 6),
    )
    this.lamp = make(cube, beacon, lots.length + blocks.length * 12)
    for (const block of blocks) {
      const bounds = new T.Box3(
        new T.Vector3(block.x - 12, 0, block.z - 12),
        new T.Vector3(block.x + 12, 68, block.z + 12),
      )
      const list = block.lots.map((lot): Body => {
        const color = new T.Color(
          palette[hash(lot.file.directory) % palette.length],
        ).convertLinearToSRGB()
        const body = {
          lot,
          h: 0,
          target: 0,
          slot: -1,
          mesh: this.towers[lot.shape],
          box: new T.Box3(),
          color,
        }
        this.cluster.push(body)
        return body
      })
      this.buckets.push({ bounds, list })
    }
    // A raised, double-track maglev circles the active port, with an interchange for each import.
    this.transport = new T.Group()
    this.ring = radius + 6
    const rail = (r: number, y: number, thickness: number, color: number, lit = false) => {
      const hoop = new T.Mesh(
        new T.TorusGeometry(r, thickness, 6, 150),
        lit ? new T.MeshBasicMaterial({ color }) : new T.MeshStandardMaterial({ color }),
      )
      hoop.rotation.x = Math.PI / 2
      hoop.position.y = y
      this.transport.add(hoop)
    }
    rail(this.ring, 3.8, 0.47, 0x42546d)
    rail(this.ring + 0.41, 4.03, 0.067, 0x6acdfa, true)
    rail(this.ring - 0.41, 4.03, 0.061, 0xffb35d, true)
    const steps = Math.ceil(this.ring * 0.55)
    const piers = new T.InstancedMesh(cube, steel, steps * 3)
    const gates = new T.InstancedMesh(cube, beacon, Math.max(1, city.dependencies.length))
    gates.count = 0
    for (let i = 0; i < steps; i++) {
      const angle = (Math.PI * 2 * i) / steps,
        x = Math.sin(angle) * this.ring,
        z = Math.cos(angle) * this.ring
      set(piers, 3 * i, x, 1.8, z, 0.85, 4, 0.63, angle)
      set(piers, 3 * i + 1, x, 0.28, z, 1.8, 1, 1.6, angle)
      set(piers, 3 * i + 2, x, 3.55, z, 1.35, 0.61, 1.42, angle)
    }
    city.dependencies.forEach((name, i) => {
      const angle = (Math.PI * 2 * (i + 0.33)) / city.dependencies.length
      set(gates, i, Math.sin(angle) * this.ring, 4.8, Math.cos(angle) * this.ring, 0.33, 1.23, 0.33)
      gates.count++
    })
    this.transport.add(piers, gates)
    scene.add(this.transport)
  }
  survey(at: number) {
    if (at === this.last) return
    this.last = at
    this.ruin = activity(this.repo, at).dormant
    this.wreck.value = this.ruin ? 1 : 0
    const history = this.repo.history
    const authors = new Set(
      history?.commits.filter((c) => c.date <= at && c.author).map((c) => c.author),
    )
    this.population = Math.min(60, authors.size)
    this.construction = Math.min(
      6,
      this.city.issues.filter((i) => i.at <= at && (!i.closed || i.closed > at)).length,
    )
    this.arrivals = (history?.pulls ?? [])
      .filter((p) => p.merged && p.closed && p.closed <= at)
      .slice(-8)
      .map((p) => ({ angle: p.number * 2.39, at: p.closed }))
    this.lifts = (history?.releases ?? [])
      .filter((r) => r.at <= at)
      .slice(-8)
      .map((r) => r.at)
    for (const body of this.cluster) {
      const state = fileAt(body.lot.file, at)
      body.target = state ? elevation(state.lines, this.plan.max) * (this.ruin ? 0.57 : 1) : 0
    }
    const active = this.buckets.map((b) => b.list.some(({ lot }) => lot.file.created <= at))
    const key = Number(this.ruin) + active.map(Number).join('')
    if (this.layoutKey === key) return
    this.layoutKey = key
    const deck = this.decks
    reset(deck)
    reset(this.signals)
    this.roads = []
    const part = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: number,
    ) => {
      set(deck, deck.count, x, y, z, w, h, d)
      deck.setColorAt(deck.count++, new T.Color(color))
    }
    this.dockCount = 0
    for (const [i, b] of this.plan.blocks.entries()) {
      if (!active[i]) continue
      this.dockCount++
      part(b.x, 0.32, b.z, 23.24, 1.45, 23.24, 0x253750)
      part(b.x, 1.075, b.z, 22.72, 0.21, 22.72, 0x1e2d45)
      for (const off of [-10.5, -3.5, 3.5, 10.5]) {
        part(b.x + off, 1.2, b.z, 1.31, 0.064, 22.65, 0x101a2c)
        part(b.x, 1.2, b.z + off, 22.65, 0.064, 1.31, 0x101a2c)
        for (let j = -10; j <= 10; j += 2) {
          part(b.x + off, 1.24, b.z + j, 0.032, 0.016, 0.77, 0xeed999)
          part(b.x + j, 1.24, b.z + off, 0.77, 0.016, 0.032, 0xeed999)
        }
        for (const lane of [-7, 0, 7]) {
          const x = b.x + off + 0.69,
            z = b.z + lane
          part(x, 1.59, z, 0.033, 0.78, 0.033, 0x354758)
          if (!this.ruin) set(this.signals, this.signals.count++, x, 2.035, z, 0.091, 0.18, 0.091)
        }
        this.roads.push(
          { x: b.x + off, z: b.z, horizontal: false },
          { x: b.x, z: b.z + off, horizontal: true },
        )
      }
      for (const dx of [-10.5, 10.5])
        for (const dz of [-10.5, 10.5]) {
          part(b.x + dx, 0.51, b.z + dz, 1.6, 1.47, 1.6, 0x7488a9)
        }
      for (const [dx, dz] of [
        [PITCH, 0],
        [0, PITCH],
      ]) {
        if (!this.plan.blocks.some((n, k) => active[k] && n.x === b.x + dx && n.z === b.z + dz))
          continue
        for (const lane of [-3.5, 3.5]) {
          const x = b.x + (dx ? dx / 2 : lane),
            z = b.z + (dz ? dz / 2 : lane)
          part(x, 1.03, z, dx ? 5 : 1.55, 0.4, dz ? 5 : 1.55, 0x3e5070)
          part(x, 1.24, z, dx ? 5 : 0.053, 0.01, dz ? 5 : 0.053, 0xafbee2)
        }
      }
    }
    if (deck.instanceColor) deck.instanceColor.needsUpdate = true
    this.transport.visible = this.dockCount > 0
  }
  step(
    dt: number,
    t: number,
    selected: Lot | undefined,
    snap: boolean,
    camera: T.PerspectiveCamera,
  ) {
    this.clock.value = t
    for (const m of [
      ...this.towers,
      this.vehicles,
      this.couriers,
      this.pilots,
      this.lamp,
      this.scaffolding,
      this.cranes,
      this.vegetation,
    ])
      reset(m)
    const frustum = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    for (const b of this.buckets) {
      const visible = frustum.intersectsBox(b.bounds)
      for (const body of b.list) {
        const { lot, target, mesh, color } = body
        const { x, z, angle, size, variation } = lot
        body.h = snap ? target : T.MathUtils.damp(body.h, target, 6.3, dt)
        const h = body.h
        body.slot = -1
        if (h < 0.05) {
          body.box.makeEmpty()
          continue
        }
        body.box.min.set(x - size * 0.54, DECK, z - size * 0.54)
        body.box.max.set(x + size * 0.54, h + DECK, z + size * 0.54)
        if (!visible) continue
        body.slot = mesh.count
        set(mesh, mesh.count, x, DECK, z, size, h, size, angle)
        mesh.setColorAt(mesh.count++, selected === lot ? new T.Color(1.3, 1, 1) : color)
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
        if (!this.ruin && h > 17)
          set(this.lamp, this.lamp.count++, x, DECK + h + 0.05, z, 0.164, 0.225, 0.164)
        if (!snap && Math.abs(h - target) > 0.28 && this.scaffolding.count < 16)
          set(
            this.scaffolding,
            this.scaffolding.count++,
            x,
            DECK + h * 0.54,
            z,
            size,
            h * 1.08,
            size,
            angle,
          )
        const plants = this.ruin ? 6 : 1
        for (let i = 0; i < plants; i++) {
          const a = i * 1.44 + variation * 6
          const length = (this.ruin ? 2.45 : 0.61) * (variation + 0.5)
          set(
            this.vegetation,
            this.vegetation.count++,
            x + Math.sin(a) * 2.71,
            DECK + length * 0.5,
            z + Math.cos(a) * 2.71,
            length * 0.7,
            length,
            length * 0.7,
          )
        }
      }
    }
    this.signs.update(camera.position, this.cluster)
    if (!this.dockCount || this.ruin) return
    // Open issues are construction cranes. Their hooks lower as the clock runs.
    for (let i = 0; i < this.construction; i++) {
      const body = this.cluster[i % this.cluster.length]
      const x = body.lot.x + 2.7,
        z = body.lot.z - 2.7,
        h = body.h + 4
      const angle = t * 0.17 + i * 2.65
      set(this.cranes, this.cranes.count++, x, 1 + h * 0.5, z, 0.23, h, 0.23)
      set(
        this.cranes,
        this.cranes.count++,
        x + Math.sin(angle) * 1.24,
        h + 1,
        z + Math.cos(angle) * 1.24,
        0.125,
        0.246,
        4.62,
        angle,
      )
      set(
        this.cranes,
        this.cranes.count++,
        x + Math.sin(angle) * 3,
        h,
        z + Math.cos(angle) * 3,
        0.05,
        2,
        0.05,
      )
    }
    // Surface cars, maglev trains and walking inhabitants follow the actual road network.
    const paint = new T.Color()
    const car = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      angle: number,
      color: number,
    ) => {
      set(this.vehicles, this.vehicles.count, x, y, z, w, h, d, angle)
      this.vehicles.setColorAt(this.vehicles.count++, paint.setHex(color))
    }
    for (let i = 0; i < Math.min(260, this.roads.length * 2); i++) {
      const road = this.roads[i % this.roads.length]
      const dir = i < this.roads.length ? 1 : -1
      const u = dir * (((t * (2.5 + (i % 3)) + i * 12.61) % 22) - 11)
      const across = road.horizontal
      const x = road.x + (across ? u : 0.32 * dir),
        z = road.z + (across ? -0.32 * dir : u)
      const angle = across ? Math.PI / 2 : 0
      car(x, 1.33, z, 0.198, 0.114, 0.43, angle, palette[i % palette.length])
      car(x, 1.412, z, 0.173, 0.077, 0.235, angle, 0x22385a)
      car(
        x + (across ? 0.218 * dir : 0),
        1.34,
        z + (across ? 0 : 0.218 * dir),
        0.17,
        0.029,
        0.012,
        angle,
        0xffedb5,
      )
      car(
        x - (across ? 0.218 * dir : 0),
        1.331,
        z - (across ? 0 : 0.218 * dir),
        0.17,
        0.026,
        0.012,
        angle,
        0xff361b,
      )
    }
    for (let i = 0; i < Math.min(60, 3 + this.city.dependencies.length); i++) {
      const a = i * 2.39 + (t * 11) / this.ring
      for (const j of [0, 1]) {
        const v = a + (j * 1.4) / this.ring
        car(Math.sin(v) * this.ring, 4.31, Math.cos(v) * this.ring, 1.27, 0.28, 0.44, v, 0xe7f7ff)
        car(Math.sin(v) * this.ring, 4.42, Math.cos(v) * this.ring, 1.06, 0.15, 0.46, v, 0x348bca)
      }
    }
    if (this.vehicles.instanceColor) this.vehicles.instanceColor.needsUpdate = true
    for (let i = 0; i < this.population; i++) {
      const road = this.roads[(i + 4) % this.roads.length],
        u = ((t * 0.84 + i * 7.58 + 10) % 20) - 10
      set(
        this.pilots,
        i,
        road.x + (road.horizontal ? u : -0.69),
        1.24 + 0.022 * Math.sin(u * 19),
        road.z + (road.horizontal ? -0.69 : u),
        0.56,
        0.56,
        0.56,
        road.horizontal ? Math.PI / 2 : 0,
      )
      this.pilots.count++
    }
    const focusRadius = this.plan.radius
    for (const [i, mission] of this.arrivals.entries()) {
      const a = mission.angle + t * 0.038
      const approach = (t * 0.065 + i * 0.281) % 1
      const dist = focusRadius * (1.55 - approach * 0.55)
      set(
        this.couriers,
        this.couriers.count++,
        Math.sin(a) * dist,
        6 + 34 * (1 - approach) ** 2,
        Math.cos(a) * dist,
        2.4,
        2.4,
        2.4,
        a,
        -Math.PI / 2,
      )
    }
    for (const [i] of this.lifts.entries()) {
      const a = i * 1.2 + 1.9
      const progress = (t * 0.09 + i * 0.319) % 1
      set(
        this.couriers,
        this.couriers.count++,
        Math.sin(a) * focusRadius,
        6 + progress ** 2 * 115,
        Math.cos(a) * focusRadius,
        1.9,
        1.9,
        1.9,
      )
    }
  }
  pick(ray: T.Raycaster) {
    let best = Infinity,
      found: Lot | undefined
    const hits: T.Intersection[] = []
    for (const b of this.buckets) {
      if (!ray.ray.intersectsBox(b.bounds)) continue
      for (const body of b.list) {
        if (body.slot < 0 || !body.target || !ray.ray.intersectsBox(body.box)) continue
        // Only test triangles of individual candidates, not an entire instanced district.
        body.mesh.getMatrixAt(body.slot, this.probe.matrixWorld)
        this.probe.geometry = body.mesh.geometry
        hits.length = 0
        this.probe.raycast(ray, hits)
        for (const hit of hits)
          if (hit.distance < best) {
            best = hit.distance
            found = body.lot
          }
      }
    }
    return found
  }
  dispose() {
    this.signs.dispose()
  }
  height(lot: Lot) {
    return this.cluster.find((b) => b.lot === lot)?.h ?? 0
  }
}
