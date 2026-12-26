import * as T from 'three'
import { biome } from '../palette'
import { hash, type Repo } from '../model'
import { clamp, terrainTiles, type Tile } from './layout'

// These shaders work in display space. Their colors are chosen together with the facade shader.
export const sun = new T.Vector3(-0.69, 0.102, -0.54).normalize()
export const air = `
 uniform vec3 lightDir, accent;
 uniform float seconds;
 float saturate(float n){return clamp(n,0.,1.);}
 vec3 haze(vec3 color,vec3 p){
   vec3 path=p-cameraPosition;
   float scatter=pow(saturate(dot(normalize(path),lightDir)),4.);
   vec3 tint=mix(vec3(.33,.45,.69),vec3(.99,.44,.28),scatter);
   float effect=saturate(1.-exp(-.00175*max(length(path)-24.,0.)));
   return mix(color,tint,effect);
 }
`
const worldVertex = `
  varying vec3 p;
  void main(){
    p=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`
const sky =
  air +
  `
  uniform sampler2D clouds,orb,stars;
  varying vec3 p;
  void main(){
    vec3 ray=normalize(p-cameraPosition);
    float h=max(.0,ray.y);
    float facing=dot(ray,lightDir);
    float delta=length(ray-lightDir);
    float dawn=pow(saturate(facing),3.);
    vec3 color=mix(vec3(.53,.53,.78),vec3(1.,.51,.27),dawn);
    vec3 dusk=mix(vec3(.075,.115,.26),accent*.35,.49);
    color=mix(dusk,color,exp(-h*7.));
    color=mix(color,vec3(.013,.029,.10),smoothstep(.15,.55,h));
    vec2 sUV=vec2(atan(ray.x,ray.z)*.15915,asin(ray.y)*.31831);
    color+=texture2D(stars,sUV*2.+vec2(.4,.51)).rgb*smoothstep(.03,.41,h)*.82;
    // A distant moon and a narrow, inclined dust belt. Both move with the camera, not the HUD.
    vec3 axis=normalize(vec3(-.12,.164,-.97));
    vec3 tangent=normalize(cross(vec3(0.,1.,0.),axis));
    vec3 up=cross(axis,tangent);
    vec2 point=vec2(dot(ray,tangent),dot(ray,up))/.1;
    float r=length(point);
    if(dot(axis,ray)>0.){
      if(r<1.){
        vec3 n=vec3(point,sqrt(1.-r*r));
        vec2 uv=vec2(atan(n.x,n.z)*.15915+.31,asin(n.y)*.31831+.5);
        vec3 terrain=texture2D(orb,uv).rgb;
        float diffuse=pow(max(0.,dot(n,normalize(vec3(.83,-.4,.15)))),.64);
        vec3 disc=terrain*vec3(.87,.75,.73)*diffuse;
        disc+=vec3(.71,.81,1.)*pow(1.-n.z,2.4)*(.14+.8*diffuse);
        color=color*.84+disc*.85;
      }
      color+=accent*.17*exp(-abs(r-1.)*13.);
      vec2 plane=mat2(.945,-.327,.327,.945)*point;
      float ring=length(plane*vec2(1.,5.3));
      if(ring>1.3&&ring<2.1&&(plane.y<0.||r>=1.)){
        float a=smoothstep(1.3,1.58,ring)*(1.-smoothstep(1.77,2.1,ring));
        color+=vec3(.81,.8,.93)*a*(.17+.12*sin(46.*ring))*(.6+.4*point.x);
      }
    }
    vec2 coord=ray.xz/(h+.032)*.028+vec2(.6+seconds*.00047,.53);
    float bank=texture2D(clouds,coord).r;
    float shade=texture2D(clouds,coord+lightDir.xz*.003).r;
    color=mix(color,mix(vec3(.25,.32,.54),vec3(1.,.64,.42),dawn)+(bank-shade)*.13,
      bank*.64*smoothstep(.01,.08,h)*(1.-smoothstep(.14,.37,h)));
    color+=vec3(.54,.24,.055)*exp(-4.6*delta);
    color+=vec3(1.,.61,.14)*exp(-27.*delta);
    color+=(1.-smoothstep(.024,.027,delta))*vec3(.92,.98,.89);
    color+=vec3(.37,.16,.07)*exp(-510.*abs(ray.y-lightDir.y))*exp(-5.*delta);
    gl_FragColor=vec4(color,1.);
  }`
const rock =
  air +
  `
  varying vec3 p;
  uniform sampler2D noiseMap;
  void main(){
    if(p.y<-.01)discard;
    vec3 n=normalize(cross(dFdx(p),dFdy(p)));
    float a=texture2D(noiseMap,p.xz*.002).b;
    float b=texture2D(noiseMap,p.xz*.019).g;
    float facing=saturate(dot(n,lightDir)+.04);
    vec3 stone=vec3(.09,.125,.225)+accent*(.08*a+.07*n.y);
    stone+=facing*(.49+.43*b)*vec3(.75,.37,.31);
    float frost=smoothstep(15.,57.,p.y+11.*b+17.*a)*smoothstep(.37,.83,n.y);
    stone=mix(stone,vec3(.46,.51,.65)+vec3(.48,.25,.19)*facing,frost*.68);
    stone=mix(stone,vec3(.32,.43,.55),exp(-p.y*.15)*.64);
    gl_FragColor=vec4(haze(stone,p),1.);
  }`
const sea =
  air +
  `
  uniform sampler2D reflection,noiseMap;
  uniform vec2 resolution;
  varying vec3 p;
  void main(){
    vec2 uv=gl_FragCoord.xy/resolution;
    vec2 field=p.xz*vec2(.004,.012);
    vec2 wave=texture2D(noiseMap,field+seconds*.003).gb-.5;
    wave+=texture2D(noiseMap,field*3.2-seconds*.003).rr*.52-.26;
    vec3 eye=normalize(cameraPosition-p);
    float slope=max(eye.y,.055);
    vec3 mirrored=texture2D(reflection,vec2(uv.x,1.-uv.y)+wave*vec2(.008,.025)).rgb;
    float sheen=pow(max(0.,dot(normalize(reflect(-lightDir,normalize(vec3(wave.x*.21,1.,wave.y*.46)))),eye)),82.);
    vec3 base=vec3(.023,.078,.147)+accent*.14+wave.y*.031;
    vec3 color=mix(base,mirrored,.26+.72*pow(1.-slope,2.));
    color+=sheen*vec3(1.,.54,.18);
    gl_FragColor=vec4(haze(color,p),1.);
  }`
const fog =
  air +
  `
  varying vec2 uv0;
  uniform float passage;
  uniform sampler2D clouds;
  void main(){
    vec2 p=uv0-.5;
    vec2 coord=.5+p*(.24+.77*passage);
    float a=texture2D(clouds,coord).r;
    float b=texture2D(clouds,coord*.52+vec2(.25,.1+passage*.3)).r;
    float density=(.28+a*.9+b*.64)*passage;
    gl_FragColor=vec4(mix(vec3(.29,.4,.59),vec3(.99,.82,.77),.79-uv0.x*.64+.24*b),saturate(density));
  }`

// Tile skirts close seams between unequal neighboring quadtree levels.
function mountain(tile: Tile, radius: number, seed: number) {
  const n = 22,
    positions: number[] = [],
    indices: number[] = []
  function height(x: number, z: number) {
    const fromShore = Math.hypot(x, z) - radius
    const a = seed * 0.017
    const ridge =
      1 -
      Math.abs(
        Math.sin(0.016 * x + a) * Math.cos(0.029 * z) + 0.27 * Math.sin(0.046 * z + 0.037 * x),
      )
    const rock =
      Math.sin(0.131 * x + 0.119 * z) +
      0.7 * Math.cos(0.22 * z - 0.17 * x) +
      0.45 * Math.sin(0.25 * x + 0.28 * z)
    const peaks =
      (0.28 + Math.pow(Math.max(0, ridge), 2)) * (36 + 19 * Math.cos(0.015 * x + 0.03 * z + a))
    const coast = clamp((fromShore - 19) / 90, 0, 1)
    const gap = Math.atan2(z, x)
    // Keep an opening through the mountains on the sunward coast.
    const inlet = Math.pow(Math.max(0, Math.cos(gap - Math.atan2(sun.z, sun.x))), 12)
    return Math.max(-3, -8 + coast * (peaks + rock * 4) * (1 - inlet * 0.82))
  }
  for (let j = -1; j <= n + 1; j++)
    for (let i = -1; i <= n + 1; i++) {
      const x = tile.x + (clamp(i, 0, n) / n - 0.5) * tile.size,
        z = tile.z + (clamp(j, 0, n) / n - 0.5) * tile.size
      const edge = i < 0 || j < 0 || i > n || j > n
      const k = positions.length / 3
      positions.push(x, height(x, z) - (edge ? 22 : 0), z)
      if (i > -1 && j > -1) indices.push(k - n - 4, k - 1, k, k - n - 4, k, k - n - 3)
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return geo
}
export class Horizon {
  private pool = new Map<string, T.Mesh>()
  private coast: T.ShaderMaterial
  private ocean: T.Mesh
  private sky: T.Mesh
  private deck: T.Mesh
  private mirrors = new T.WebGLRenderTarget(440, 260)
  private mirrorView = new T.PerspectiveCamera()
  private sample = new T.Vector3(Infinity, 0, 0)
  private textures: T.Texture[] = []
  private clock = { value: 0 }
  private fogAmount = { value: 0 }
  private resolution = { value: new T.Vector2() }
  private seed: number
  private count = 0
  private scene: T.Scene
  constructor(scene: T.Scene, r: Repo, refresh: () => void) {
    this.scene = scene
    this.seed = hash(r.name) % 1024
    const texture = (url: string) => {
      const map = new T.TextureLoader().load(url, refresh)
      map.wrapS = map.wrapT = T.RepeatWrapping
      this.textures.push(map)
      return { value: map }
    }
    const shared = {
      lightDir: { value: sun },
      accent: { value: new T.Color(biome(r.language).tint) },
      seconds: this.clock,
      clouds: texture('./worlds/clouds.webp'),
      stars: texture('./sky.webp'),
      orb: texture('./worlds/gas.webp'),
      noiseMap: texture('./terrain.webp'),
    }
    const mat = (fragmentShader: string, uniforms: Record<string, T.IUniform> = {}) =>
      new T.ShaderMaterial({
        vertexShader: worldVertex,
        fragmentShader,
        uniforms: { ...shared, ...uniforms },
      })
    this.coast = mat(rock)
    const skyMat = mat(sky)
    skyMat.side = T.BackSide
    skyMat.depthWrite = false
    this.sky = new T.Mesh(new T.SphereGeometry(1600, 48, 32), skyMat)
    this.sky.renderOrder = -2
    this.ocean = new T.Mesh(
      new T.PlaneGeometry(3300, 3300).rotateX(-Math.PI / 2),
      mat(sea, { resolution: this.resolution, reflection: { value: this.mirrors.texture } }),
    )
    this.deck = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: { ...shared, passage: this.fogAmount },
        vertexShader:
          'varying vec2 uv0; void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: fog,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      }),
    )
    this.deck.renderOrder = 99
    this.deck.frustumCulled = false
    scene.add(this.sky, this.ocean, this.deck)
  }
  before(
    renderer: T.WebGLRenderer,
    camera: T.PerspectiveCamera,
    radius: number,
    seconds: number,
    passage: number,
    forceReflection: boolean,
  ) {
    this.clock.value = seconds
    const { x, y, z } = camera.position
    if (this.sample.distanceTo(camera.position) > 11) {
      this.sample.copy(camera.position)
      const tiles = terrainTiles(x, y, z, radius)
      const keep = new Set<string>()
      for (const tile of tiles) {
        const id = [tile.x, tile.z, tile.size, radius].join('/')
        keep.add(id)
        if (!this.pool.has(id)) {
          const piece = new T.Mesh(mountain(tile, radius, this.seed), this.coast)
          this.pool.set(id, piece)
          this.scene.add(piece)
        }
      }
      for (const [id, piece] of this.pool)
        if (!keep.has(id)) {
          this.scene.remove(piece)
          piece.geometry.dispose()
          this.pool.delete(id)
        }
    }
    this.fogAmount.value = passage
    renderer.getDrawingBufferSize(this.resolution.value)
    const { x: w, y: h } = this.resolution.value
    this.mirrors.setSize(Math.min(750, Math.floor(w * 0.4)), Math.min(490, Math.floor(h * 0.4)))
    if (forceReflection || this.count++ % 2 === 0 || passage > 0) {
      this.mirrorView.copy(camera)
      const p = camera.getWorldDirection(new T.Vector3())
      this.mirrorView.position.y = -y
      this.mirrorView.lookAt(x + p.x, -y - p.y, z + p.z)
      this.sky.position.copy(this.mirrorView.position)
      this.ocean.visible = this.deck.visible = false
      renderer.setRenderTarget(this.mirrors)
      renderer.render(this.scene, this.mirrorView)
      renderer.setRenderTarget(null)
    }
    this.ocean.visible = true
    this.deck.visible = passage > 0.001
    this.sky.position.copy(camera.position)
  }
  dispose() {
    this.mirrors.dispose()
    this.textures.forEach((t) => t.dispose())
  }
}
