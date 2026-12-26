import * as T from 'three'
import { hash, random } from '../model'

export function design(login: string) {
  const seed = hash(login.toLowerCase()),
    rnd = random(seed)
  return {
    id: (seed % 0xfff).toString(16).toUpperCase().padStart(3, '0'),
    span: 1.75 + rnd() * 0.59,
    sweep: 0.76 + rnd() * 0.66,
    spine: 0.38 + rnd() * 0.35,
    accent: [0x47d5d9, 0xff784e, 0x769fff, 0xf5b344, 0x9982fd][Math.floor(rnd() * 5)],
  }
}

type XYZ = [number, number, number]
const white = 0xe6edf1,
  steel = 0x5b708d,
  carbon = 0x202c42,
  glass = 0x0b243c,
  azure = 0x8bf9ff

// Bake the shaped plates, vents and cockpit rails into two draw calls per hull.
class Plating {
  private xyz: number[] = []
  private colors: number[] = []
  add(geo: T.BufferGeometry, hex: number, at: XYZ = [0, 0, 0], angles: XYZ = [0, 0, 0]) {
    const c = new T.Color(hex)
    geo.rotateX(angles[0])
    geo.rotateY(angles[1])
    geo.rotateZ(angles[2])
    geo.translate(...at)
    const p = geo.getAttribute('position')
    const index = geo.getIndex()
    for (let i = 0; i < (index?.count ?? p.count); i++) {
      const n = index ? index.getX(i) : i
      this.xyz.push(p.getX(n), p.getY(n), p.getZ(n))
      this.colors.push(c.r, c.g, c.b)
    }
    geo.dispose()
  }
  box(hex: number, at: XYZ, size: XYZ, angles?: XYZ) {
    this.add(new T.BoxGeometry(...size), hex, at, angles)
  }
  tube(hex: number, at: XYZ, start: number, end: number, length: number) {
    this.add(new T.CylinderGeometry(end, start, length, 16), hex, at, [Math.PI / 2, 0, 0])
  }
  rail(hex: number, points: XYZ[], size: number) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    this.add(new T.TubeGeometry(curve, 22, size, 8), hex)
  }
  panel(hex: number, top: XYZ[], depth = 0.018) {
    const positions: number[] = []
    const bottom = top.map(([x, y, z]) => [x, y - depth, z] as XYZ)
    for (let i = 1; i < top.length - 1; i++) {
      positions.push(
        ...top[0],
        ...top[i],
        ...top[i + 1],
        ...bottom[0],
        ...bottom[i + 1],
        ...bottom[i],
      )
    }
    for (let i = 0; i < top.length; i++) {
      const j = (i + 1) % top.length
      positions.push(...top[i], ...bottom[i], ...top[j], ...bottom[i], ...bottom[j], ...top[j])
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    this.add(geometry, hex)
  }
  mesh(lit = false) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.computeVertexNormals()
    const options = { vertexColors: true, side: T.DoubleSide }
    const material = lit
      ? new T.MeshBasicMaterial(options)
      : new T.MeshStandardMaterial({
          ...options,
          roughness: 0.48,
          metalness: 0.31,
          flatShading: true,
        })
    return new T.Mesh(geometry, material)
  }
}

const jetShader = `
varying vec2 v;
uniform float charge;
void main(){
  float d=abs(v.x*2.-1.);
  float heat=exp(-d*d*(3.8+v.y*7.))*(1.-smoothstep(.0,1.,v.y));
  vec3 flame=mix(vec3(.21,.45,1.),vec3(.39,.92,1.),1.-d);
  gl_FragColor=vec4(flame*(1.+2.*heat),heat*(.66+charge*.34));
}`
function plume() {
  const mat = new T.ShaderMaterial({
    uniforms: { charge: { value: 0 } },
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: jetShader,
  })
  const g = new T.PlaneGeometry(0.76, 1)
  g.translate(0, 0.5, 0)
  g.rotateX(Math.PI / 2)
  return new T.Mesh(g, mat)
}
function exhaust() {
  const material = new T.ShaderMaterial({
    uniforms: { strength: { value: 1 } },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `varying vec2 v;void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;uniform float strength;void main(){float r=dot(v,v);float k=exp(-6.*r)*strength;gl_FragColor=vec4(.18,.76,1.,k);}`,
  })
  return new T.Mesh(new T.PlaneGeometry(1.34, 0.92), material)
}

export function aircraft(login: string) {
  const hull = new Plating(),
    lighting = new Plating(),
    group = new T.Group()
  const { span, sweep, spine, accent } = design(login)
  const jets: ReturnType<typeof plume>[] = [],
    glows: ReturnType<typeof exhaust>[] = []

  hull.tube(steel, [0, 0, -0.6], 0.042, 0.305, 2.4)
  hull.tube(carbon, [0, 0, 0.79], 0.31, 0.24, 0.64)
  hull.tube(steel, [0, 0, 1.114], 0.226, 0.215, 0.052)
  hull.tube(carbon, [0, 0, 1.149], 0.194, 0.18, 0.034)
  for (let i = -2; i <= 2; i++) {
    hull.box(steel, [0, 0.054 * i, 1.18], [0.294 - Math.abs(i) * 0.037, 0.024, 0.028])
  }
  hull.tube(white, [0, 0.008, -1.43], 0.04, 0.132, 0.78)
  hull.tube(glass, [0, 0.127, -0.48], 0.035, 0.25, 0.95)
  hull.tube(steel, [0, 0.132, 0.026], 0.248, 0.242, 0.077)
  hull.tube(glass, [0, 0.124, 0.15], 0.245, 0.19, 0.24)
  hull.tube(white, [0, 0.112, 0.44], 0.208, 0.197, 0.34)
  hull.box(steel, [0, 0.128, 0.75], [0.23, 0.14, 0.42])
  for (let i = 0; i < 5; i++) hull.box(carbon, [0, 0.207, 0.61 + i * 0.07], [0.175, 0.032, 0.039])
  for (const s of [-1, 1]) {
    hull.panel(
      white,
      [
        [0.08 * s, 0.058, -1.33],
        [0.4 * s, 0.075, -0.53],
        [0.83 * s, 0.048, 0.12],
        [0.45 * s, 0.174, 0.67],
        [0.13 * s, 0.169, 0.92],
      ],
      0.16,
    )
    hull.panel(accent, [
      [0.16 * s, 0.091, -1.03],
      [0.36 * s, 0.12, -0.49],
      [0.42 * s, 0.123, -0.27],
      [0.22 * s, 0.137, -0.5],
    ])
    hull.panel(
      carbon,
      [
        [0.44 * s, 0.026, -0.5],
        [span * s, 0.091, sweep - 0.31],
        [span * s, 0.09, sweep + 0.068],
        [0.88 * s, 0.064, 1.16],
        [0.51 * s, 0.12, 1.1],
      ],
      0.09,
    )
    hull.panel(
      white,
      [
        [0.65 * s, 0.089, -0.33],
        [(span - 0.09) * s, 0.108, sweep - 0.29],
        [(span - 0.15) * s, 0.112, sweep + 0.015],
        [0.84 * s, 0.102, 0.98],
      ],
      0.04,
    )
    hull.panel(accent, [
      [0.95 * s, 0.115, 0.07],
      [(span - 0.1) * s, 0.132, sweep - 0.21],
      [(span - 0.14) * s, 0.134, sweep - 0.085],
      [0.89 * s, 0.113, 0.19],
    ])
    hull.panel(steel, [
      [0.85 * s, 0.127, 0.37],
      [(span - 0.23) * s, 0.126, sweep - 0.076],
      [(span - 0.25) * s, 0.13, sweep],
      [0.92 * s, 0.127, 0.91],
    ])
    hull.tube(carbon, [span * s, 0.067, sweep - 0.27], 0.024, 0.055, 0.83)
    hull.tube(steel, [span * s, 0.067, sweep - 0.65], 0.012, 0.024, 0.39)
    lighting.tube(s < 0 ? 0xff513b : 0x56ffcf, [span * s, 0.067, sweep + 0.155], 0.05, 0.043, 0.045)
    const x = 0.612 * s
    hull.tube(carbon, [x, 0, -0.36], 0.166, 0.212, 0.53)
    hull.tube(white, [x, 0, 0.211], 0.226, 0.267, 0.69)
    hull.tube(accent, [x, 0, 0.59], 0.264, 0.26, 0.073)
    hull.tube(steel, [x, 0, 0.755], 0.254, 0.26, 0.265)
    hull.tube(carbon, [x, 0, 1.011], 0.266, 0.206, 0.32)
    for (let k = 0; k < 4; k++)
      hull.tube(steel, [x, 0, 0.86 + k * 0.084], 0.283 - k * 0.016, 0.282 - k * 0.016, 0.035)
    lighting.tube(0x2986ff, [x, 0, 1.178], 0.187, 0.18, 0.038)
    lighting.tube(azure, [x, 0, 1.211], 0.148, 0.13, 0.025)
    hull.panel(
      white,
      [
        [x, 0.211, 0.12],
        [x + s * 0.255, spine, 0.77],
        [x + s * 0.273, spine + 0.037, 1.08],
        [x, 0.18, 0.86],
      ],
      0.048,
    )
    hull.panel(accent, [
      [x + s * 0.202, spine - 0.086, 0.685],
      [x + s * 0.27, spine + 0.003, 0.78],
      [x + s * 0.281, spine + 0.044, 1.09],
      [x + s * 0.216, spine - 0.077, 1.013],
    ])
    lighting.box(azure, [x + s * 0.264, spine + 0.037, 1.045], [0.065, 0.017, 0.102])
    lighting.box(0x4adbff, [0.384 * s, 0.154, 0.745], [0.036, 0.025, 0.365])
    const jet = plume(),
      glow = exhaust()
    jet.position.set(x, 0, 1.231)
    jet.rotation.x = -0.22
    glow.position.set(x, 0, 1.26)
    jets.push(jet)
    glows.push(glow)
    group.add(jet, glow)
  }
  group.add(hull.mesh(), lighting.mesh(true))
  return {
    group,
    update(power: number, time: number) {
      for (const [i, jet] of jets.entries()) {
        jet.scale.z = 0.66 + power * 4.2 + 0.07 * Math.sin(time * 34 + i * 2)
        jet.material.uniforms.charge.value = power
        glows[i].material.uniforms.strength.value = 0.68 + power * 0.4
      }
    },
  }
}

// Camera-local canopy struts. Values are per unit of half-height at z = -1.
export function canopy() {
  const frame = new Plating(),
    lights = new Plating()
  const group = new T.Group()
  for (const s of [-1, 1]) {
    const path: XYZ[] = [
      [0.89 * s, -1.2, -1],
      [0.98 * s, -0.2, -1],
      [0.87 * s, 0.55, -1],
      [0.62 * s, 1.08, -1],
    ]
    frame.rail(carbon, path, 0.068)
    frame.rail(
      steel,
      path.map(([x, y, z]) => [x - s * 0.045, y, z + 0.016]),
      0.024,
    )
    lights.rail(
      azure,
      path.map(([x, y, z]) => [x - s * 0.061, y, z + 0.027]),
      0.004,
    )
    frame.panel(
      carbon,
      [
        [1.25 * s, -1.2, -0.99],
        [1.08 * s, -0.39, -1],
        [0.718 * s, -0.523, -0.99],
        [0.466 * s, -0.882, -1],
      ],
      0.042,
    )
    frame.rail(
      steel,
      [
        [1.03 * s, -0.396, -1],
        [0.71 * s, -0.527, -0.99],
        [0.464 * s, -0.872, -1],
      ],
      0.024,
    )
    for (let i = 0; i < 9; i++) {
      lights.box(
        i < 7 ? azure : 0xffae51,
        [s * (0.758 + i * 0.026), -0.58 + i * 0.009, -0.962],
        [0.012, 0.043, 0.012],
        [0, 0, -s * 0.145],
      )
    }
  }
  group.add(frame.mesh(), lights.mesh(true))
  return group
}
