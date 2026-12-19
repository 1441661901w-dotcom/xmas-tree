import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// ============================================================
//  基础场景（自动识别手机端做性能与竖屏自适应）
// ============================================================
const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || Math.min(innerWidth, innerHeight) < 600;
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !IS_MOBILE });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_MOBILE ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x040b18, 0.011);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 450);
const LOOK_AT = new THREE.Vector3(0, 5.7, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.52, 0.45, 0.36);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ============================================================
//  粒子分组：树身(树干+12层立体松枝+霜雪梢) / 装饰(110颗宝石彩球+双股鎏金彩带+绯红丝带+微光灯串) / 璀璨立体五角星
// ============================================================
const H = 12.6;        // 宏伟树高
const R = 5.4;         // 饱满底部半径
const N_TREE = IS_MOBILE ? 22000 : 70000;
const N_BALLS = IS_MOBILE ? 2400 : 6600;
const N_GARLAND = IS_MOBILE ? 2000 : 5400;
const N_RIBBON = IS_MOBILE ? 1200 : 3200;
const N_LIGHTS = IS_MOBILE ? 1400 : 3800;
const N_STAR = IS_MOBILE ? 1200 : 3000;
const N = N_TREE + N_BALLS + N_GARLAND + N_RIBBON + N_LIGHTS + N_STAR;
const MOB_GAIN = IS_MOBILE ? 1.55 : 1.0;
const MOB_SIZE = IS_MOBILE ? 1.22 : 1.0;
const G_TREE = 1, G_DECO = 2, G_STAR = 3;   // 组号 == 第几次抓握点亮

const pos = new Float32Array(N * 3);     // 当前位置
const vel = new Float32Array(N * 3);     // 速度
const home = new Float32Array(N * 3);    // 漂浮时的家
const shape = new Float32Array(N * 3);   // 成型目标
const colCur = new Float32Array(N * 3);
const colCloud = new Float32Array(N * 3);
const colShape = new Float32Array(N * 3);
const sizeCur = new Float32Array(N);
const sizeCloud = new Float32Array(N);
const sizeShape = new Float32Array(N);
const phase = new Float32Array(N);
const twinkle = new Float32Array(N);     // 0=不闪，1=强闪
const twinkleShape = new Float32Array(N);
const group = new Uint8Array(N);
const delay = new Float32Array(N);       // 汇聚延迟（营造由下往上生长）
const actTime = new Float32Array(N).fill(Infinity);

const rand = (a, b) => a + Math.random() * (b - a);
const treeRadius = (y) => {
  const t = THREE.MathUtils.clamp(y / H, 0, 1);
  const tiers = 9;
  const f = (t * tiers) % 1;                       // 9 层精致锯齿塔形轮廓
  return R * Math.pow(1 - t, 0.92) * (0.64 + 0.36 * (1 - f)) + 0.06;
};

const cloudPalette = [
  [0.55, 0.7, 1.0], [0.8, 0.88, 1.0], [1.0, 0.85, 0.55], [0.6, 0.55, 1.0], [0.9, 0.95, 1.0],
];
function setCloud(i) {
  // 漂浮在一个大球壳里
  const u = Math.random(), v = Math.random();
  const th = u * Math.PI * 2, ph = Math.acos(2 * v - 1);
  const r = 6 + Math.cbrt(Math.random()) * 12;
  home[i * 3] = r * Math.sin(ph) * Math.cos(th);
  home[i * 3 + 1] = 5 + r * Math.cos(ph) * 0.7;
  home[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  const c = cloudPalette[(Math.random() * cloudPalette.length) | 0];
  const b = rand(0.25, 0.6);
  colCloud.set([c[0] * b, c[1] * b, c[2] * b], i * 3);
  sizeCloud[i] = rand(0.06, 0.16);
  for (let k = 0; k < 3; k++) {
    pos[i * 3 + k] = home[i * 3 + k];
    colCur[i * 3 + k] = colCloud[i * 3 + k];
  }
  sizeCur[i] = sizeCloud[i];
  phase[i] = Math.random() * Math.PI * 2;
  twinkle[i] = 0.35;
}

let idx = 0;
// ---- 树身：7 万颗柔光星尘粒子（饱满内体 + 12 层立体辐射松枝 + 枝梢霜雪 + 树底星尘雪环） ----
const N_TRUNK = Math.round(N_TREE * 0.032);
const N_BASE_RING = Math.round(N_TREE * 0.026);
const N_BOUGHS = Math.round(N_TREE * 0.54);
const WHORLS = 12;
for (let n = 0; n < N_TREE; n++, idx++) {
  const i = idx;
  setCloud(i);
  group[i] = G_TREE;
  let x, y, z, c, sz;
  if (n < N_TRUNK) {               // 粗壮暖棕树干（底部微扩根部）
    const hf = Math.random();
    const a = Math.random() * Math.PI * 2;
    const rr = (0.66 - hf * 0.22) * Math.sqrt(rand(0.35, 1.0));
    x = Math.cos(a) * rr; z = Math.sin(a) * rr; y = -1.25 + hf * 2.15;
    const b = rand(0.75, 1.15);
    c = [0.23 * b, 0.105 * b, 0.028 * b];
    sz = rand(0.075, 0.115);
  } else if (n < N_TRUNK + N_BASE_RING) { // 树底雪地上的柔和星尘雪环
    const a = Math.random() * Math.PI * 2;
    const rr = R * rand(0.65, 1.25);
    x = Math.cos(a) * rr; z = Math.sin(a) * rr; y = -1.22 + rand(-0.06, 0.14);
    const sw = rand(0.16, 0.36) * (1.0 - (rr - R * 0.65) / (R * 0.7));
    c = [sw * 0.9, sw * 0.85, sw * 0.65];
    sz = rand(0.055, 0.095);
  } else if (n < N_TRUNK + N_BASE_RING + N_BOUGHS) {
    // 12 层辐射立体松枝与侧枝松针（赋予极精细的枝条轮廓与层次感）
    const uTier = 1 - Math.pow(Math.random(), 0.64);
    const whorl = Math.min(WHORLS - 1, Math.floor(uTier * WHORLS));
    const wf = whorl / (WHORLS - 1);
    const baseY = 0.55 + wf * (H - 0.95);
    const branches = Math.max(6, Math.round(16 - wf * 9));
    const bIdx = Math.floor(Math.random() * branches);
    const bAngle = (bIdx / branches) * Math.PI * 2 + whorl * 0.62 + rand(-0.07, 0.07);
    const bLen = R * Math.pow(1 - wf * 0.90, 0.92) * rand(0.88, 1.08);
    const s = Math.pow(Math.random(), 0.70);
    const dist = s * bLen;
    const droop = -s * s * (0.78 * (1 - wf * 0.55)) + Math.sin(s * Math.PI) * 0.24;
    const twigSide = (Math.random() < 0.5 ? -1 : 1) * rand(0.03, 0.62) * (0.25 + 0.75 * s) * (1 - wf * 0.55);
    const spreadY = rand(-0.22, 0.22) * (0.4 + 0.6 * (1 - s));
    const ca = Math.cos(bAngle), sa = Math.sin(bAngle);
    const rx = dist + Math.abs(twigSide) * 0.32;
    x = ca * rx - sa * twigSide + rand(-0.06, 0.06);
    z = sa * rx + ca * twigSide + rand(-0.06, 0.06);
    y = baseY + droop + spreadY;

    const isFrost = s > 0.80 && spreadY > 0.03 && Math.random() < 0.20;
    if (isFrost) {
      const sw = rand(0.26, 0.44);
      c = [sw * 0.80, sw * 0.92, sw];
      sz = rand(0.055, 0.09);
    } else {
      const g = rand(0.075, 0.19) * (0.55 + 0.55 * s) * (1.0 - wf * 0.14);
      c = [0.008 * g, g * 0.96, 0.10 * g];
      sz = rand(0.06, 0.105);
    }
  } else {
    // 饱满塔形松针内体，让整棵树厚实丰盈无空洞
    const t = 1 - Math.sqrt(Math.random());
    y = 0.35 + t * (H - 0.35);
    const rMax = treeRadius(y);
    const rr = rMax * Math.sqrt(rand(0.22, 0.95));
    const a = Math.random() * Math.PI * 2;
    x = Math.cos(a) * rr; z = Math.sin(a) * rr;
    y -= (rr / R) * 0.40;
    const g = rand(0.065, 0.16) * (1.0 - t * 0.18);
    c = [0.006 * g, g * 0.94, 0.085 * g];
    sz = rand(0.06, 0.10);
  }
  shape.set([x, y, z], i * 3);
  colShape.set([c[0] * MOB_GAIN, c[1] * MOB_GAIN, c[2] * MOB_GAIN], i * 3);
  sizeShape[i] = sz * MOB_SIZE;
  twinkleShape[i] = 0.10;
  delay[i] = (y + 1.25) / (H + 1.25) * 1.05 + Math.random() * 0.35;
}

// ---- 彩球（110 颗高饱和宝石色精致小彩球，带柔和珠光高光） ----
const ballColors = [
  [1.0, 0.05, 0.07], [1.0, 0.68, 0.06], [0.08, 0.42, 1.0],
  [1.0, 0.10, 0.50], [0.12, 0.86, 0.96], [1.0, 0.88, 0.65],
];
const balls = [];
while (balls.length < 110) {
  const y = rand(0.75, H - 1.4);
  const a = Math.random() * Math.PI * 2;
  const r = treeRadius(y) * 1.00;
  const p = new THREE.Vector3(Math.cos(a) * r, y - 0.22, Math.sin(a) * r);
  if (balls.every((b) => b.p.distanceTo(p) > 0.78)) {
    balls.push({ p, rad: rand(0.15, 0.24), c: ballColors[balls.length % ballColors.length] });
  }
}
for (let n = 0; n < N_BALLS; n++, idx++) {
  const i = idx;
  setCloud(i);
  group[i] = G_DECO;
  const b = balls[n % balls.length];
  const d = new THREE.Vector3().randomDirection();
  const rr = b.rad * Math.cbrt(rand(0.55, 1));
  shape.set([b.p.x + d.x * rr, b.p.y + d.y * rr, b.p.z + d.z * rr], i * 3);
  const hl = Math.max(0, d.y * 0.6 + d.x * 0.4);
  const k = rand(0.28, 0.50) + hl * 0.22;
  colShape.set([b.c[0] * k, b.c[1] * k, b.c[2] * k], i * 3);
  sizeShape[i] = rand(0.048, 0.082);
  twinkleShape[i] = hl > 0.65 ? 0.55 : 0.18;
  delay[i] = Math.random() * 0.95;
}

// ---- 双股纤细鎏金垂坠彩带 ----
for (let n = 0; n < N_GARLAND; n++, idx++) {
  const i = idx;
  setCloud(i);
  group[i] = G_DECO;
  const strand = n % 2;
  const s = Math.floor(n / 2) / (N_GARLAND / 2);
  const yBase = 0.55 + s * (H - 1.35);
  const a = s * Math.PI * 2 * 7.5 + strand * Math.PI;
  const sag = -Math.abs(Math.sin(a * 3.0)) * 0.20 * (1 - s * 0.5);
  const r = treeRadius(yBase) * 1.04 + rand(-0.02, 0.02);
  shape.set([Math.cos(a) * r, yBase + sag + rand(-0.02, 0.02), Math.sin(a) * r], i * 3);
  const g = rand(0.28, 0.52);
  colShape.set([1.0 * g, 0.70 * g, 0.08 * g], i * 3);
  sizeShape[i] = rand(0.045, 0.074);
  twinkleShape[i] = 0.38;
  delay[i] = s * 1.15;
}

// ---- 绯红丝绒缎带（在双股金丝间反向缠绕，增添浓郁圣诞华丽感） ----
for (let n = 0; n < N_RIBBON; n++, idx++) {
  const i = idx;
  setCloud(i);
  group[i] = G_DECO;
  const s = n / N_RIBBON;
  const yBase = 0.7 + s * (H - 1.6);
  const a = -s * Math.PI * 2 * 5.5 + 0.8;
  const sag = -Math.abs(Math.sin(a * 2.5)) * 0.16 * (1 - s * 0.5);
  const r = treeRadius(yBase) * 1.02 + rand(-0.025, 0.025);
  shape.set([Math.cos(a) * r, yBase + sag + rand(-0.03, 0.03), Math.sin(a) * r], i * 3);
  const g = rand(0.32, 0.56);
  colShape.set([0.96 * g, 0.08 * g, 0.12 * g], i * 3);
  sizeShape[i] = rand(0.045, 0.072);
  twinkleShape[i] = 0.22;
  delay[i] = s * 1.2;
}

// ---- 精致微光灯串 ----
const lightColors = [[1.0, 0.84, 0.42], [1.0, 0.96, 0.82], [1.0, 0.30, 0.24], [0.42, 0.76, 1.0], [1.0, 0.62, 0.18]];
for (let n = 0; n < N_LIGHTS; n++, idx++) {
  const i = idx;
  setCloud(i);
  group[i] = G_DECO;
  const s = n / N_LIGHTS;
  const y = 0.45 + s * (H - 1.25);
  const a = s * Math.PI * 2 * 10.0 + 0.5;
  const r = treeRadius(y) * 1.06 + rand(-0.03, 0.03);
  shape.set([Math.cos(a) * r, y - 0.18 + rand(-0.03, 0.03), Math.sin(a) * r], i * 3);
  const isBulb = n % 11 === 0;
  const c = lightColors[Math.floor(n / 11) % lightColors.length];
  const k = isBulb ? 0.82 : 0.26;
  colShape.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
  sizeShape[i] = isBulb ? 0.17 : 0.045;
  twinkleShape[i] = isBulb ? 0.95 : 0.3;
  delay[i] = s * 1.2;
}

// ---- 宏伟立体切面五角星 + 8 向放射璀璨星芒 ----
const STAR_Y = H + 0.92;
const starPoly = [];
for (let k = 0; k < 10; k++) {
  const a = Math.PI / 2 + (k * Math.PI) / 5;
  const r = k % 2 === 0 ? 1.32 : 0.52;
  starPoly.push([Math.cos(a) * r, Math.sin(a) * r]);
}
function inPoly(x, y) {
  let inside = false;
  for (let i = 0, j = starPoly.length - 1; i < starPoly.length; j = i++) {
    const [xi, yi] = starPoly[i], [xj, yj] = starPoly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const starLocal = new Float32Array(N_STAR * 3);
const STAR_START = idx;
for (let n = 0; n < N_STAR; n++, idx++) {
  const i = idx;
  setCloud(i);
  group[i] = G_STAR;
  let x, y, z, c;
  if (n < N_STAR * 0.20) {
    // 锐利描边五角星轮廓
    const seg = n % 10;
    const p0 = starPoly[seg], p1 = starPoly[(seg + 1) % 10];
    const t = Math.random();
    x = p0[0] + (p1[0] - p0[0]) * t;
    y = p0[1] + (p1[1] - p0[1]) * t;
    z = rand(-0.04, 0.04);
    c = [0.95, 0.78, 0.25];
    sizeShape[i] = rand(0.075, 0.115) * MOB_SIZE;
    twinkleShape[i] = 0.35;
  } else if (n < N_STAR * 0.75) {
    // 立体双面棱锥星体
    do { x = rand(-1.32, 1.32); y = rand(-1.32, 1.32); } while (!inPoly(x, y));
    const d = Math.hypot(x, y) / 1.32;
    const thick = Math.max(0.02, 0.32 * (1 - d * 0.85));
    z = (Math.random() < 0.5 ? 1 : -1) * thick * rand(0.65, 1.0);
    const w = 0.40 + 0.45 * (1 - d);
    c = [1.0 * w, 0.76 * w, 0.20 * w];
    sizeShape[i] = rand(0.065, 0.10) * MOB_SIZE;
    twinkleShape[i] = 0.22;
  } else if (n < N_STAR * 0.88) {
    // 8 向细长星芒射线
    const ray = n % 8;
    const a = (ray / 8) * Math.PI * 2;
    const r = rand(0.9, ray % 2 === 0 ? 2.4 : 1.85);
    x = Math.cos(a) * r; y = Math.sin(a) * r; z = rand(-0.08, 0.08);
    const fade = 1.0 - (r - 0.9) / 1.6;
    c = [0.65 * fade, 0.50 * fade, 0.18 * fade];
    sizeShape[i] = rand(0.045, 0.08);
    twinkleShape[i] = 0.85;
  } else {
    // 外围环绕星尘光晕
    const v = new THREE.Vector3().randomDirection().multiplyScalar(rand(1.3, 2.5));
    x = v.x; y = v.y; z = v.z * 0.5;
    c = [0.38, 0.28, 0.09];
    sizeShape[i] = rand(0.045, 0.085);
    twinkleShape[i] = 0.95;
  }
  starLocal.set([x, y, z], n * 3);
  shape.set([x, y + STAR_Y, z], i * 3);
  colShape.set(c, i * 3);
  delay[i] = Math.random() * 0.6;
}

// ============================================================
//  粒子材质（100% 回归第一版梦幻柔光星尘粒子质感）
// ============================================================
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('color', new THREE.BufferAttribute(colCur, 3).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('size', new THREE.BufferAttribute(sizeCur, 1).setUsage(THREE.DynamicDrawUsage));
geo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
geo.setAttribute('twinkle', new THREE.BufferAttribute(twinkle, 1).setUsage(THREE.DynamicDrawUsage));

const pointMat = new THREE.ShaderMaterial({
  uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
  vertexShader: /* glsl */ `
    attribute vec3 color;
    attribute float size;
    attribute float phase;
    attribute float twinkle;
    uniform float uTime;
    uniform float uScale;
    varying vec3 vColor;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float tw = 1.0 + twinkle * 0.7 * sin(uTime * (2.0 + fract(phase * 3.7) * 3.0) + phase);
      gl_PointSize = size * uScale * max(tw, 0.2) / -mv.z;
      vColor = color * (0.65 + 0.35 * tw);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vColor;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float a = pow(smoothstep(0.5, 0.0, d), 1.6);
      gl_FragColor = vec4(vColor * a, a);
    }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const points = new THREE.Points(geo, pointMat);
points.frustumCulled = false;
scene.add(points);

// ============================================================
//  纯净暗夜南极背景：深邃极夜星空 + 优雅丝绸极光 + 微光冰原雪地
// ============================================================
const skyUniforms = { uTime: { value: 0 } };
const skyGeo = new THREE.SphereGeometry(220, 48, 32);
const skyMat = new THREE.ShaderMaterial({
  uniforms: skyUniforms,
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    varying vec3 vDir;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p *= 2.03;
        a *= 0.5;
      }
      return v;
    }

    void main() {
      vec3 d = normalize(vDir);
      float h = clamp(d.y, 0.0, 1.0);

      // 深邃纯净的极夜靛蓝渐变（稍深沉，让高饱和圣诞树更饱满夺目）
      vec3 horizon = vec3(0.016, 0.040, 0.085);
      vec3 mid     = vec3(0.006, 0.017, 0.044);
      vec3 zenith  = vec3(0.002, 0.005, 0.015);
      vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
      col = mix(col, zenith, smoothstep(0.24, 0.85, h));

      // 天空高处的优雅丝绸极光（直接投影在真实极夜天穹上，柔顺无接缝）
      if (d.y > 0.03) {
        vec2 p = d.xz / (d.y + 0.32);
        float t = uTime * 0.08;
        // 两条错落蜿蜒的丝绸光带
        float w1 = fbm(vec2(p.x * 1.15 + t, p.y * 0.45 - t * 0.6));
        float band1 = exp(-pow((p.y + 0.55 - (w1 - 0.5) * 1.35) * 3.8, 2.0));
        float curtain1 = 0.45 + 0.55 * fbm(vec2(p.x * 6.5 + t * 2.2, p.y * 1.6));

        float w2 = fbm(vec2(p.x * 0.9 - t * 0.8 + 4.2, p.y * 0.5 + t * 0.4));
        float band2 = exp(-pow((p.y - 0.35 - (w2 - 0.5) * 1.45) * 3.2, 2.0));
        float curtain2 = 0.45 + 0.55 * fbm(vec2(p.x * 5.2 - t * 1.8 + 2.1, p.y * 1.4));

        float heightFade = smoothstep(0.05, 0.24, d.y) * smoothstep(0.82, 0.32, d.y);
        float a1 = band1 * curtain1 * heightFade;
        float a2 = band2 * curtain2 * heightFade * 0.7;

        vec3 aurora1 = mix(vec3(0.08, 0.72, 0.52), vec3(0.14, 0.48, 0.78), smoothstep(0.18, 0.52, d.y));
        vec3 aurora2 = mix(vec3(0.10, 0.58, 0.68), vec3(0.38, 0.22, 0.68), smoothstep(0.22, 0.58, d.y));
        col += aurora1 * a1 * 0.48 + aurora2 * a2 * 0.42;
      }

      gl_FragColor = vec4(col, 1.0);
    }`,
});
scene.add(new THREE.Mesh(skyGeo, skyMat));

// ---- 深空繁星 ----
const BG_STARS = 1300;
const bgStarPos = new Float32Array(BG_STARS * 3);
const bgStarCol = new Float32Array(BG_STARS * 3);
const bgStarSize = new Float32Array(BG_STARS);
for (let i = 0; i < BG_STARS; i++) {
  const th = Math.random() * Math.PI * 2;
  const ph = Math.acos(rand(0.04, 1.0));
  const r = 195;
  bgStarPos.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
  const b = rand(0.18, 0.52);
  bgStarCol.set([b * 0.85, b * 0.93, b], i * 3);
  bgStarSize[i] = rand(0.55, 1.35);
}
const bgStarGeo = new THREE.BufferGeometry();
bgStarGeo.setAttribute('position', new THREE.BufferAttribute(bgStarPos, 3));
bgStarGeo.setAttribute('color', new THREE.BufferAttribute(bgStarCol, 3));
bgStarGeo.setAttribute('size', new THREE.BufferAttribute(bgStarSize, 1));
bgStarGeo.setAttribute('phase', new THREE.BufferAttribute(new Float32Array(BG_STARS).map(() => Math.random() * 6.28), 1));
bgStarGeo.setAttribute('twinkle', new THREE.BufferAttribute(new Float32Array(BG_STARS).fill(0.55), 1));
const bgStarMat = pointMat.clone();
bgStarMat.fog = false;
scene.add(new THREE.Points(bgStarGeo, bgStarMat));

// ---- 柔和雪原冰面着色器（丝滑融入天际寒雾 + 风雕雪纹 + 树底暖光 + 冰晶微闪） ----
const groundUniforms = { uTime: { value: 0 }, uGlow: { value: 0 } };
const snowGroundGeo = new THREE.PlaneGeometry(260, 260, 128, 128);
snowGroundGeo.rotateX(-Math.PI / 2);
const sgPos = snowGroundGeo.attributes.position;
for (let i = 0; i < sgPos.count; i++) {
  const x = sgPos.getX(i), z = sgPos.getZ(i);
  const r = Math.hypot(x, z);
  const mask = THREE.MathUtils.smoothstep(r, 5, 32);
  const drift = (Math.sin(x * 0.06 + z * 0.02) * Math.cos(z * 0.055) * 0.95
               + Math.sin(x * 0.15 - z * 0.12) * 0.28) * mask;
  sgPos.setY(i, -1.35 + drift);
}
snowGroundGeo.computeVertexNormals();
const snowGroundMat = new THREE.ShaderMaterial({
  uniforms: groundUniforms,
  fog: false,
  vertexShader: /* glsl */ `
    varying vec3 vWorldPos;
    varying vec3 vNormal;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      vNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform float uGlow;
    varying vec3 vWorldPos;
    varying vec3 vNormal;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }

    void main() {
      vec2 xz = vWorldPos.xz;
      float dist = length(xz);
      // 风雕雪波微法线扰动
      float n1 = noise(xz * 0.22);
      float n2 = noise(xz * 0.75 + vec2(3.1, 1.7));
      vec3 N = normalize(vNormal + vec3((n1 - 0.5) * 0.22, 0.0, (n2 - 0.5) * 0.22));

      // 月光与极光在雪坡上的柔和明暗层次（深邃暗淡极夜月光蓝，衬托高饱和圣诞树）
      vec3 moonDir = normalize(vec3(-0.45, 0.65, -0.45));
      float diff = max(dot(N, moonDir), 0.0);
      vec3 snowShadow = vec3(0.009, 0.022, 0.050);
      vec3 snowLit    = vec3(0.032, 0.062, 0.118);
      vec3 col = mix(snowShadow, snowLit, 0.35 + 0.65 * diff);
      // 极光映在雪面上的微弱翡翠青泛光
      col += vec3(0.008, 0.030, 0.036) * (0.4 + 0.6 * n1) * (1.0 - smoothstep(10.0, 85.0, dist));

      // 圣诞树底部洒落的克制暖金倒影
      float treeLight = exp(-dist * dist / 46.0) * uGlow;
      col += vec3(0.14, 0.09, 0.03) * treeLight;

      // 精细圆形雪晶微闪（真实雪地上的细小针尖反光，绝非方块）
      vec2 gUv = xz * 2.8;
      vec2 cell = floor(gUv);
      vec2 fUv = fract(gUv) - 0.5;
      float sp = hash(cell);
      if (sp > 0.93 && dist < 44.0) {
        vec2 jitter = vec2(hash(cell + 17.3) - 0.5, hash(cell + 41.7) - 0.5) * 0.6;
        float dotGlint = smoothstep(0.09, 0.0, length(fUv - jitter));
        float tw = 0.4 + 0.6 * sin(uTime * 2.8 + sp * 120.0);
        col += vec3(0.24, 0.38, 0.54) * dotGlint * tw * (1.0 - dist / 44.0);
      }

      // 远处平滑雾化，与天空地平线颜色 100% 无缝融为一体
      float horizonFog = smoothstep(26.0, 118.0, dist);
      vec3 horizonCol = vec3(0.016, 0.040, 0.085);
      col = mix(col, horizonCol, horizonFog);

      gl_FragColor = vec4(col, 1.0);
    }`,
});
scene.add(new THREE.Mesh(snowGroundGeo, snowGroundMat));

// ---- 暗淡极地光照 ----
scene.add(new THREE.HemisphereLight(0x3a7a8c, 0x0b1a2a, 1.05));
const moonLight = new THREE.DirectionalLight(0x7fb4dc, 0.72);
moonLight.position.set(-35, 42, -30);
scene.add(moonLight);
const auroraFill = new THREE.DirectionalLight(0x2eb886, 0.38);
auroraFill.position.set(25, 35, 20);
scene.add(auroraFill);
const treeGlow = new THREE.PointLight(0xffc26b, 0, 22, 1.5);
treeGlow.position.set(0, 3.0, 0);
scene.add(treeGlow);

// ---- 树底透明雪地光晕承接盘（已由雪原着色器统一渲染，避免叠加过曝） ----
const glowDiscMat = { uniforms: { uGlow: { value: 0 } } };

// ============================================================
//  背后大型绚丽烟花系统（大火花头 + 持续长尾流火 + 双层菊花绽放）
// ============================================================
const MAX_FW = IS_MOBILE ? 6500 : 14000;
const fwPos = new Float32Array(MAX_FW * 3).fill(9999);
const fwVel = new Float32Array(MAX_FW * 3);
const fwCol = new Float32Array(MAX_FW * 3);
const fwBaseCol = new Float32Array(MAX_FW * 3);
const fwSize = new Float32Array(MAX_FW);
const fwBaseSize = new Float32Array(MAX_FW);
const fwPhase = new Float32Array(MAX_FW).map(() => Math.random() * 6.28);
const fwTwinkle = new Float32Array(MAX_FW).fill(0.75);
const fwLife = new Float32Array(MAX_FW);
const fwMaxLife = new Float32Array(MAX_FW).fill(1);
const fwTrail = new Uint8Array(MAX_FW);          // 1 = 主火花，飞行时持续拖尾
let fwCursor = 0;

const fwGeo = new THREE.BufferGeometry();
fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3).setUsage(THREE.DynamicDrawUsage));
fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3).setUsage(THREE.DynamicDrawUsage));
fwGeo.setAttribute('size', new THREE.BufferAttribute(fwSize, 1).setUsage(THREE.DynamicDrawUsage));
fwGeo.setAttribute('phase', new THREE.BufferAttribute(fwPhase, 1));
fwGeo.setAttribute('twinkle', new THREE.BufferAttribute(fwTwinkle, 1));
const fwPoints = new THREE.Points(fwGeo, pointMat);
fwPoints.frustumCulled = false;
scene.add(fwPoints);

const FW_PALETTES = [
  [[0.76, 0.16, 0.18], [0.80, 0.62, 0.22]], // 经典圣诞红 + 暖香槟金
  [[0.16, 0.64, 0.32], [0.80, 0.64, 0.24]], // 松针翠绿 + 暖金
  [[0.36, 0.66, 0.86], [0.72, 0.78, 0.86]], // 冰雪冰蓝 + 霜银
  [[0.80, 0.54, 0.20], [0.74, 0.18, 0.26]], // 暖金姜饼 + 蔓越莓红
];
const rockets = [];

function spawnFwParticle(x, y, z, vx, vy, vz, c, sz, life, isLead = 0) {
  const i = fwCursor;
  fwCursor = (fwCursor + 1) % MAX_FW;
  const i3 = i * 3;
  fwPos[i3] = x; fwPos[i3 + 1] = y; fwPos[i3 + 2] = z;
  fwVel[i3] = vx; fwVel[i3 + 1] = vy; fwVel[i3 + 2] = vz;
  fwBaseCol[i3] = c[0]; fwBaseCol[i3 + 1] = c[1]; fwBaseCol[i3 + 2] = c[2];
  fwCol[i3] = c[0]; fwCol[i3 + 1] = c[1]; fwCol[i3 + 2] = c[2];
  fwBaseSize[i] = sz;
  fwSize[i] = sz;
  fwLife[i] = life;
  fwMaxLife[i] = life;
  fwTrail[i] = isLead;
}

function burstFirework(x, y, z, pal, shapeType, rightX, rightZ) {
  // 柔和圣诞造型烟花：0=六瓣雪花 ❄️, 1=圣诞五角星 ⭐, 2=红绿圣诞花环 🎄
  const toWorld = (lx, ly, lz) => [
    lx * rightX - lz * rightZ,
    ly,
    lx * rightZ + lz * rightX,
  ];

  if (shapeType === 0) {
    // ---- 六瓣冰晶雪花烟花 ----
    const snowCol = [[0.42, 0.72, 0.90], [0.76, 0.82, 0.90]];
    for (let arm = 0; arm < 6; arm++) {
      const a = (arm / 6) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 1; k <= 14; k++) {
        const s = (k / 14) * 10.5;
        const [vx, vy, vz] = toWorld(ca * s, sa * s, rand(-0.6, 0.6));
        spawnFwParticle(x, y, z, vx, vy, vz, snowCol[k % 2], rand(0.30, 0.48), rand(1.6, 2.3), k === 14 ? 1 : 0);
        // 两侧结晶分叉
        if (k === 6 || k === 10) {
          for (const side of [-1, 1]) {
            const ba = a + side * 0.65;
            for (let b = 1; b <= 4; b++) {
              const bs = b * 0.95;
              const [bvx, bvy, bvz] = toWorld(ca * s + Math.cos(ba) * bs, sa * s + Math.sin(ba) * bs, rand(-0.5, 0.5));
              spawnFwParticle(x, y, z, bvx, bvy, bvz, snowCol[1], rand(0.24, 0.38), rand(1.5, 2.1), 0);
            }
          }
        }
      }
    }
  } else if (shapeType === 1) {
    // ---- 暖金圣诞五角星烟花 ----
    const pts = [];
    for (let k = 0; k < 10; k++) {
      const a = Math.PI / 2 + (k * Math.PI) / 5;
      const r = k % 2 === 0 ? 10.8 : 4.6;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    for (let seg = 0; seg < 10; seg++) {
      const p0 = pts[seg], p1 = pts[(seg + 1) % 10];
      for (let k = 0; k < 12; k++) {
        const t = k / 12;
        const lx = p0[0] + (p1[0] - p0[0]) * t;
        const ly = p0[1] + (p1[1] - p0[1]) * t;
        const [vx, vy, vz] = toWorld(lx, ly, rand(-0.7, 0.7));
        spawnFwParticle(x, y, z, vx, vy, vz, pal[k % 2], rand(0.34, 0.54), rand(1.6, 2.3), k % 4 === 0 ? 1 : 0);
      }
    }
    // 中心柔和金蕊
    for (let n = 0; n < 36; n++) {
      const a = (n / 36) * Math.PI * 2, s = rand(1.5, 3.8);
      const [vx, vy, vz] = toWorld(Math.cos(a) * s, Math.sin(a) * s, rand(-1.2, 1.2));
      spawnFwParticle(x, y, z, vx, vy, vz, [0.80, 0.66, 0.28], rand(0.26, 0.42), rand(1.2, 1.7), 0);
    }
  } else {
    // ---- 圣诞红绿冬青花环烟花 ----
    for (let n = 0; n < 110; n++) {
      const a = (n / 110) * Math.PI * 2;
      const r = rand(7.6, 9.8);
      const [vx, vy, vz] = toWorld(Math.cos(a) * r, Math.sin(a) * r, rand(-0.9, 0.9));
      const isBerry = n % 7 === 0;
      const c = isBerry ? [0.82, 0.16, 0.18] : (n % 5 === 0 ? [0.80, 0.64, 0.24] : [0.16, 0.64, 0.30]);
      spawnFwParticle(x, y, z, vx, vy, vz, c, isBerry ? 0.56 : rand(0.32, 0.48), rand(1.6, 2.3), isBerry ? 1 : 0);
    }
  }
}

let fwShapeIdx = 0;
let fwShowRemain = 0;   // 烟花秀剩余秒数（每次抓握持续 180 秒 = 3 分钟）
let fwNextWave = 0;

function spawnFireworkWave() {
  // 紧贴当前视角圣诞树左右两侧开阔夜空放 1 波（3 束圣诞造型烟花），绝不与树身和星星重叠
  const backX = -Math.sin(theta), backZ = -Math.cos(theta);
  const rightX = Math.cos(theta), rightZ = -Math.sin(theta);
  const slots = [-9.4, 9.4, -7.8, 7.8];
  const baseSide = Math.random() < 0.5 ? -1 : 1;
  for (let k = 0; k < 3; k++) {
    const side = (k % 2 === 0) ? baseSide : -baseSide;
    const baseOff = slots[(fwShapeIdx + k) % slots.length];
    const spread = side * (Math.abs(baseOff) + rand(0.0, 2.2));
    const depth = rand(8, 14);
    const sx = backX * depth + rightX * spread;
    const sz = backZ * depth + rightZ * spread;
    const targetY = rand(12.2, 17.5);
    const pal = FW_PALETTES[(Math.random() * FW_PALETTES.length) | 0];
    const shapeType = (fwShapeIdx++) % 3;
    rockets.push({
      x: sx, y: -1.0, z: sz,
      vx: rand(-0.3, 0.3), vy: (targetY + 1.0) / rand(0.50, 0.72), vz: rand(-0.3, 0.3),
      targetY, pal, shapeType, rightX, rightZ,
      delay: k * 0.32,
    });
  }
}

function launchFireworks() {
  // 开启持续 3 分钟（180 秒）的循环圣诞烟花秀，并立刻发射第一波
  fwShowRemain = 180;
  fwNextWave = 1.6;
  spawnFireworkWave();
}

let nailongMode = false;
let nailongReady = false;
let nailongPlane = null;
let nailongPlaneMat = null;
const nailongPos = new Float32Array(N * 3);
const nailongCol = new Float32Array(N * 3);
const nailongSize = new Float32Array(N);

// 预加载奶龙图片并做边缘泛洪抠图：生成高清透明抠图立体贴片 + 环绕流金星尘粒子
(function loadNailongParticles() {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const W = 360, Hh = Math.round((img.height / img.width) * W);
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = Hh;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, W, Hh);
    const imgData = ctx.getImageData(0, 0, W, Hh);
    const data = imgData.data;

    // 边界泛洪抠除外部浅灰/白色背景（保留大嘴里的白牙和浅黄肚皮）
    const isBg = new Uint8Array(W * Hh);
    const q = [];
    const checkBg = (x, y) => {
      const idx4 = (y * W + x) * 4;
      const r = data[idx4], g = data[idx4 + 1], b = data[idx4 + 2];
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      return maxC > 195 && (maxC - minC) < 36;
    };
    for (let x = 0; x < W; x++) {
      if (checkBg(x, 0)) { isBg[x] = 1; q.push(x); }
      if (checkBg(x, Hh - 1)) { isBg[(Hh - 1) * W + x] = 1; q.push((Hh - 1) * W + x); }
    }
    for (let y = 0; y < Hh; y++) {
      if (checkBg(0, y) && !isBg[y * W]) { isBg[y * W] = 1; q.push(y * W); }
      if (checkBg(W - 1, y) && !isBg[y * W + W - 1]) { isBg[y * W + W - 1] = 1; q.push(y * W + W - 1); }
    }
    for (let head = 0; head < q.length; head++) {
      const cur = q[head], cx = cur % W, cy = (cur / W) | 0;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= W || ny < 0 || ny >= Hh) continue;
        const ni = ny * W + nx;
        if (!isBg[ni] && checkBg(nx, ny)) { isBg[ni] = 1; q.push(ni); }
      }
    }

    // 清除右侧 6px 裁切边 + 将背景设为全透明，并做 1px 柔和羽化抗锯齿
    for (let y = 0; y < Hh; y++) {
      for (let x = 0; x < W; x++) {
        const ni = y * W + x;
        if (isBg[ni] || x < 2 || x >= W - 6 || y < 2 || y >= Hh - 2) {
          data[ni * 4 + 3] = 0;
          isBg[ni] = 1;
        }
      }
    }
    const edgePixels = [];
    const bodyPixels = [];
    for (let y = 2; y < Hh - 2; y++) {
      for (let x = 2; x < W - 6; x++) {
        const ni = y * W + x;
        if (isBg[ni]) continue;
        const touchesBg = isBg[ni - 1] || isBg[ni + 1] || isBg[ni - W] || isBg[ni + W];
        if (touchesBg) {
          data[ni * 4 + 3] = 150; // 柔和羽化边缘
          edgePixels.push([x, y]);
        } else if ((x + y) % 2 === 0) {
          bodyPixels.push([x, y]);
        }
      }
    }
    ctx.putImageData(imgData, 0, 0);

    const scaleH = 12.6, scaleW = scaleH * (W / Hh);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    nailongPlaneMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0x9c9c9c,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    nailongPlane = new THREE.Mesh(new THREE.PlaneGeometry(scaleW, scaleH), nailongPlaneMat);
    nailongPlane.position.set(0, 5.9, 0);
    nailongPlane.visible = false;
    scene.add(nailongPlane);

    if (bodyPixels.length === 0) return;
    // 粒子分布：35% 勾勒闪耀流金轮廓，45% 汇聚成奶龙内部暖金光尘，20% 环绕奶龙四周飘散的欢快星芒
    for (let i = 0; i < N; i++) {
      if (i < N * 0.35 && edgePixels.length > 0) {
        const ep = edgePixels[(i * 7919) % edgePixels.length];
        const u = ep[0] / W - 0.5 + rand(-0.008, 0.008);
        const v = 0.5 - ep[1] / Hh + rand(-0.008, 0.008);
        nailongPos.set([u * scaleW, 5.9 + v * scaleH, rand(-0.35, 0.35)], i * 3);
        const g = rand(0.14, 0.30);
        nailongCol.set([1.0 * g, 0.78 * g, 0.16 * g], i * 3);
        nailongSize[i] = rand(0.055, 0.095);
      } else if (i < N * 0.80) {
        const bp = bodyPixels[(i * 7919) % bodyPixels.length];
        const u = bp[0] / W - 0.5;
        const v = 0.5 - bp[1] / Hh;
        nailongPos.set([u * scaleW, 5.9 + v * scaleH, rand(-0.6, -0.15)], i * 3);
        const g = rand(0.03, 0.07);
        nailongCol.set([1.0 * g, 0.78 * g, 0.16 * g], i * 3);
        nailongSize[i] = rand(0.055, 0.09);
      } else {
        // 环绕奶龙四周欢快飞舞的柔和星尘
        const a = Math.random() * Math.PI * 2;
        const r = rand(4.8, 9.2);
        nailongPos.set([Math.cos(a) * r, 5.9 + rand(-5.2, 6.2), Math.sin(a) * r * 0.6], i * 3);
        const g = rand(0.15, 0.32);
        nailongCol.set([1.0 * g, 0.80 * g, 0.28 * g], i * 3);
        nailongSize[i] = rand(0.055, 0.11);
      }
    }
    nailongReady = true;
  };
  img.src = './assets/nailong.png';
})();

// ---- 飘雪 ----
const SNOW = IS_MOBILE ? 600 : 1500;
const snowPos = new Float32Array(SNOW * 3);
const snowSpd = new Float32Array(SNOW);
for (let i = 0; i < SNOW; i++) {
  snowPos.set([rand(-25, 25), rand(-5, 25), rand(-25, 25)], i * 3);
  snowSpd[i] = rand(0.4, 1.2);
}
const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3).setUsage(THREE.DynamicDrawUsage));
const snowCol = new Float32Array(SNOW * 3).fill(0.28);
const snowSize = new Float32Array(SNOW).map(() => rand(0.06, 0.14));
snowGeo.setAttribute('color', new THREE.BufferAttribute(snowCol, 3));
snowGeo.setAttribute('size', new THREE.BufferAttribute(snowSize, 1));
snowGeo.setAttribute('phase', new THREE.BufferAttribute(new Float32Array(SNOW).map(() => Math.random() * 6.28), 1));
snowGeo.setAttribute('twinkle', new THREE.BufferAttribute(new Float32Array(SNOW).fill(0.2), 1));
const snow = new THREE.Points(snowGeo, pointMat);
snow.frustumCulled = false;
scene.add(snow);

// ============================================================
//  圣诞音乐盒 + 烟花音效引擎（纯 Web Audio API，零外部依赖）
// ============================================================
let audioCtx = null;
let masterComp = null;
let noiseBuf = null;
let audioEnabled = true;
let bgmTimer = null;
let bgmStep = 0;
const audioBtn = document.getElementById('audioBtn');

function updateAudioBtn() {
  if (!audioEnabled) {
    audioBtn.textContent = '🔇 圣诞音乐：关';
  } else if (audioCtx && audioCtx.state === 'running') {
    audioBtn.textContent = '🔊 圣诞音乐：播放中';
  } else {
    audioBtn.textContent = '🔇 点击任意处开启圣诞音乐';
  }
}

function ensureAudio() {
  if (!audioEnabled) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
    masterComp = audioCtx.createDynamicsCompressor();
    masterComp.connect(audioCtx.destination);
    // 预生成 2 秒白噪声缓冲供烟花升空与绽放使用
    const len = audioCtx.sampleRate * 2;
    noiseBuf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audioCtx.onstatechange = updateAudioBtn;
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().then(() => {
      updateAudioBtn();
      if (audioEnabled && !bgmTimer) startChristmasBgm();
    }).catch(() => {});
  }
  updateAudioBtn();
  return audioCtx;
}

// 晶莹圣诞八音盒/钢片琴单音
function playBell(freq, dur = 1.2, vol = 0.18, delaySec = 0) {
  const ctx = ensureAudio();
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + delaySec;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, t);
  master.gain.linearRampToValueAtTime(vol, t + 0.012);
  master.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  master.connect(masterComp);

  // 基音 + 柔和泛音模拟清脆八音盒
  for (const [mult, amp] of [[1, 1.0], [2, 0.30], [3, 0.10]]) {
    const osc = ctx.createOscillator();
    osc.type = mult === 1 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq * mult, t);
    const g = ctx.createGain();
    g.gain.value = amp;
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
}

// 抓握阶段切换的梦幻铃音琶音
function playGrabChime(st) {
  const chords = [
    [523.25, 659.25, 783.99, 1046.5],         // 1: C major（召唤树）
    [587.33, 739.99, 880.0, 1174.66],         // 2: D major（挂装饰）
    [523.25, 659.25, 783.99, 1046.5, 1318.5], // 3: 璀璨亮星和弦
  ];
  const notes = chords[Math.min(st - 1, chords.length - 1)] || chords[0];
  notes.forEach((f, idx) => playBell(f, 1.4, 0.16, idx * 0.075));
}

// 烟花升空呼啸声
function playRocketWhoosh() {
  const ctx = ensureAudio();
  if (!ctx || ctx.state !== 'running' || !noiseBuf) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 5.0;
  bp.frequency.setValueAtTime(520, t);
  bp.frequency.exponentialRampToValueAtTime(1950, t + 0.45);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.12, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.50);
  src.connect(bp); bp.connect(g); g.connect(masterComp);
  src.start(t); src.stop(t + 0.55);
}

// 烟花绽放：温暖低频闷响 + 细碎星火噼啪
function playFireworkBurst() {
  const ctx = ensureAudio();
  if (!ctx || ctx.state !== 'running' || !noiseBuf) return;
  const t = ctx.currentTime;

  // 1. 柔和低频绽放闷响
  const boom = ctx.createOscillator();
  boom.type = 'sine';
  boom.frequency.setValueAtTime(95, t);
  boom.frequency.exponentialRampToValueAtTime(30, t + 0.35);
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0.38, t);
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
  boom.connect(bg); bg.connect(masterComp);
  boom.start(t); boom.stop(t + 0.44);

  // 2. 绽放扩散沙沙火花声
  const burstNoise = ctx.createBufferSource();
  burstNoise.buffer = noiseBuf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'bandpass';
  lp.frequency.setValueAtTime(1600, t);
  lp.frequency.exponentialRampToValueAtTime(650, t + 0.75);
  lp.Q.value = 0.8;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.0001, t);
  ng.gain.linearRampToValueAtTime(0.22, t + 0.018);
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
  burstNoise.connect(lp); lp.connect(ng); ng.connect(masterComp);
  burstNoise.start(t); burstNoise.stop(t + 0.9);

  // 3. 尾韵细碎闪烁噼啪
  for (let k = 0; k < 4; k++) {
    const ct = t + 0.14 + k * 0.11 + Math.random() * 0.07;
    const sp = ctx.createBufferSource();
    sp.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3400 + Math.random() * 1800;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.09, ct);
    sg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.06);
    sp.connect(hp); hp.connect(sg); sg.connect(masterComp);
    sp.start(ct, Math.random() * 0.8, 0.07);
  }
}

// 圣诞八音盒旋律：《Jingle Bells》+《We Wish You a Merry Christmas》循环
const NOTE = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
};
// [音符, 拍数, 低音伴奏(可选)]
const XMAS_MELODY = [
  // Jingle Bells
  ['E5',1,'C4'], ['E5',1], ['E5',2,'G4'],
  ['E5',1,'C4'], ['E5',1], ['E5',2,'G4'],
  ['E5',1,'C4'], ['G5',1], ['C5',1.5,'E4'], ['D5',0.5], ['E5',4,'C4'],
  ['F5',1,'F4'], ['F5',1], ['F5',1.5,'A4'], ['F5',0.5],
  ['F5',1,'C4'], ['E5',1], ['E5',1,'G4'], ['E5',0.5], ['E5',0.5],
  ['E5',1,'D4'], ['D5',1], ['D5',1,'G4'], ['E5',1], ['D5',2,'G4'], ['G5',2,'B4'],
  ['E5',1,'C4'], ['E5',1], ['E5',2,'G4'],
  ['E5',1,'C4'], ['E5',1], ['E5',2,'G4'],
  ['E5',1,'C4'], ['G5',1], ['C5',1.5,'E4'], ['D5',0.5], ['E5',4,'C4'],
  ['F5',1,'F4'], ['F5',1], ['F5',1.5,'A4'], ['F5',0.5],
  ['F5',1,'C4'], ['E5',1], ['E5',1,'G4'], ['E5',0.5], ['E5',0.5],
  ['G5',1,'G4'], ['G5',1], ['F5',1,'B4'], ['D5',1], ['C5',4,'C4'],
  // We Wish You a Merry Christmas
  ['G4',1,'C4'], ['C5',1,'E4'], ['C5',0.5], ['D5',0.5], ['C5',0.5], ['B4',0.5],
  ['A4',1,'F4'], ['A4',1], ['A4',1,'F4'], ['D5',1,'G4'], ['D5',0.5], ['E5',0.5], ['D5',0.5], ['C5',0.5],
  ['B4',1,'G4'], ['G4',1], ['G4',1,'G4'], ['E5',1,'C4'], ['E5',0.5], ['F5',0.5], ['E5',0.5], ['D5',0.5],
  ['C5',1,'A4'], ['A4',1], ['G4',0.5], ['G4',0.5], ['A4',1,'F4'], ['D5',1,'G4'], ['B4',1,'G4'], ['C5',3,'C4'],
];

function startChristmasBgm() {
  if (!audioEnabled || bgmTimer) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const beatMs = 310;
  function tick() {
    if (!audioEnabled) { bgmTimer = null; return; }
    const [n, beats, bass] = XMAS_MELODY[bgmStep % XMAS_MELODY.length];
    bgmStep++;
    if (audioCtx && audioCtx.state === 'running') {
      if (NOTE[n]) playBell(NOTE[n], Math.max(0.85, beats * 0.48), 0.18, 0);
      if (bass && NOTE[bass]) playBell(NOTE[bass], 1.5, 0.10, 0);
    }
    bgmTimer = setTimeout(tick, beats * beatMs);
  }
  tick();
}

function stopChristmasBgm() {
  if (bgmTimer) { clearTimeout(bgmTimer); bgmTimer = null; }
}

// 抖音原版奶龙捧腹大笑音频（针对 iOS Safari 预热解锁）
const nailongAudio = new Audio('./assets/nailong_laugh.mp3');
nailongAudio.loop = true;
nailongAudio.volume = 1.0;
nailongAudio.preload = 'auto';
let nailongAudioPrimed = false;
let nailongLaughDelay = null;
let nailongUnlockDelay = null;
let nailongFormedAt = Infinity;
let nailongUnlockAt = Infinity;

function primeNailongAudio() {
  if (nailongAudioPrimed) return;
  nailongAudioPrimed = true;
  nailongAudio.muted = true;
  nailongAudio.play().then(() => {
    nailongAudio.pause();
    nailongAudio.currentTime = 0;
    nailongAudio.muted = false;
  }).catch(() => { nailongAudio.muted = false; nailongAudioPrimed = false; });
}

function startNailongLaugh() {
  if (!audioEnabled) return;
  nailongAudio.currentTime = 0;
  nailongAudio.play().catch(() => {});
}

function stopNailongLaugh() {
  if (nailongLaughDelay) { clearTimeout(nailongLaughDelay); nailongLaughDelay = null; }
  if (nailongUnlockDelay) { clearTimeout(nailongUnlockDelay); nailongUnlockDelay = null; }
  nailongAudio.pause();
  nailongAudio.currentTime = 0;
}

audioBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
audioBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  primeNailongAudio();
  // 如果浏览器还没解锁音频，点按钮优先解锁并播放，而不是误关静音
  if (!audioCtx || audioCtx.state !== 'running') {
    audioEnabled = true;
    ensureAudio();
    startChristmasBgm();
    updateAudioBtn();
    return;
  }
  audioEnabled = !audioEnabled;
  if (audioEnabled) {
    ensureAudio();
    if (nailongMode) startNailongLaugh();
    else startChristmasBgm();
  } else {
    stopChristmasBgm();
    stopNailongLaugh();
  }
  updateAudioBtn();
});
addEventListener('pointerdown', (e) => {
  if (e.target === audioBtn) return;
  primeNailongAudio();
  if (audioEnabled) { ensureAudio(); startChristmasBgm(); }
});
addEventListener('keydown', () => { if (audioEnabled) { ensureAudio(); startChristmasBgm(); } });

// ============================================================
//  阶段控制（第 3 次抓握警告别抓满 10 次；第 10 次粒子炸开汇聚成捧腹大笑奶龙！）
// ============================================================
let stage = 0;                 // 0 漂浮, 1 树, 2 装饰, 3 星星
let grabCount = 0;
let clock = 0;
const hintEl = document.getElementById('hint');
const dots = [...document.querySelectorAll('#dots span')];
const titleEl = document.getElementById('title');
const flashEl = document.getElementById('flash');
const HINTS = [
  '✊ 张开手掌，再握拳 —— 召唤圣诞树',
  '✊ 再抓一次 —— 挂上装饰',
  '✊ 再抓一次 —— 点亮树顶的星星',
  '🎄 圣诞快乐！挥手转动视角 · 再抓一次放烟花 🎆',
];
let bloomPulse = 0;

function grab() {
  ensureAudio();
  // 生成奶龙后先彻底锁定，等奶龙笑满 10 秒后才允许再抓一次重回圣诞树
  if (nailongMode) {
    if (clock < nailongUnlockAt) return;
    nailongMode = false;
    nailongFormedAt = Infinity;
    nailongUnlockAt = Infinity;
    stopNailongLaugh();
    stage = 0;
    grabCount = 0;
    for (let i = 0; i < N; i++) {
      actTime[i] = Infinity;
      const x = pos[i * 3], y = pos[i * 3 + 1] - 6, z = pos[i * 3 + 2];
      const l = Math.hypot(x, y, z) + 0.001, f = rand(8, 18);
      vel[i * 3] += (x / l) * f; vel[i * 3 + 1] += (y / l) * f; vel[i * 3 + 2] += (z / l) * f;
    }
    titleEl.textContent = 'Merry Christmas';
    titleEl.classList.remove('show', 'cn');
    hintEl.textContent = HINTS[0];
    document.getElementById('sub').style.opacity = '';
    document.getElementById('dots').style.opacity = '';
    dots.forEach((d) => d.classList.remove('on'));
    return;
  }

  grabCount++;

  if (stage < 3) {
    stage++;
    for (let i = 0; i < N; i++) if (group[i] === stage) actTime[i] = clock + delay[i];
    hintEl.textContent = HINTS[stage];
    dots.forEach((d, k) => d.classList.toggle('on', k < stage));
    titleEl.textContent = 'Merry Christmas';
    titleEl.classList.remove('cn');
    titleEl.classList.toggle('show', stage === 3);
    bloomPulse = 1;
    playGrabChime(stage);
    if (stage === 3) startChristmasBgm();
    flashEl.style.transition = 'none'; flashEl.style.opacity = 1;
    requestAnimationFrame(() => { flashEl.style.transition = 'opacity .8s'; flashEl.style.opacity = 0; });
  } else if (grabCount < 10) {
    // 第 4 次：等第一波烟花绽放后（~0.85 秒）才弹出“千万不要抓握满 10 次”警告；第 5~9 次实时倒数
    startChristmasBgm();
    launchFireworks();
    bloomPulse = 0.12;
    if (grabCount === 4) {
      hintEl.textContent = '🎆 圣诞烟花绽放中！挥手转动视角';
      setTimeout(() => {
        if (!nailongMode && grabCount === 4) {
          hintEl.textContent = '⚠️ 抓几次玩玩够了，别抓满 10 次（当前 4/10）';
        }
      }, 850);
    } else {
      hintEl.textContent = grabCount >= 8
        ? `⚠️ 还贪？！（当前 ${grabCount}/10）`
        : `⚠️ 抓几次玩玩够了，别抓满 10 次（当前 ${grabCount}/10）`;
    }
  } else {
    // 第 10 次抓握：圣诞树猛烈炸开飞散 → 1.45 秒后慢慢汇聚成奶龙 → 奶龙成型后再响起原版大笑音频！
    nailongMode = true;
    stopChristmasBgm();
    stopNailongLaugh();
    fwShowRemain = 0;
    rockets.length = 0;
    playFireworkBurst();
    nailongFormedAt = clock + 2.9;
    nailongUnlockAt = nailongFormedAt + 10.0;
    nailongLaughDelay = setTimeout(() => {
      nailongLaughDelay = null;
      if (nailongMode) {
        startNailongLaugh();
        titleEl.textContent = '圣诞快乐，大扎啤';
        titleEl.classList.add('cn', 'show');
        hintEl.textContent = '🤣 奶龙捧腹大笑中！一切手势均已失效……';
        document.getElementById('sub').style.opacity = '0';
        nailongUnlockDelay = setTimeout(() => {
          nailongUnlockDelay = null;
          if (nailongMode) {
            hintEl.textContent = '✊ 笑够了！再抓一次重回圣诞树';
          }
        }, 10000);
      }
    }, 2900);
    for (let i = 0; i < N; i++) {
      // 猛烈向外炸裂飞散，停顿 1.45~2.55 秒后再慢慢漩涡汇聚成奶龙
      actTime[i] = clock + 1.45 + Math.random() * 1.1;
      const x = pos[i * 3], y = pos[i * 3 + 1] - 6.0, z = pos[i * 3 + 2];
      const l = Math.hypot(x, y, z) + 0.001, f = rand(24, 52);
      vel[i * 3] += (x / l) * f + rand(-6, 6);
      vel[i * 3 + 1] += (y / l) * f + rand(-4, 10);
      vel[i * 3 + 2] += (z / l) * f + rand(-6, 6);
    }
    titleEl.classList.remove('show');
    hintEl.textContent = '💥 圣诞树炸开了……';
    document.getElementById('sub').style.opacity = '0';
    document.getElementById('dots').style.opacity = '0';
    omega = 0;
    bloomPulse = 1.2;
    flashEl.style.transition = 'none'; flashEl.style.opacity = 1;
    requestAnimationFrame(() => { flashEl.style.transition = 'opacity .9s'; flashEl.style.opacity = 0; });
  }
}

// ============================================================
//  视角：绕树旋转（带惯性）
// ============================================================
let theta = 0, omega = 0;
let camR = 24.5, camY = 7.4;

// 鼠标兜底：点击=抓握，拖动=旋转（奶龙笑满 10 秒前全部失效，满 10 秒后点击/空格可重回圣诞树）
let dragging = false, dragMoved = 0, lastX = 0;
canvas.addEventListener('pointerdown', (e) => { if (nailongMode && clock < nailongUnlockAt) return; dragging = true; dragMoved = 0; lastX = e.clientX; });
addEventListener('pointermove', (e) => {
  if (!dragging || nailongMode) return;
  const dx = e.clientX - lastX; lastX = e.clientX; dragMoved += Math.abs(dx);
  theta -= dx * 0.006; omega = -dx * 0.006 * 60 * 0.5;
});
addEventListener('pointerup', () => { if (dragging && (!nailongMode || clock >= nailongUnlockAt) && dragMoved < 5) grab(); dragging = false; });
addEventListener('keydown', (e) => { if (e.code === 'Space' && (!nailongMode || clock >= nailongUnlockAt)) { e.preventDefault(); grab(); } });

// ============================================================
//  手势识别（MediaPipe Hand Landmarker）
// ============================================================
const video = document.getElementById('video');
const overlay = document.getElementById('overlay');
const octx = overlay.getContext('2d');
const camStatus = document.getElementById('camStatus');
const gestureEl = document.getElementById('gesture');
let landmarker = null, lastVideoTime = -1;
let handState = 'none';         // 'open' | 'fist' | 'none'
let armed = false;              // 必须先张开手，才能触发下一次抓握
let fistFrames = 0, openFrames = 0;
let prevPalmX = null, prevPalmT = 0, palmVx = 0;

async function initHands() {
  try {
    const fileset = await FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: './models/hand_landmarker.task', delegate },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
    try { landmarker = await HandLandmarker.createFromOptions(fileset, opts('GPU')); }
    catch { landmarker = await HandLandmarker.createFromOptions(fileset, opts('CPU')); }

    camStatus.textContent = '正在打开摄像头…';
    const camConstraints = IS_MOBILE
      ? { video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' }, audio: false }
      : { video: { width: 640, height: 480, facingMode: 'user' }, audio: false };
    const stream = await navigator.mediaDevices.getUserMedia(camConstraints);
    video.srcObject = stream;
    await video.play();
    overlay.width = video.videoWidth; overlay.height = video.videoHeight;
    camStatus.textContent = '把手举到镜头前';
  } catch (err) {
    console.error(err);
    camStatus.textContent = '摄像头不可用，请用鼠标操作';
  }
}
initHands();

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.5);
const HAND_LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];

function processHands(now) {
  if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  const res = landmarker.detectForVideo(video, now);
  octx.clearRect(0, 0, overlay.width, overlay.height);

  if (!res.landmarks || res.landmarks.length === 0) {
    handState = 'none'; prevPalmX = null; gestureEl.textContent = '';
    camStatus.textContent = '把手举到镜头前';
    return;
  }
  const lm = res.landmarks[0];

  if (nailongMode && clock < nailongUnlockAt) {
    gestureEl.textContent = '🤣';
    camStatus.textContent = '手势已全部失效 😈';
    return;
  }

  // 张开程度 = 四个指尖到手腕的平均距离 / 手掌长度
  const palm = dist(lm[0], lm[9]) + 1e-6;
  const open = ([8, 12, 16, 20].reduce((s, k) => s + dist(lm[k], lm[0]), 0) / 4) / palm;

  if (open < 1.3) { fistFrames++; openFrames = 0; }
  else if (open > 1.65) { openFrames++; fistFrames = 0; }

  if (openFrames >= 3) { handState = 'open'; armed = true; }
  if (fistFrames >= 3 && handState !== 'fist') {
    handState = 'fist';
    if (armed) { armed = false; grab(); }
  }

  // 挥手：张开手掌时，手掌中心的水平速度带动视角
  const palmX = 1 - (lm[0].x + lm[5].x + lm[17].x) / 3;   // 镜像后的屏幕坐标
  if (prevPalmX !== null) {
    const dt = Math.max((now - prevPalmT) / 1000, 1e-3);
    const vx = (palmX - prevPalmX) / dt;
    palmVx = palmVx * 0.6 + vx * 0.4;
    if (handState === 'open' && Math.abs(palmVx) > 0.25) {
      omega += (-palmVx * 2.6 - omega) * 0.25;
    }
  }
  prevPalmX = palmX; prevPalmT = now;

  gestureEl.textContent = handState === 'fist' ? '✊' : handState === 'open' ? (Math.abs(palmVx) > 0.25 ? '👋' : '🖐️') : '';
  camStatus.textContent = handState === 'fist' ? '抓握！' : armed ? '张开 ✓ 可以抓了' : '先张开手掌';

  // 画骨架
  const W = overlay.width, Hh = overlay.height;
  octx.strokeStyle = handState === 'fist' ? '#ffb347' : '#7fffd4';
  octx.lineWidth = 3;
  octx.beginPath();
  for (const [a, b] of HAND_LINKS) { octx.moveTo(lm[a].x * W, lm[a].y * Hh); octx.lineTo(lm[b].x * W, lm[b].y * Hh); }
  octx.stroke();
  octx.fillStyle = '#fff';
  for (const p of lm) { octx.beginPath(); octx.arc(p.x * W, p.y * Hh, 3.5, 0, Math.PI * 2); octx.fill(); }
}

// ============================================================
//  主循环
// ============================================================
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  // 竖屏手机自动拉远镜头，完整框住大圣诞树与两侧烟花；横屏桌面保持原距离
  if (camera.aspect < 1) {
    camR = Math.min(44, 24.5 / Math.max(camera.aspect, 0.56));
    camY = 8.4;
  } else {
    camR = 24.5;
    camY = 7.4;
  }
  pointMat.uniforms.uScale.value = (innerHeight * renderer.getPixelRatio()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}
addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  clock += dt;

  processHands(now);

  // 视角（进入奶龙炸开后彻底锁死视角，不再受任何挥手或惯性影响）
  if (!dragging && !nailongMode) theta += omega * dt;
  omega *= nailongMode ? 0 : Math.exp(-1.6 * dt);
  if (stage === 0 && Math.abs(omega) < 0.05) theta += 0.04 * dt;   // 漂浮时缓慢自转
  camera.position.set(Math.sin(theta) * camR, camY, Math.cos(theta) * camR);
  camera.lookAt(LOOK_AT);

  // 圣诞树缓慢自转（奶龙成型后面向观众捧腹大笑晃动，高清奶龙从汇聚的流金粒子中平滑显现）
  if (nailongMode) {
    const diffA = Math.atan2(Math.sin(theta - points.rotation.y), Math.cos(theta - points.rotation.y));
    points.rotation.y += diffA * (1 - Math.exp(-3.5 * dt));
    const bounce = clock >= nailongFormedAt ? Math.abs(Math.sin(clock * 7.8)) * 0.42 : 0;
    points.position.y += (bounce - points.position.y) * (1 - Math.exp(-8 * dt));
    if (nailongPlane && nailongPlaneMat) {
      const targetOp = clock >= nailongFormedAt - 0.55 ? 0.96 : 0;
      nailongPlaneMat.opacity += (targetOp - nailongPlaneMat.opacity) * (1 - Math.exp(-3.2 * dt));
      nailongPlane.visible = nailongPlaneMat.opacity > 0.01;
      nailongPlane.rotation.y = points.rotation.y;
      nailongPlane.position.y = 5.9 + points.position.y;
    }
  } else {
    points.rotation.y += (stage > 0 ? 0.16 : 0.04) * dt;
    points.position.y += (0 - points.position.y) * (1 - Math.exp(-5 * dt));
    if (nailongPlane && nailongPlaneMat) {
      nailongPlaneMat.opacity += (0 - nailongPlaneMat.opacity) * (1 - Math.exp(-8 * dt));
      nailongPlane.visible = nailongPlaneMat.opacity > 0.01;
    }
  }

  skyUniforms.uTime.value = clock;
  groundUniforms.uTime.value = clock;
  const targetGlow = stage === 0 ? 0 : stage === 1 ? 0.8 : stage === 2 ? 1.5 : 2.1;
  treeGlow.intensity += (targetGlow - treeGlow.intensity) * (1 - Math.exp(-2.5 * dt));
  const glowNorm = treeGlow.intensity / 2.1;
  glowDiscMat.uniforms.uGlow.value = glowNorm;
  groundUniforms.uGlow.value = glowNorm;

  // 3 分钟持续烟花秀调度（实时跟随当前视角，挥手转视角时新烟花始终绽放在树两侧）
  if (fwShowRemain > 0) {
    fwShowRemain = Math.max(0, fwShowRemain - dt);
    fwNextWave -= dt;
    if (fwNextWave <= 0) {
      spawnFireworkWave();
      fwNextWave = rand(1.4, 2.1);
    }
  }

  // 烟花升空与绽放更新（柔和圣诞造型 + 细腻尾迹 + 同步音效）
  for (let r = rockets.length - 1; r >= 0; r--) {
    const rk = rockets[r];
    if (rk.delay > 0) { rk.delay -= dt; continue; }
    if (!rk.launched) { rk.launched = true; playRocketWhoosh(); }
    rk.x += rk.vx * dt; rk.y += rk.vy * dt; rk.z += rk.vz * dt;
    spawnFwParticle(rk.x, rk.y, rk.z, rand(-0.5, 0.5), rand(-1.8, -0.4), rand(-0.5, 0.5), [0.78, 0.66, 0.36], 0.28, 0.32, 0);
    if (rk.y >= rk.targetY) {
      burstFirework(rk.x, rk.y, rk.z, rk.pal, rk.shapeType, rk.rightX, rk.rightZ);
      playFireworkBurst();
      rockets.splice(r, 1);
    }
  }
  const fwDrag = Math.exp(-1.95 * dt);
  for (let i = 0; i < MAX_FW; i++) {
    if (fwLife[i] <= 0) continue;
    fwLife[i] -= dt;
    const i3 = i * 3;
    if (fwLife[i] <= 0) {
      fwPos[i3] = 9999; fwSize[i] = 0; fwTrail[i] = 0;
      continue;
    }
    const px = fwPos[i3], py = fwPos[i3 + 1], pz = fwPos[i3 + 2];
    fwVel[i3] *= fwDrag;
    fwVel[i3 + 1] = fwVel[i3 + 1] * fwDrag - 2.6 * dt;
    fwVel[i3 + 2] *= fwDrag;
    fwPos[i3] = px + fwVel[i3] * dt;
    fwPos[i3 + 1] = py + fwVel[i3 + 1] * dt;
    fwPos[i3 + 2] = pz + fwVel[i3 + 2] * dt;
    const ratio = fwLife[i] / fwMaxLife[i];
    const fade = Math.pow(ratio, 0.8);
    fwCol[i3] = fwBaseCol[i3] * fade;
    fwCol[i3 + 1] = fwBaseCol[i3 + 1] * fade;
    fwCol[i3 + 2] = fwBaseCol[i3 + 2] * fade;
    fwSize[i] = fwBaseSize[i] * (0.4 + 0.6 * fade);

    // 关键星角与浆果柔和拖尾
    if (fwTrail[i] === 1 && ratio > 0.28 && Math.random() < 0.38) {
      spawnFwParticle(
        px, py, pz,
        fwVel[i3] * 0.1 + rand(-0.3, 0.3),
        fwVel[i3 + 1] * 0.1 + rand(-0.3, 0.3),
        fwVel[i3 + 2] * 0.1 + rand(-0.3, 0.3),
        [fwBaseCol[i3] * 0.65, fwBaseCol[i3 + 1] * 0.65, fwBaseCol[i3 + 2] * 0.65],
        fwBaseSize[i] * 0.45 * fade,
        0.32,
        0
      );
    }
  }
  fwGeo.attributes.position.needsUpdate = true;
  fwGeo.attributes.color.needsUpdate = true;
  fwGeo.attributes.size.needsUpdate = true;

  // 星星自转
  const sa = clock * 0.8, sc = Math.cos(sa), ss = Math.sin(sa);
  for (let n = 0; n < N_STAR; n++) {
    const i = STAR_START + n;
    const x = starLocal[n * 3], y = starLocal[n * 3 + 1], z = starLocal[n * 3 + 2];
    shape[i * 3] = x * sc + z * ss;
    shape[i * 3 + 1] = y + STAR_Y;
    shape[i * 3 + 2] = -x * ss + z * sc;
  }

  const cf = 1 - Math.exp(-3 * dt);
  const useNailong = nailongMode && nailongReady;
  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    const active = clock >= actTime[i];
    let tx, ty, tz, k, damp;
    if (active) {
      if (useNailong) {
        tx = nailongPos[i3]; ty = nailongPos[i3 + 1]; tz = nailongPos[i3 + 2];
        k = 4.5; damp = 3.2;                      // 奶龙慢慢悠悠汇聚成形，更有喜剧张力
      } else {
        tx = shape[i3]; ty = shape[i3 + 1]; tz = shape[i3 + 2];
        k = 9; damp = 4.2;
      }
    } else if (nailongMode) {
      // 猛烈炸开飞散阶段，阻力更小让粒子充分炸满全屏
      tx = pos[i3]; ty = pos[i3 + 1]; tz = pos[i3 + 2];
      k = 0; damp = 0.85;
    } else {
      const p = phase[i];
      tx = home[i3] + Math.sin(clock * 0.3 + p) * 0.8;
      ty = home[i3 + 1] + Math.sin(clock * 0.25 + p * 1.7) * 0.6;
      tz = home[i3 + 2] + Math.cos(clock * 0.28 + p * 1.3) * 0.8;
      k = 0.8; damp = 1.2;
    }
    const px = pos[i3], py = pos[i3 + 1], pz = pos[i3 + 2];
    const dx = tx - px, dy = ty - py, dz = tz - pz;
    let ax = dx * k, ay = dy * k, az = dz * k;
    if (active) {                                  // 汇聚时绕轴旋转，形成漩涡
      const d = Math.hypot(dx, dy, dz);
      const rl = Math.hypot(px, pz) + 0.001;
      const sw = Math.min(d, 6) * (useNailong ? 1.5 : 2.2);
      ax += (-pz / rl) * sw; az += (px / rl) * sw;
    }
    const e = Math.exp(-damp * dt);
    vel[i3] = vel[i3] * e + ax * dt;
    vel[i3 + 1] = vel[i3 + 1] * e + ay * dt;
    vel[i3 + 2] = vel[i3 + 2] * e + az * dt;
    pos[i3] = px + vel[i3] * dt;
    pos[i3 + 1] = py + vel[i3 + 1] * dt;
    pos[i3 + 2] = pz + vel[i3 + 2] * dt;

    const src = active ? (useNailong ? nailongCol : colShape) : colCloud;
    colCur[i3] += (src[i3] - colCur[i3]) * cf;
    colCur[i3 + 1] += (src[i3 + 1] - colCur[i3 + 1]) * cf;
    colCur[i3 + 2] += (src[i3 + 2] - colCur[i3 + 2]) * cf;
    sizeCur[i] += ((active ? (useNailong ? nailongSize[i] : sizeShape[i]) : sizeCloud[i]) - sizeCur[i]) * cf;
    twinkle[i] += ((active ? (useNailong ? 0.08 : twinkleShape[i]) : 0.35) - twinkle[i]) * cf;
  }
  geo.attributes.position.needsUpdate = true;
  geo.attributes.color.needsUpdate = true;
  geo.attributes.size.needsUpdate = true;
  geo.attributes.twinkle.needsUpdate = true;

  // 飘雪
  for (let i = 0; i < SNOW; i++) {
    snowPos[i * 3 + 1] -= snowSpd[i] * dt;
    snowPos[i * 3] += Math.sin(clock * 0.5 + i) * 0.2 * dt;
    if (snowPos[i * 3 + 1] < -1.4) snowPos[i * 3 + 1] = 25;
  }
  snowGeo.attributes.position.needsUpdate = true;

  bloomPulse *= Math.exp(-2.5 * dt);
  const baseBloom = nailongMode ? 0.22 : 0.52;
  bloom.strength = baseBloom + bloomPulse * 0.55 + (!nailongMode && stage === 3 ? 0.08 : 0);
  pointMat.uniforms.uTime.value = clock;
  bgStarMat.uniforms.uTime.value = clock;
  bgStarMat.uniforms.uScale.value = pointMat.uniforms.uScale.value;
  composer.render();
}
requestAnimationFrame(frame);
