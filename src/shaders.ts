export const surfaceVertex = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPos;
  void main(){
    vUv=uv;
    vNormal=normalize(normalMatrix*normal);
    vPos=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`

export const surface = `
  uniform sampler2D atlas, colorMap, heightMap, weatherMap, belt;
  uniform vec3 low, high, tint, lightDir, ringAxis;
  uniform vec4 moonPosition[8];
  uniform int moonCount;
  uniform float kind, phase, lights, erosion, diversity, seconds, ready, radiusPx;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vPos;
  float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*.1031);
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float valueOfLight(vec3 c){return dot(c,vec3(.27,.58,.15));}
  void main(){
    vec3 n=normalize(vNormal);
    vec3 key=normalize(lightDir);
    vec2 uv=vec2(vUv.x+phase,vUv.y);
    // Brake at the poles. The distortion varies with measured language diversity.
    vec3 noise=texture2D(atlas,uv).rgb;
    uv+=(noise.rg-.5)*vec2(.024,.012)*(.35+diversity)*sin(vUv.y*3.141592);
    vec3 surfaceColor=texture2D(colorMap,uv).rgb;
    float height=texture2D(heightMap,uv).r;
    float specular=.035;
    float atmosphere=.8;
    float land=1.;
    vec3 emission=vec3(0.);
    vec3 albedo=surfaceColor;
    if(kind==0. || kind==6.){
      atmosphere=1.28;
      land=smoothstep(.115,.19,height+diversity*.046);
      if(kind==6.)albedo=mix(albedo,mix(low,high,height),land*.7);
      vec2 weatherUV=uv+vec2(seconds*.0016,0.);
      float cloud=texture2D(weatherMap,weatherUV).r;
      float shade=texture2D(weatherMap,weatherUV+key.xy*vec2(.002,-.004)).r;
      albedo*=1.-.44*shade;
      albedo=mix(albedo,vec3(.975,.983,1.),clamp(cloud*.87,0.,1.));
      height=height*.55+cloud*.16;
      float swell=texture2D(atlas,uv*vec2(17.,41.)+vec2(.027,-.015)*seconds).g;
      float wave=texture2D(atlas,uv*vec2(32.,64.)-vec2(.039,.032)*seconds).r;
      float water=(1.-land)*(1.-cloud);
      height+=(swell*wave-.25)*water*.026;
      specular+=(.26+1.25*wave*swell)*water;
      albedo+=vec3(.01,.085,.12)*water*(swell+wave)*.46;
      float cell=texture2D(atlas,weatherUV*vec2(6.,4.)).b;
      float bolt=smoothstep(.74,.97,cell)*cloud*pow(max(0.,sin(seconds*2.7+phase*37.)),65.);
      emission+=vec3(.52,.75,1.3)*bolt*(1.-smoothstep(-.4,.15,dot(n,key)));
    }else if(kind==1.){
      float lava=texture2D(weatherMap,uv).r;
      emission=vec3(2.15,.42,.025)*lava+pow(lava,3.)*vec3(.6,.52,.11);
      atmosphere=.52;
      land=1.-lava;
    }else if(kind==2. || kind==4.){
      height=0.;
      specular=.005;
      if(kind==4.){
        float l=valueOfLight(albedo);
        albedo=mix(mix(vec3(.34,.119,.053),vec3(.92,.56,.2),smoothstep(.05,.61,l)),vec3(1.,.94,.76),smoothstep(.61,.96,l));
      }
    }else if(kind==3. || kind==5.){
      specular=.22;
      atmosphere=.94;
      if(kind==5.)albedo=mix(low,high,valueOfLight(albedo))+.22*vec3(1.,.82,.53)*smoothstep(.53,.9,height);
    }else{
      atmosphere=.3;
      albedo=mix(low*.53,high,valueOfLight(albedo)*1.46);
    }
    albedo=mix(mix(low,high,smoothstep(.2,.8,noise.r)),albedo,ready);
    float rim=1.-max(n.z,0.);
    float sun=dot(n,key);
    // Screen-space slope of the spherical height field, reprojected onto the tangent plane.
    vec3 gradient=vec3(dFdx(height),dFdy(height),0.)*clamp(radiusPx*.011,.6,3.8);
    vec3 normal=normalize(n-(gradient-dot(gradient,n)*n)*ready);
    float relief=clamp(dot(normal,key)-sun,-.29,.29);
    float daylight=pow(max(0.,sun+.075),.62);
    float dusk=smoothstep(-.19,.28,sun);
    float shadow=1.;
    if(length(ringAxis)>.5){
      float along=-dot(n,ringAxis)/dot(key,ringAxis);
      float t=(length(n+along*key)-1.17)/.79;
      if(along>0. && t>=0. && t<=1.)shadow=1.-texture2D(belt,vec2(t,.5)).a*.65;
    }
    // Project the shadow cone from each release moon onto the sphere.
    for(int i=0;i<8;i++){
      if(i>=moonCount)break;
      vec3 delta=moonPosition[i].xyz-n;
      float along=dot(delta,key);
      float radius=moonPosition[i].w;
      float edge=.008+.021*max(0.,along);
      if(along>0.)shadow*=.19+.81*smoothstep(radius-edge,radius+edge,length(delta-along*key));
    }
    float spec=pow(max(0.,dot(normal,normalize(key+vec3(0.,0.,1.)))),62.);
    vec3 col=albedo*(.102+shadow*(daylight*1.05+relief*dusk)) + vec3(.009,.015,.045);
    col+=vec3(.95,.96,1.)*specular*spec*shadow+emission*ready;
    // Clusters concentrate along ridged areas and vanish on the day side.
    float lit=hash(floor(uv*vec2(940.,470.)));
    float cluster=smoothstep(.59,.83,noise.g+.17*noise.b);
    float city=smoothstep(.84,.99,lit)*cluster*land;
    col+=lights*(1.-dusk)*vec3(1.,.65,.23)*(city*2.7+.079*cluster);
    col+=tint*atmosphere*(pow(rim,2.)*(.055+dusk*.52)+dusk*.052);
    col+=vec3(.92,.96,1.)*pow(rim,4.9)*(.067+.77*dusk)*atmosphere;
    if((kind==0.||kind==3.||kind==5.||kind==6.) && radiusPx>62.){
      float curtains=texture2D(atlas,vec2(uv.x*9.+seconds*.024,uv.y*.7)).g;
      float band=abs(vPos.y)-.8-.037*sin(uv.x*31.+seconds*.29)-.044*(curtains-.5);
      float stream=exp(-abs(band)*33.)*smoothstep(.17,.8,curtains);
      col+=mix(vec3(.09,.84,.64),vec3(.55,.28,.96),smoothstep(.0,.055,band))*stream*(1.-dusk)*.87;
    }
    col=mix(col,vec3(valueOfLight(col))*vec3(.89,.88,.91),erosion*.76);
    gl_FragColor=vec4(col,1.);
  }`
export const planeVertex = `
  varying vec2 v;
  void main(){
    v=uv*2.-1.;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
export const aura = `
 varying vec2 v;
 uniform vec3 tint, lightDir;
 void main(){
   float d=length(v)*1.48;
   float a=exp(-abs(d-1.)*12.)*.27+exp(-abs(d-1.)*55.)*.38;
   float incidence=dot(normalize(v),normalize(lightDir).xy);
   float mu=clamp(incidence,-1.,1.);
   float rayleigh=.75*(1.+mu*mu);
   float g=.58;
   float mie=(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5);
   vec3 scatter=mix(tint,vec3(.36,.64,1.),.21)*rayleigh+vec3(1.,.87,.71)*mie*.075;
   gl_FragColor=vec4(scatter,a*smoothstep(.0,.32,1.48-d)*(.20+.87*smoothstep(-.27,.83,incidence)));
 }`
export const star = `
 varying vec2 v;
 uniform sampler2D atlas;
 uniform float time,visibility;
 void main(){
   float r=length(v)*6.5;
   vec2 polar=vec2(atan(v.y,v.x)/6.283185+.5,r*.09);
   float filaments=texture2D(atlas,polar+vec2(time*.004,.02)).b;
   float plasma=texture2D(atlas,v*1.85+vec2(time*.008,.34)).g;
   float rays=texture2D(atlas,polar*vec2(2.,1.7)+vec2(0.,time*.014)).g;
   float core=1.-smoothstep(.956,1.+.042*plasma,r);
   float corona=exp(-abs(r-.95)*(4.+filaments*4.))*(.4+filaments+plasma*.55);
   float flare=pow(max(0.,1.-r/6.5),3.75)*.79;
   flare+=pow(max(0.,1.-r/3.),3.)*rays;
   vec3 col=vec3(1.,.39,.09)*(corona+flare);
   col+=vec3(1.,.79,.52)*core*(1.23+plasma*.64-.57*r);
   col+=vec3(1.,.65,.24)*exp(-r*1.52)*.65;
   col+=vec3(1.,.62,.31)*.17*exp(-abs(v.y+v.x*.13)*260.)*max(0.,1.-r/6.);
   float arc=length(v*6.5-vec2(cos(.16*time),sin(.16*time))*.97);
   float loop=exp(-abs(arc-.16-.06*plasma)*59.)*smoothstep(.96,1.07,r);
   col+=vec3(1.2,.38,.09)*loop*(.54+.28*sin(time));
   col+=vec3(.22,.063,.021)*pow(max(0.,1.-abs(v.y+v.x*.13)),144.)*(1.-smoothstep(.3,1.,abs(v.x)));
   gl_FragColor=vec4(col,visibility*clamp(sqrt(col.r)*1.72,0.,1.));
 }`
export const rings = `
  varying vec2 v;
  uniform sampler2D belt;
  uniform vec3 tint,lightDir;
  uniform mat3 rotation;
  void main(){
    vec3 p=rotation*vec3(v*1.96,0.);
    float t=(length(p)-1.17)/.79;
    if(t<0.||t>1.) discard;
    vec4 dust=texture2D(belt,vec2(t,.5));
    vec3 key=normalize(lightDir);
    float penumbra=smoothstep(.92,1.04,length(cross(key,p)));
    float shadow=dot(key,p)<0.?mix(.13,1.,penumbra):1.;
    vec3 col=mix(dust.rgb,dust.rgb*tint,.48)*shadow;
    gl_FragColor=vec4(col,dust.a);
  }`
