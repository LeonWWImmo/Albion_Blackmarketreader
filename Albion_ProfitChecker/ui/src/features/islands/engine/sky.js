// The sky around an island, painted on the graphics card: colours of the hour, sun or moon, clouds and far
// mountains. The sea ends in haze some way out, so the horizon lies low enough to be seen from above.
import * as T from "three";
import { U } from "./base.js";

/** Shared by the sky and every sea; light.js sets them for the hour. */
export const SKY = {
  uTop: { value: new T.Color() },
  uMid: { value: new T.Color() },
  uHaze: { value: new T.Color() },
  uGlow: { value: new T.Color() },
  uHills: { value: new T.Color() },
  uCloud: { value: new T.Color() },
  /** Where the sun (at night the moon) is seen, and how much of the sky the clouds take. */
  uSun: { value: new T.Vector3(0, 1, 0) },
  uCover: { value: 0.5 },
  uNight: { value: 0 }
};

/** uFar: the middle of the sea (x, z), where it starts to fade and where it ends. */
export const SKY_GLSL = `uniform vec3 uTop,uMid,uHaze,uGlow,uSun; uniform vec4 uFar; uniform float uNight;
  /* how high the end of the sea lies in this direction */
  float horizon(vec3 d){ vec2 u=normalize(d.xz), o=cameraPosition.xz-uFar.xy; float b=dot(o,u);
    float t=-b+sqrt(max(b*b-dot(o,o)+uFar.w*uFar.w,1.)); return -cameraPosition.y/length(vec2(t,cameraPosition.y)); }
  vec3 skyAt(vec3 d,float e){
    vec3 c=mix(uHaze,uMid,smoothstep(0.,.07,e)); c=mix(c,uTop,smoothstep(.03,.24,e));
    float s=max(dot(normalize(vec3(d.x,e,d.z)),uSun),0.);
    return c+uGlow*(pow(s,6.)*.22+pow(s,40.)*.4); }`;

const VERT = `varying vec3 vD; void main(){ vD=position; gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww; }`;

const FRAG = `${SKY_GLSL}
  uniform vec3 uHills,uCloud; uniform float uT,uCover; varying vec3 vD;
  float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  /* noise that repeats after w steps, so the sky closes behind the camera */
  float ns(vec2 p,float w){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=mod(i.x,w),b=mod(i.x+1.,w);
    return mix(mix(h1(vec2(a,i.y)),h1(vec2(b,i.y)),f.x),mix(h1(vec2(a,i.y+1.)),h1(vec2(b,i.y+1.)),f.x),f.y); }
  float fbm(vec2 p,float w){ return ns(p,w)*.5+ns(p*2.,w*2.)*.27+ns(p*4.,w*4.)*.15+ns(p*8.,w*8.)*.08; }
  float hills(float a,float w,float seed){ return ns(vec2(a*w,seed),w)*.62+ns(vec2(a*w*3.,seed+7.),w*3.)*.26+ns(vec2(a*w*9.,seed+3.),w*9.)*.12; }
  void main(){ vec3 d=normalize(vD); float e=d.y-horizon(d); vec3 c=skyAt(d,e);
    float a=atan(d.x-d.z,-d.x-d.z)/6.28318+.5, aa=fwidth(e)*1.2;
    float s=max(dot(normalize(vec3(d.x,e,d.z)),uSun),0.);
    float disc=smoothstep(.99978,.99986,s), k=0.;
    if(e>.0){
      float n=fbm(vec2(a*22.+uT*.0016,e*52.),22.), n2=fbm(vec2(a*22.+uT*.0016+.03,e*52.+.6),22.);
      k=smoothstep(1.06-uCover,1.3-uCover,n+smoothstep(.0,.07,e)*.18+.12)*smoothstep(.004,.05,e)*(1.-smoothstep(.1,.3,e)*(1.-uCover*.5));
      c=mix(c,uCloud*(.92+clamp((n-n2)*1.6,-.14,.2))+uGlow*pow(s,5.)*.35,k*.85);
      c=mix(c,mix(vec3(1.,.78,.6),vec3(.84,.89,1.),uNight),disc*(1.-k*(.2+uCover*.7)));
      float h=.01+.046*pow(hills(a,17.,1.),1.5), g=.003+.028*pow(hills(a,29.,5.),1.4);
      c=mix(c,mix(uHaze,uHills,.38+.25*e/h),smoothstep(h+aa,h-aa,e)*.9*smoothstep(0.,.016,e));
      c=mix(c,mix(uHaze,uHills,.62*smoothstep(-.012,.03,e)+.2),smoothstep(g+aa,g-aa,e)*smoothstep(0.,.01,e));
    }
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`;

/** The sky for a scene whose sea ends as `far` says. It is drawn last, only where nothing else is. */
export function skyDome(far) {
  const dome = new T.Mesh(
    new T.BoxGeometry(2, 2, 2),
    new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: T.BackSide, depthWrite: false, uniforms: { ...SKY, uFar: { value: far }, uT: U.t } })
  );
  dome.frustumCulled = false;
  dome.renderOrder = 1;
  return dome;
}
