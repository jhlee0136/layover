// WebGL2 렌더러: 미리보기, 필터 썸네일, 최종 저장이 모두 같은 셰이더를 쓴다.
import { LUT_SIZE, buildLut } from './film.js';

const VERT = `#version 300 es
in vec2 a;
out vec2 p;
void main() {
  p = vec2(a.x, 1.0 - a.y);
  gl_Position = vec4(a * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D uSrc;
uniform sampler3D uLut;
uniform vec4 uCrop;      // x, y, w, h (0..1)
uniform float uMirror, uStrength, uGrain, uVignette, uExposure, uSeed;
uniform float uDr, uColor, uSharp, uNoise, uClarity, uChrome, uSoft, uFine, uLod;
uniform vec3 uWb;
uniform vec2 uSize;
in vec2 p;
out vec4 color;

const vec3 Y = vec3(0.299, 0.587, 0.114);

float hash(vec2 q) {
  vec3 v = fract(vec3(q.xyx) * 0.1031);
  v += dot(v, v.yzx + 33.33);
  return fract((v.x + v.y) * v.z);
}
float noise(vec2 q) {
  vec2 i = floor(q), f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y) - 0.5;
}

void main() {
  vec2 q = vec2(mix(p.x, 1.0 - p.x, uMirror), p.y);
  vec2 uv = uCrop.xy + q * uCrop.zw;
  vec3 c = texture(uSrc, uv).rgb;
  // 사진 긴 변의 1/1800을 기준 길이로 삼아 미리보기와 저장본의 효과 크기를 맞춘다.
  vec2 unit = max(uSize.x, uSize.y) / 1800.0 / uSize * uCrop.zw;

  // 노이즈 감소: 비슷한 색끼리만 섞어 윤곽은 남긴다.
  if (uNoise > 0.0) {
    float s = 0.02 + 0.09 * uNoise, total = 1.0;
    vec3 sum = c;
    for (int i = 0; i < 14; i++) {
      float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 14.0) * (1.5 + 2.5 * uNoise);
      vec3 t = texture(uSrc, uv + vec2(cos(a), sin(a)) * r * unit).rgb, d = t - c;
      float w = exp(-dot(d, d) / (2.0 * s * s));
      sum += t * w; total += w;
    }
    c = mix(c, sum / total, min(1.0, uNoise * 2.0));
  }

  // 흐림: 가까운 색과 섞어 잔결을 뭉갠다.
  if (uSoft > 0.0) {
    vec3 m = c;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 2.39996;
      m += texture(uSrc, uv + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 12.0) * 4.6 * unit).rgb;
    }
    c = mix(c, m / 13.0, uSoft);
  }

  // 샤프니스: 가는 윤곽
  if (uSharp != 0.0) {
    vec3 m = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      m += texture(uSrc, uv + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 1.0 : 1.8) * unit).rgb;
    }
    float d = dot(c - m / 8.0, Y);
    c += uSharp > 0.0 ? clamp(d * uSharp * 1.5, -0.12, 0.12) : d * uSharp;
  }

  // 선명도: 넓은 영역의 대비
  if (uClarity != 0.0) {
    float m = 0.0, total = 0.0;
    for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
      float w = exp(-float(x * x + y * y) / 3.0);
      m += dot(textureLod(uSrc, uv + vec2(x, y) * 14.0 * unit, uLod).rgb, Y) * w; total += w;
    }
    float l = dot(c, Y), d = l - m / total;
    d /= 1.0 + 3.0 * abs(d);
    c += d * uClarity * 0.7 * (0.3 + 0.7 * 4.0 * l * (1.0 - l));
  }
  c = clamp(c, 0.0, 1.0);

  // 화이트 밸런스 이동과 밝기 (선형광에서 계산)
  if (uExposure != 0.0 || uWb != vec3(1.0)) {
    float k = exp2(uExposure);
    vec3 lin = pow(c, vec3(2.2)) * uWb;
    // 밝게: 어두운 곳은 k배, 흰색은 그대로 / 어둡게: 단순 감광
    lin = k > 1.0 ? lin * k / (1.0 + (k - 1.0) * lin) : lin * k;
    c = pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2));
  }

  // 다이나믹 레인지: 흰색은 두고 그 아래 밝은 톤을 눌러 계조를 벌린다.
  if (uDr > 0.0) {
    float l = dot(c, Y), t = clamp((l - 0.35) / 0.65, 0.0, 1.0);
    c *= 1.0 - uDr * 6.75 * t * t * (1.0 - t) / max(l, 0.35);
  }

  float n = float(${LUT_SIZE});
  vec3 graded = texture(uLut, (c * (n - 1.0) + 0.5) / n).rgb;
  c = mix(c, graded, uStrength);

  float hi = max(c.r, max(c.g, c.b)), sat = hi > 0.0 ? (hi - min(c.r, min(c.g, c.b))) / hi : 0.0;
  // 색농도: 이미 진한 색은 덜 올린다.
  if (uColor != 0.0) c = clamp(mix(vec3(dot(c, Y)), c, 1.0 + uColor * 0.5 * (uColor > 0.0 ? 1.0 - 0.5 * sat : 1.0)), 0.0, 1.0);
  // 컬러 크롬: 채도가 높은 색만 어둡게 가라앉혀 깊이를 준다.
  c *= 1.0 - uChrome * 0.2 * smoothstep(0.3, 0.85, sat);

  if (uVignette > 0.0) {
    vec2 d = (p - 0.5) * uSize / length(uSize) * 2.0;
    c *= 1.0 - uVignette * 0.62 * smoothstep(0.35, 1.08, length(d));
  }

  if (uGrain > 0.0) {
    vec2 g = p * uSize * min(1100.0 / max(uSize.x, uSize.y), 1.0) + uSeed * vec2(37.0, 17.0);
    float l = dot(c, Y);
    float amt = uGrain * 0.3 * (0.35 + 0.65 * sqrt(clamp(4.0 * l * (1.0 - l), 0.0, 1.0)));
    amt *= 1.0 - uFine * smoothstep(0.3, 0.75, l); // 밝은 곳은 입자를 곱게
    c += (noise(g) * 0.7 + noise(g * 2.03 + 11.0) * 0.5) * amt;
  }
  color = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const FLOATS = ['strength', 'grain', 'vignette', 'exposure', 'dr', 'color', 'sharp', 'noise', 'clarity', 'chrome', 'soft', 'fine', 'seed'];
const uniformName = (k) => `u${k[0].toUpperCase()}${k.slice(1)}`;

export class Renderer {
  constructor(canvas = document.createElement('canvas')) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!this.gl) throw new Error('webgl2');
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.init(); this.lost = false; this.onrestore?.(); });
    this.init();
  }

  init() {
    const gl = this.gl;
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    gl.useProgram(prog);
    this.u = {};
    for (const k of ['uSrc', 'uLut', 'uCrop', 'uMirror', 'uSize', 'uWb', 'uLod', ...FLOATS.map(uniformName)]) {
      this.u[k] = gl.getUniformLocation(prog, k);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(this.u.uSrc, 0);
    gl.uniform1i(this.u.uLut, 1);
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.src = gl.createTexture();
    this.luts = new Map();
  }

  // 밉맵은 큰 사진을 작게 볼 때와 선명도 계산(넓은 흐림)에 필요하다.
  upload(source, w, h, mip = false) {
    if (this.lost) return;
    const gl = this.gl;
    this.srcSize = [w, h];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.src);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
  }

  bindLut(film) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    let t = this.luts.get(film.id);
    if (t) { gl.bindTexture(gl.TEXTURE_3D, t); return; }
    t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, LUT_SIZE, LUT_SIZE, LUT_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildLut(film));
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.luts.set(film.id, t);
  }

  draw({ film, width, height, crop = [0, 0, 1, 1], mirror = false, wb = [1, 1, 1], strength = 1, span, ...rest }) {
    if (this.lost) return;
    const { gl, u, canvas } = this;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    gl.viewport(0, 0, width, height);
    this.bindLut(film);
    gl.uniform4f(u.uCrop, ...crop);
    gl.uniform1f(u.uMirror, mirror ? 1 : 0);
    gl.uniform2f(u.uSize, width, height);
    gl.uniform3f(u.uWb, ...wb);
    // 선명도 표본 간격(1/1800 x 14)과 비슷한 크기의 밉맵 단계
    gl.uniform1f(u.uLod, Math.max(0, Math.log2((Math.max(this.srcSize[0] * crop[2], this.srcSize[1] * crop[3]) / 1800) * 14)));
    const values = { strength, ...rest, soft: (film.soft ?? 0) * strength, fine: film.fine ?? 0 };
    for (const k of FLOATS) gl.uniform1f(u[uniformName(k)], values[k] ?? 0);
    // span: 가로로 이 구간(0..1)에만 그린다. 필터를 넘길 때 두 필터를 나란히 보여 준다.
    if (span) {
      const from = Math.round(span[0] * width);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(from, 0, Math.round(span[1] * width) - from, height);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (span) gl.disable(gl.SCISSOR_TEST);
  }
}
