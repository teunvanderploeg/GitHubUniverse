import * as T from 'three'
import { activity, hash, random } from '../model'
import { biome } from '../palette'
import { detailRange, sun, type Pilot, type World } from './navigation'
import { aircraft, canopy } from './ship'

const surfaceVertex = `
  varying vec2 coord;
  varying vec3 normal3,point;
  void main(){
    vec4 p=modelMatrix*vec4(position,1.);
    point=p.xyz;
    normal3=normalize(mat3(modelMatrix)*normal);
    coord=uv;
    gl_Position=projectionMatrix*viewMatrix*p;
  }
`
const crust = `
  varying vec2 coord;
  varying vec3 normal3,point;
  uniform sampler2D albedo,terrain,weather,band;
  uniform vec3 light,tint,axis,high,low;
  uniform float seconds,phase,kind,lights,age,ready;
  float noise(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.545);}
  void main(){
    vec3 n=normalize(normal3),v=normalize(cameraPosition-point);
    vec2 st=coord+vec2(phase,0.);
    float h=texture2D(terrain,st).r;
    vec3 c=texture2D(albedo,st).rgb;
    float water=0.;
    float haze=.61;
    vec3 emission=vec3(0.);
    if(kind==0.||kind==6.){
      water=1.-smoothstep(.105,.18,h);
      if(kind==6.)c=mix(c,mix(low,high,h),.76*(1.-water));
      vec2 uv=st+vec2(.0016*seconds,0.);
      float cloud=texture2D(weather,uv).r;
      c*=1.-texture2D(weather,uv+vec2(.003,.002)).r*.54;
      c=mix(c,vec3(.95,.97,1.),cloud*.98);
      h=h*.43+cloud*.19;
      water*=1.-cloud;
      haze=1.3;
    }else if(kind==1.){
      float glow=texture2D(weather,st).r;
      emission=glow*vec3(2.4,.4,.037)+glow*glow*glow*vec3(.5,.57,.17);
    }else if(kind==2.||kind==4.){
      h=0.;
      haze=.98;
      if(kind==4.){
        float l=dot(c,vec3(.299,.58,.121));
        c=mix(mix(low,high,smoothstep(.04,.65,l)),vec3(1.,.91,.73),smoothstep(.58,.93,l));
      }
    }else if(kind==5.||kind==7.){
      c=mix(low,high,dot(c,vec3(.299,.58,.121)));
    }
    c=mix(mix(low,high,.51+.31*sin(coord.y*88.)),c,ready);
    float sun=dot(n,light);
    float dusk=smoothstep(-.24,.19,sun);
    float rim=1.-max(0.,dot(v,n));
    float spec=pow(max(0.,dot(n,normalize(light+v))),54.);
    float shadow=1.;
    if(length(axis)>.5){
      float along=-dot(n,axis)/dot(light,axis);
      float r=(length(n+light*along)-1.17)/.79;
      if(along>0.&&r>0.&&r<1.)shadow=1.-texture2D(band,vec2(r,.5)).a*.7;
    }
    float relief=clamp((dFdx(h)+dFdy(h))*1.12,-.16,.16)*dusk;
    float sparkle=pow(noise(floor(st*vec2(970.,486.))),27.)*smoothstep(.22,.7,h);
    emission+=(1.-dusk)*lights*sparkle*vec3(2.,1.02,.16);
    c=c*(.075+(pow(max(.0,sun+.11),.64)+relief)*shadow)+emission*ready;
    c+=tint*haze*(.035*dusk+pow(rim,2.4)*(.12+dusk*.47));
    c+=vec3(.92,.97,1.)*shadow*(pow(rim,4.7)*(.08+.68*dusk)*haze+.48*water*spec);
    c=mix(c,vec3(dot(c,vec3(.21,.72,.07))),age*.6);
    gl_FragColor=vec4(c,1.);
  }`
const atmosphere = `
  varying vec3 normal3,point;
  uniform vec3 tint,light;
  void main(){
    float rim=abs(dot(normalize(normal3),normalize(cameraPosition-point)));
    float a=exp(-rim*rim*21.)*(.06+.45*smoothstep(-.23,.84,dot(normal3,light)));
    gl_FragColor=vec4(tint,a);
  }`
const ringShader = `
  varying vec3 point;
  varying vec2 coord;
  uniform vec3 light,origin,tint;
  uniform float radius;
  uniform sampler2D band;
  void main(){
    vec3 radial=(point-origin)/radius;
    float r=(length(radial)-1.17)/.79;
    if(r<0.||r>1.)discard;
    vec4 dust=texture2D(band,vec2(r,.5));
    float lighting=dot(light,radial)<0.?mix(.13,1.,smoothstep(.93,1.05,length(cross(light,radial)))):1.;
    gl_FragColor=vec4(dust.rgb*mix(vec3(1.),tint,.42)*lighting,dust.a);
  }`

const rgb = (hex: string) => new T.Vector3(...new T.Color(hex).convertLinearToSRGB().toArray())
const yAxis = new T.Vector3(0, 1, 0)
const plane = new T.PlaneGeometry(2, 2)
const sphere = new T.SphereGeometry(1, 64, 40)
const moon = new T.SphereGeometry(1, 20, 16)

class Maps {
  private loaded = new Map<string, T.Texture>()
  get(name: string) {
    let texture = this.loaded.get(name)
    if (!texture) {
      texture = new T.TextureLoader().load('./worlds/' + name + '.webp')
      if (name !== 'rings') texture.wrapS = T.RepeatWrapping
      texture.anisotropy = 2
      this.loaded.set(name, texture)
    }
    return texture
  }
  dispose() {
    for (const texture of this.loaded.values()) texture.dispose()
  }
}

class Planet {
  group = new T.Group()
  private globe: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  private satellites = new T.Group()
  private spin: number
  private materials: T.Material[] = []
  constructor(
    readonly world: World,
    maps: Maps,
    at: number,
  ) {
    const { repo, center, radius } = world
    const { kind, high, low, tint } = biome(repo.language)
    const rng = random(hash(repo.name))
    this.spin = rng() * Math.PI * 2
    const phase = rng() + (kind === 0 ? 0.48 : 0)
    const base = ['ocean', 'rock', 'gas', 'ice', 'gas', 'ice', 'ocean', 'rock'][kind]
    const axis = new T.Vector3()
    const { count, dormant } = activity(repo, at)
    const u = {
      albedo: { value: maps.get(base) },
      terrain: { value: maps.get(base === 'gas' ? 'gas' : base + '-height') },
      weather: { value: maps.get(base === 'ocean' ? 'clouds' : base === 'rock' ? 'lava' : base) },
      band: { value: maps.get('rings') },
      high: { value: rgb(high) },
      low: { value: rgb(low) },
      tint: { value: rgb(tint) },
      kind: { value: kind },
      phase: { value: phase },
      seconds: { value: 0 },
      axis: { value: axis },
      ready: { value: 0 },
      age: { value: Number(dormant) },
      lights: { value: dormant ? 0 : Math.min(count / 24, 1) },
      light: {
        value: new T.Vector3()
          .subVectors(sun.center, center)
          .normalize()
          .lerp(new T.Vector3(0.08, 0.38, 0.91), 0.49)
          .normalize(),
      },
    }
    const surface = new T.ShaderMaterial({
      vertexShader: surfaceVertex,
      fragmentShader: crust,
      uniforms: u,
    })
    const air = new T.ShaderMaterial({
      vertexShader: surfaceVertex,
      fragmentShader: atmosphere,
      uniforms: { light: u.light, tint: u.tint },
      transparent: true,
      side: T.BackSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    this.globe = new T.Mesh(sphere, surface)
    this.globe.rotation.order = 'ZXY'
    this.globe.rotation.z = (rng() - 0.5) * 0.8
    const halo = new T.Mesh(sphere, air)
    halo.scale.setScalar(1.055)
    this.materials.push(surface, air)
    this.group.position.copy(center)
    this.group.scale.setScalar(radius)
    this.group.add(this.globe, halo, this.satellites)
    if (kind === 2 || (kind === 4 && rng() > 0.64)) {
      const dust = new T.ShaderMaterial({
        vertexShader: surfaceVertex,
        fragmentShader: ringShader,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
        uniforms: {
          band: u.band,
          light: u.light,
          tint: u.tint,
          radius: { value: radius },
          origin: { value: center },
        },
      })
      this.materials.push(dust)
      const ring = new T.Mesh(plane, dust)
      ring.rotation.set(1.19, 0, 0.25 + rng() * 0.23, 'ZXY')
      ring.scale.setScalar(1.96)
      axis.set(0, 0, 1).applyEuler(ring.rotation)
      this.globe.rotation.x = ring.rotation.x - Math.PI / 2
      this.globe.rotation.z = ring.rotation.z
      this.group.add(ring)
    }
    const releases = repo.history?.releases.filter((x) => x.at <= at).length ?? 0
    if (releases) {
      const rock = new T.MeshStandardMaterial({ map: maps.get('rock-height'), color: 0xc9d1df })
      this.materials.push(rock)
      for (let i = 0; i < Math.min(releases, 8); i++) {
        const m = new T.Mesh(moon, rock)
        m.scale.setScalar(0.046 + rng() * 0.054)
        this.satellites.add(m)
      }
    }
  }
  update(time: number) {
    this.globe.rotation.y = this.spin + time * 0.018
    const u = this.globe.material.uniforms
    u.seconds.value = time
    u.ready.value = Number(
      !!(u.albedo.value.image && u.terrain.value.image && u.weather.value.image),
    )
    this.satellites.children.forEach((m, i) => {
      const a = i * 2.39 + time * (0.17 + 0.02 * i) + this.spin
      m.position.set(Math.cos(a) * 1.44, Math.sin(a) * 0.67, Math.sin(a) * 1.23)
    })
  }
  dispose() {
    this.materials.forEach((m) => m.dispose())
  }
}

function belt() {
  const rng = random(72532),
    density = 2150
  const mesh = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial({ roughness: 0.99, metalness: 0.14 }),
    density,
  )
  const obj = new T.Object3D()
  for (let i = 0; i < density; i++) {
    const a = rng() * Math.PI * 2
    const d = 132 + (rng() - 0.5) * 23
    const r = 0.045 + 0.99 * rng() ** 8
    obj.position.set(d * Math.cos(a), (rng() - 0.5) * 8, d * Math.sin(a))
    obj.rotation.set(rng() * 6, rng() * 6, rng() * 6)
    obj.scale.set(r, r * (0.5 + rng()), r * (0.6 + rng()))
    obj.updateMatrix()
    mesh.setMatrixAt(i, obj.matrix)
    mesh.setColorAt(i, new T.Color().setHSL(0.56 + rng() * 0.17, 0.14, 0.12 + rng() * 0.53))
  }
  mesh.rotation.z = -0.16
  mesh.position.set(0, -21, -28)
  return mesh
}

// A moving cloud in camera space. Each streak has independent depth and phase.
function stars() {
  const rng = random(7660),
    coords: number[] = [],
    end: number[] = []
  for (let i = 0; i < 680; i++) {
    const a = rng() * Math.PI * 2,
      r = 2 + rng() * 30,
      phase = rng()
    for (let j = 0; j < 2; j++) {
      coords.push(Math.cos(a) * r, Math.sin(a) * r, phase)
      end.push(j)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  geo.setAttribute('tail', new T.Float32BufferAttribute(end, 1))
  const mat = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { time: { value: 0 }, speed: { value: 0 }, warp: { value: 0 } },
    vertexShader: `
      attribute float tail;
      uniform float time,speed,warp;
      varying float strength;
      void main(){
        float z=1.+50.*fract(position.z-time);
        strength=(1.-tail*.9)*(.28*speed+.91*warp)*(1.-smoothstep(16.,50.,z));
        z+=tail*(.45*speed+13.*warp);
        gl_Position=projectionMatrix*vec4(position.xy,-z,1.);
      }`,
    fragmentShader: `varying float strength;void main(){gl_FragColor=vec4(.55,.88,1.,strength);}`,
  })
  const streaks = new T.LineSegments(geo, mat)
  streaks.frustumCulled = false
  return streaks
}
function stellarDisc() {
  const material = new T.ShaderMaterial({
    uniforms: { clock: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v; uniform float clock;void main(){
      float r=length(v)*6.,a=atan(v.y,v.x);
      float flare=.83+.24*sin(a*79.+clock)*cos(a*158.-clock*.6)+.13*cos(a*17.-clock);
      float corona=exp(-max(0.,r-1.)*3.)*flare;
      float core=1.-smoothstep(.86,1.04,r);
      vec3 color=vec3(1.,.94,.76)*core+vec3(1.,.45,.12)*(corona+exp(-r*.69));
      color+=vec3(1.,.69,.49)*exp(-abs(v.y)*190.)*pow(max(0.,1.-r/6.),2.)*.55;
      gl_FragColor=vec4(color,1.);
    }`,
  })
  const disc = new T.Mesh(plane, material)
  disc.position.copy(sun.center)
  disc.scale.setScalar(sun.radius * 6)
  return disc
}

// Visible spheres are limited to the largest projected worlds.
// Distant worlds retain a position in the navigable star field.
export class Space {
  private renderer: T.WebGLRenderer
  private scene = new T.Scene()
  private maps = new Maps()
  private craft
  private cockpit = canopy()
  private rocks = belt()
  private field = stars()
  private star = stellarDisc()
  private planets = new Map<World, Planet>()
  private frustum = new T.Frustum()
  private clip = new T.Matrix4()
  private bounds = new T.Sphere()
  private sky = new T.TextureLoader().load('./sky.webp')
  private dome: T.Mesh<T.SphereGeometry, T.MeshBasicMaterial>
  private time = 0
  private slowFrames = 0
  constructor(
    canvas: HTMLCanvasElement,
    private camera: T.PerspectiveCamera,
    private pilot: Pilot,
    login: string,
    private at: number,
  ) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    this.renderer.setClearColor(0x030916)
    this.craft = aircraft(login)
    this.sky.colorSpace = T.SRGBColorSpace
    this.sky.wrapS = T.MirroredRepeatWrapping
    this.sky.repeat.set(2, 1)
    this.sky.offset.x = 0.06
    this.dome = new T.Mesh(
      new T.SphereGeometry(3200, 48, 32),
      new T.MeshBasicMaterial({ map: this.sky, side: T.BackSide, depthWrite: false, fog: false }),
    )
    this.dome.renderOrder = -5
    this.scene.add(this.dome, this.star, this.rocks, this.field, this.craft.group, camera)
    camera.add(this.cockpit)
    const key = new T.DirectionalLight(0xffecc8, 3.8)
    key.position.set(1, 3, -0.4)
    const rim = new T.DirectionalLight(0x65b6ff, 2.55)
    rim.position.set(-1, 1, 1)
    this.scene.add(key, rim, new T.HemisphereLight(0xd0e3ff, 0x474071, 1.15))
    const points = new T.BufferGeometry().setFromPoints(pilot.worlds.map((w) => w.center))
    this.scene.add(
      new T.Points(
        points,
        new T.PointsMaterial({
          size: 2,
          sizeAttenuation: false,
          color: 0xa9d3ff,
          transparent: true,
          opacity: 0.76,
        }),
      ),
    )
  }
  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false)
  }
  draw(dt: number, cockpit: boolean, cameraScale: number) {
    const { camera, pilot } = this
    // Keep controls responsive on integrated graphics, particularly at high DPI.
    this.slowFrames = dt > 0.065 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1)
    if (this.slowFrames >= 9 && this.renderer.getPixelRatio() > 0.7) {
      this.renderer.setPixelRatio(Math.max(0.7, this.renderer.getPixelRatio() - 0.4))
      this.slowFrames = 0
    }
    if (pilot.motion) this.time += dt
    const t = this.time
    this.dome.position.copy(camera.position)
    this.star.quaternion.copy(camera.quaternion)
    this.star.material.uniforms.clock.value = t
    this.frustum.setFromProjectionMatrix(
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const near: World[] = []
    for (const world of pilot.worlds) {
      this.bounds.set(world.center, world.radius * 2.04)
      if (
        (world === pilot.target ||
          world.center.distanceToSquared(camera.position) < detailRange ** 2) &&
        this.frustum.intersectsSphere(this.bounds)
      )
        near.push(world)
    }
    const rank = (w: World) =>
      w === pilot.target ? 0 : w.center.distanceToSquared(camera.position) / (w.radius * w.radius)
    if (near.length > 32) {
      near.sort((a, b) => rank(a) - rank(b))
      near.length = 32
    }
    for (const [world, planet] of this.planets) {
      planet.group.visible = false
      if (this.planets.size > 52 && !near.includes(world)) {
        this.scene.remove(planet.group)
        planet.dispose()
        this.planets.delete(world)
      }
    }
    for (const w of near) {
      let planet = this.planets.get(w)
      if (!planet) {
        planet = new Planet(w, this.maps, this.at)
        this.planets.set(w, planet)
        this.scene.add(planet.group)
      }
      planet.group.visible = true
      planet.update(t)
    }
    this.rocks.rotation.y = t * 0.004
    this.cockpit.visible = cockpit
    const extent = Math.tan((camera.fov * Math.PI) / 360)
    this.cockpit.scale.set(extent * camera.aspect, extent, 1)
    this.craft.group.visible = !cockpit
    this.craft.group.position.copy(pilot.position)
    this.craft.group.rotation.set(pilot.pitch + 0.22, -pilot.yaw, pilot.bank, 'YXZ')
    this.craft.group.scale.setScalar((1 - pilot.approach) * cameraScale)
    const power = Math.min(1, Math.abs(pilot.speed) / 84 + pilot.warp)
    this.craft.update(power, t)
    const u = this.field.material.uniforms
    u.time.value += pilot.motion ? dt * (0.05 + power * 1.17) : 0
    u.warp.value = pilot.warp
    u.speed.value = pilot.motion ? power : 0
    this.renderer.render(this.scene, camera)
  }
  dispose() {
    this.scene.traverse((obj) => {
      if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.LineSegments) {
        obj.geometry.dispose()
        obj.material.dispose()
      }
    })
    this.camera.remove(this.cockpit)
    this.rocks.dispose()
    this.maps.dispose()
    this.sky.dispose()
    this.renderer.dispose()
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss()
  }
}
