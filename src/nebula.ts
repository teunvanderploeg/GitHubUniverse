import { random } from './model'

// A tileable density volume shared by the WGSL and GLSL ray marchers. Keeping
// this pass at quarter resolution leaves most of the GPU budget for planets.
const side = 64
function volume() {
  const rng = random(0x4329)
  return Uint8Array.from({ length: side ** 3 }, () => rng() * 256)
}
type Render = (params: Float32Array) => void
const wgsl = `
@group(0) @binding(0) var cloud:texture_3d<f32>;
@group(0) @binding(1) var filtering:sampler;
@group(0) @binding(2) var<uniform> scene:vec4f;
@vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
  let p=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
  return vec4f(p[i],0,1);
}
fn noise(p:vec3f)->f32{return textureSampleLevel(cloud,filtering,p,0.).x;}
@fragment fn dust(@builtin(position) point:vec4f)->@location(0) vec4f{
  let uv=point.xy/scene.xy-.5;
  let ray=normalize(vec3f(uv*vec2f(1.7,1.),1.2));
  var light=vec3f(0.);
  var opacity=0.;
  for(var i=0;i<14;i++){
    let d=f32(i)/14.;
    let p=ray*(.85+d*.33)+vec3f(scene.w*.15,0.,scene.z*.007);
    let veil=abs(p.y+.34*p.x+(noise(p*.06)-.5)*.24);
    let f=noise(p*.135)*.61+noise(p*.39)*.28+noise(p*1.22)*.11;
    let density=max(0.,f-.34-1.42*veil)*(1.-opacity)*.39;
    let hue=mix(vec3f(.09,.49,.95),vec3f(.6,.24,.92),smoothstep(-.35,.35,p.x));
    light+=hue*density*(.28+f*.79);
    opacity+=density;
  }
  return vec4f(light*.44,opacity*.44);
}`
async function webgpu(canvas: HTMLCanvasElement, lost: () => void): Promise<Render | undefined> {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) return
  const device = await adapter.requestDevice()
  const module = device.createShaderModule({ code: wgsl })
  const format = navigator.gpu.getPreferredCanvasFormat()
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex' },
    fragment: { module, entryPoint: 'dust', targets: [{ format }] },
  })
  const size: [number, number, number] = [side, side, side]
  const tex = device.createTexture({
    size,
    format: 'r8unorm',
    dimension: '3d',
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
  })
  device.queue.writeTexture(
    { texture: tex },
    volume(),
    { bytesPerRow: side, rowsPerImage: side },
    size,
  )
  const sampler = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
  })
  const buffer = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: tex.createView() },
      { binding: 1, resource: sampler },
      { binding: 2, resource: { buffer } },
    ],
  })
  const ctx = canvas.getContext('webgpu')
  if (!ctx) {
    device.destroy()
    return
  }
  ctx.configure({ device, format, alphaMode: 'premultiplied' })
  void device.lost.then(lost)
  return (params) => {
    device.queue.writeBuffer(buffer, 0, params as Float32Array<ArrayBuffer>)
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: ctx.getCurrentTexture().createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: [0, 0, 0, 0],
        },
      ],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group)
    pass.draw(3)
    pass.end()
    device.queue.submit([encoder.finish()])
  }
}
function webgl(canvas: HTMLCanvasElement, lost: () => void): Render | undefined {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: true,
  })
  if (!gl) return
  canvas.addEventListener('webglcontextlost', lost, { once: true })
  const program = gl.createProgram()!
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, '#version 300 es\n' + source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  compile(
    gl.VERTEX_SHADER,
    `void main(){
    gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);
  }`,
  )
  compile(
    gl.FRAGMENT_SHADER,
    `
  precision highp float;
  uniform highp sampler3D cloud;
  uniform vec4 scene;
  out vec4 result;
  float n(vec3 p){return texture(cloud,p).r;}
  void main(){
    vec2 uv=gl_FragCoord.xy/scene.xy-.5;
    vec3 ray=normalize(vec3(uv*vec2(1.7,-1.),1.2));
    vec3 light=vec3(0.);
    float opacity=0.;
    for(int i=0;i<10;i++){
      vec3 p=ray*(.85+float(i)*.033)+vec3(scene.w*.15,0.,scene.z*.007);
      float veil=abs(p.y+.34*p.x+(n(p*.06)-.5)*.24);
      float f=n(p*.135)*.61+n(p*.39)*.28+n(p*1.22)*.11;
      float density=max(0.,f-.34-1.42*veil)*(1.-opacity)*.53;
      vec3 hue=mix(vec3(.09,.49,.95),vec3(.6,.24,.92),smoothstep(-.35,.35,p.x));
      light+=hue*density*(.28+f*.79);
      opacity+=density;
    }
    result=vec4(light,opacity)*.44;
  }`,
  )
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)
  const scene = gl.getUniformLocation(program, 'scene')
  gl.bindTexture(gl.TEXTURE_3D, gl.createTexture())
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, side, side, side, 0, gl.RED, gl.UNSIGNED_BYTE, volume())
  return (params) => {
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform4fv(scene, params)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}

export class Nebula {
  private draw?: Render
  private last = -1
  constructor(
    public canvas: HTMLCanvasElement,
    private wake: () => void,
  ) {}
  async init() {
    const lost = () => {
      this.draw = undefined
      this.canvas.hidden = true
      this.wake()
    }
    if (!new URLSearchParams(location.search).has('webgl')) {
      this.draw = await webgpu(this.canvas, lost).catch(() => undefined)
      if (this.draw) this.canvas.dataset.api = 'WebGPU'
    }
    if (!this.draw) {
      this.draw = webgl(this.canvas, lost)
      if (this.draw) this.canvas.dataset.api = 'WebGL 2'
    }
    this.wake()
  }
  frame(w: number, h: number, t: number, yaw: number, enabled: boolean, force = false) {
    if (!this.draw || !enabled) {
      this.canvas.hidden = true
      return
    }
    const width = Math.min(480, Math.ceil(w / 4)),
      height = Math.min(360, Math.ceil(h / 4))
    if (width !== this.canvas.width || height !== this.canvas.height) {
      this.canvas.width = width
      this.canvas.height = height
    } else if (!force && !this.canvas.hidden && t !== this.last && t - this.last < 0.075) return
    this.canvas.hidden = false
    this.last = t
    this.draw(new Float32Array([width, height, t, yaw]))
  }
}
