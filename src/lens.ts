import * as T from 'three'

// One filter combines the bright pass with depth-dependent defocus and radial
// shutter blur. Scene shaders supply display-referred colors with headroom.
const fragmentShader = `
  uniform sampler2D frame, depthMap;
  uniform vec2 texel;
  uniform float focus, velocity;
  varying vec2 uv0;
  void main(){
    vec4 center=texture2D(frame,uv0);
    float z=texture2D(depthMap,uv0).r;
    float blur=smoothstep(.023,.1,abs(.435-z))*focus*step(z,.95);
    vec2 flow=(uv0-.5)*velocity*.24;
    vec4 sum=vec4(0.);
    vec3 glow=vec3(0.);
    vec2 p=vec2(1.,0.);
    mat2 rot=mat2(-.737,.676,-.676,-.737);
    for(int i=0;i<10;i++){
      float k=(float(i)+.5)*.1;
      p=rot*p;
      vec2 off=p*sqrt(k)*texel;
      vec4 beam=texture2D(frame,uv0+off*14.);
      glow+=max(vec3(0.),beam.rgb-vec3(.69))*(1.-k*.65);
      sum+=texture2D(frame,uv0+off*blur*5.+flow*(k-.5));
    }
    vec4 base=mix(center,sum*.1,min(1.,blur+abs(velocity)*6.));
    vec3 c=base.rgb+glow*.059;
    vec3 d=max(vec3(0.),c-.86);
    c=min(c,vec3(.86))+.14*(1.-exp(-d/.14));
    gl_FragColor=vec4(c,base.a);
  }`
export class Lens {
  private scene = new T.Scene()
  private camera = new T.Camera()
  private target?: T.WebGLRenderTarget
  private uniforms = {
    frame: { value: null as T.Texture | null },
    depthMap: { value: null as T.DepthTexture | null },
    texel: { value: new T.Vector2() },
    focus: { value: 0 },
    velocity: { value: 0 },
  }
  private size = new T.Vector2()
  private supported: boolean
  constructor(private renderer: T.WebGLRenderer) {
    this.supported =
      renderer.extensions.has('EXT_color_buffer_float') &&
      renderer.extensions.has('OES_texture_float_linear')
    const quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        vertexShader: 'varying vec2 uv0; void main(){uv0=uv; gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader,
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
      }),
    )
    quad.frustumCulled = false
    this.scene.add(quad)
    renderer.info.autoReset = false
  }
  render(scene: T.Scene, camera: T.Camera, enabled: boolean, flight: number, velocity: number) {
    const { renderer: r, uniforms: u } = this
    r.info.reset()
    r.getDrawingBufferSize(this.size)
    const { x: w, y: h } = this.size
    if (!enabled || !this.supported || w * h > 4_500_000) {
      this.target?.dispose()
      this.target = undefined
      r.render(scene, camera)
      return
    }
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.target?.dispose()
      this.target = new T.WebGLRenderTarget(w, h, {
        type: T.HalfFloatType,
        depthTexture: new T.DepthTexture(w, h),
        samples: r.capabilities.maxSamples >= 4 ? 2 : 0,
      })
      u.frame.value = this.target.texture
      u.depthMap.value = this.target.depthTexture
      u.texel.value.set(1 / w, 1 / h)
    }
    u.focus.value = flight
    u.velocity.value = velocity
    r.setRenderTarget(this.target)
    r.render(scene, camera)
    r.setRenderTarget(null)
    r.render(this.scene, this.camera)
  }
}
