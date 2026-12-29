// WebGL2 compositor: clipper keyframe blending, tracked hair layer and hair recolouring.
import { MAP, session } from "./session";

const VS = `#version 300 es
in vec2 q; out vec2 uv;
void main(){ uv = vec2(q.x*.5+.5, .5-q.y*.5); gl_Position = vec4(q,0,1); }`;

const FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D uBase,uPhotoHair,uShort,uBuzz,uBald,uStageHair,uEdit,uLiveHair,uOver;
uniform mat3 uT;
uniform bool uLive,uStages,uHasOver,uHasPhoto,uCompare,uShowMask;
uniform float uSplit,uAmount,uHl,uHairLum,uTop,uBottom,uSat,uWarm;
uniform vec3 uColor,uHlColor,uSecond;
uniform int uMode;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float lum(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
vec3 tone(vec3 target, float l){
  vec3 c = target*(l/max(uHairLum,.08));
  c = mix(vec3(lum(c)), c, uSat) + vec3(.08,0.,-.08)*uWarm*l;
  return clamp(mix(c, vec3(l), smoothstep(uHairLum*1.7, 1., l)*.6), 0., 1.);
}
void main(){
  vec3 base = texture(uBase,uv).rgb, col = base;
  vec2 p = (uT*vec3(uv,1.)).xy;
  bool inside = all(greaterThanEqual(p,vec2(0))) && all(lessThanEqual(p,vec2(1)));
  float live = uLive ? texture(uLiveHair,uv).r : 0.;
  float orig = uHasPhoto && inside ? texture(uPhotoHair,p).r : 0.;
  float hair = uLive ? live : orig;
  if(uHasOver && inside){
    vec4 v = texture(uOver,p);
    if(uLive){ col = mix(col,v.rgb,v.a); hair = max(hair,v.a); } else { col = v.rgb; hair = v.a; }
  }
  float L = uStages && inside ? texture(uEdit,p).r*255. : 255.;
  if(L < 254.){
    vec3 s = texture(uShort,p).rgb, z = texture(uBuzz,p).rgb, b = texture(uBald,p).rgb;
    vec3 sh = texture(uStageHair,p).rgb;
    vec3 sc; float sa;
    if(L >= 25.){ float t = smoothstep(25.,150.,L); sc = mix(s,col,t); sa = mix(sh.r,hair,t); }
    else if(L >= 6.){ float t = (L-6.)/19.; sc = mix(z,s,t); sa = mix(sh.g,sh.r,t); }
    else { float t = L/6.; sc = mix(b,z,t); sa = mix(sh.b,sh.g,t); }
    // Live video: only touch pixels that are hair now or were hair in the captured photo.
    float gate = uLive ? smoothstep(.05,.5,max(live,orig)) : 1.;
    col = mix(col,sc,gate); hair = mix(hair,sa,gate);
  }
  if(uShowMask){ o = vec4(mix(col, vec3(0.,1.,.7), hair*.65), 1); return; }
  if(uAmount > 0. || uHl > 0.){
    float l = lum(col), g = smoothstep(uTop, uBottom, p.y), w = 1.;
    vec3 target = uColor;
    if(uMode==1) w = smoothstep(.35,.75,g);
    else if(uMode==2) w = smoothstep(.2,.8,g)*smoothstep(.3,.7,noise(vec2(p.x*90.,p.y*7.)));
    else if(uMode==3) w = 1.-smoothstep(.1,.3,g);
    else if(uMode==4) target = mix(uColor,uSecond,g);
    else if(uMode==5) w = texture(uEdit,p).g;
    vec3 c = mix(col, tone(target,l), uAmount*w);
    float streak = smoothstep(.62,.82,noise(vec2(p.x*170.+noise(p*14.)*5., p.y*9.)));
    c = mix(c, tone(uHlColor, min(1.,l*1.25)), streak*uHl);
    col = mix(col, c, smoothstep(.1,.85,hair));
  }
  if(uCompare && uv.x < uSplit) col = base;
  if(uCompare && abs(uv.x-uSplit) < .002) col = vec3(1);
  o = vec4(col,1);
}`;

const NAMES = ["uBase", "uPhotoHair", "uShort", "uBuzz", "uBald", "uStageHair", "uEdit", "uLiveHair", "uOver"] as const;
export type Slot = (typeof NAMES)[number];
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export class Compositor {
  gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private tex = {} as Record<Slot, WebGLTexture>;
  flags = { live: false, stages: false, over: false, photo: false, compare: false, mask: false };
  split = 0.5;
  hairLum = 0.25;
  extent = [0.05, 0.6];
  transform = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  private uploaded = -1;

  constructor(public canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
    if (!gl) throw new Error("WebGL2 is not available in this browser");
    this.gl = gl;
    const p = (this.program = gl.createProgram()!);
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    NAMES.forEach((n, i) => {
      const t = (this.tex[n] = gl.createTexture()!);
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      gl.uniform1i(gl.getUniformLocation(p, n), i);
    });
  }

  private bind(slot: Slot) { this.gl.activeTexture(this.gl.TEXTURE0 + NAMES.indexOf(slot)); this.gl.bindTexture(this.gl.TEXTURE_2D, this.tex[slot]); }
  image(slot: Slot, src: TexImageSource) { this.bind(slot); this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, src); }
  mask(data: Float32Array, w: number, h: number) {
    const bytes = new Uint8Array(w * h);
    for (let i = 0; i < bytes.length; i++) bytes[i] = data[i] * 255;
    this.bind("uLiveHair");
    this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.R8, w, h, 0, this.gl.RED, this.gl.UNSIGNED_BYTE, bytes);
  }

  draw(dirty = false) {
    const gl = this.gl, u = (n: string) => gl.getUniformLocation(this.program, n), c = session.color;
    if (dirty || this.uploaded !== session.version) {
      this.bind("uEdit");
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MAP, MAP, 0, gl.RGBA, gl.UNSIGNED_BYTE, session.edit);
      this.uploaded = session.version;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const f = this.flags;
    for (const [n, v] of Object.entries({ uLive: f.live, uStages: f.stages, uHasOver: f.over, uHasPhoto: f.photo, uCompare: f.compare, uShowMask: f.mask })) gl.uniform1i(u(n), v ? 1 : 0);
    gl.uniformMatrix3fv(u("uT"), false, this.transform);
    for (const [n, v] of Object.entries({ uSplit: this.split, uAmount: c.amount, uHl: c.highlightAmount, uHairLum: this.hairLum, uTop: this.extent[0], uBottom: this.extent[1], uSat: c.saturation, uWarm: c.warmth })) gl.uniform1f(u(n), v);
    gl.uniform3fv(u("uColor"), hex(c.color)); gl.uniform3fv(u("uHlColor"), hex(c.highlight)); gl.uniform3fv(u("uSecond"), hex(c.second));
    gl.uniform1i(u("uMode"), ["full", "ombre", "balayage", "roots", "gradient", "region"].indexOf(c.mode));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export const loadImage = (url: string) => new Promise<HTMLImageElement>((ok, fail) => {
  const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error(`could not load ${url}`)); i.src = url;
});
