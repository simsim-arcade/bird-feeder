// 모이 알갱이: 봉지에서 쏟아져 떨어지고, 그릇·난간에 튕기고, 경사를 따라 미끄러지다 쌓인다.
import * as THREE from 'three';
import { RAIL } from './dishes.js';

const rand = (a, b) => a + Math.random() * (b - a);
const G = 9.8;

// ── 알갱이 모양 ──
function sunflowerGeometry() {
  // 긴 축을 Y로 만들고 둘레 방향 줄무늬를 넣은 뒤, 긴 축이 X가 되게 눕힌다
  const g = new THREE.SphereGeometry(1, 20, 12);
  const pos = g.attributes.position, colors = new Float32Array(pos.count * 3);
  const dark = new THREE.Color(0x1d1b19), light = new THREE.Color(0xd9d3c4), grey = new THREE.Color(0x5a5650), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = (y + 1) / 2;                       // 0 = 뾰족한 끝, 1 = 둥근 끝
    const taper = 0.38 + 0.62 * Math.pow(Math.sin(Math.min(1, t * 1.15) * Math.PI / 2), 0.8);
    x *= taper * 0.52; z *= taper * 0.3;          // 납작한 물방울
    y *= 1;
    pos.setXYZ(i, x, y, z);
    const a = Math.atan2(z / 0.3, x / 0.52);
    const stripe = Math.abs(Math.sin(a * 3 + Math.sin(y * 4) * 0.25));
    c.copy(dark);
    if (stripe > 0.86) c.lerp(light, 0.85); else if (stripe > 0.72) c.copy(grey);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.rotateZ(Math.PI / 2);   // 긴 축 → X
  g.rotateX(Math.PI / 2);   // 얇은 축 → Y (눕혀 놓은 자세가 기본)
  g.computeVertexNormals();
  return g;
}

function milletGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  g.scale(1, 0.85, 0.95);
  return g;
}

function peanutGeometry() {
  // 껍질 벗긴 땅콩 반쪽: 한쪽이 납작한 타원체
  const g = new THREE.SphereGeometry(1, 18, 12);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y < -0.25) y = -0.25 + (y + 0.25) * 0.15;   // 아랫면 평평
    x *= 1.0 + 0.08 * Math.sin(z * 3);
    pos.setXYZ(i, x * 1.0, y * 0.62, z * 0.7);
  }
  g.computeVertexNormals();
  return g;
}


// 간단한 3D 값 노이즈 (울퉁불퉁한 견과 · 건포도 모양용)
function hash3(x, y, z) { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}

function pumpkinGeometry() {
  // 호박씨: 납작한 타원, 한쪽 끝이 뾰족, 가장자리가 살짝 두꺼움
  const g = new THREE.SphereGeometry(1, 22, 12);
  const pos = g.attributes.position, colors = new Float32Array(pos.count * 3);
  const green = new THREE.Color(0x4f6b34), rim = new THREE.Color(0x7d9450), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = (x + 1) / 2;
    const taper = 0.45 + 0.55 * Math.sin(Math.min(1, (1 - t) * 1.25 + 0.1) * Math.PI / 2);
    const edge = 1 - Math.abs(y);
    pos.setXYZ(i, x, y * 0.22 * (0.7 + 0.3 * edge), z * 0.58 * taper);
    c.copy(green).lerp(rim, Math.pow(Math.abs(z), 3) * 0.8);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function walnutGeometry() {
  // 호두 조각: 주름진 덩어리, 아랫면은 깨진 듯 평평
  const g = new THREE.IcosahedronGeometry(1, 4);
  const pos = g.attributes.position, colors = new Float32Array(pos.count * 3);
  const light = new THREE.Color(0xc79a62), dark = new THREE.Color(0x6e4423), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = noise3(x * 2.2 + 3, y * 2.2, z * 2.2) * 0.35 + noise3(x * 6, y * 6, z * 6) * 0.18;
    const groove = Math.abs(Math.sin(x * 5 + noise3(x * 3, y * 3, z * 3) * 4));
    const r = 0.75 + n - (1 - groove) * 0.12;
    x *= r; y *= r; z *= r;
    if (y < -0.2) y = -0.2 + (y + 0.2) * 0.1;
    pos.setXYZ(i, x * 1.15, y * 0.7, z * 0.85);
    c.copy(dark).lerp(light, Math.min(1, groove * 0.9 + n));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function almondGeometry() {
  // 아몬드: 물방울 모양, 결 따라 얕은 골
  const g = new THREE.SphereGeometry(1, 24, 14);
  const pos = g.attributes.position, colors = new Float32Array(pos.count * 3);
  const skin = new THREE.Color(0x9a5f36), dark = new THREE.Color(0x6f3f20), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = (x + 1) / 2;
    const taper = Math.pow(Math.sin(Math.min(1, (1 - t) * 1.1 + 0.05) * Math.PI / 2), 0.9) * 0.9 + 0.1;
    const vein = Math.sin(z * 22 + x * 3 + noise3(x * 4, y * 4, z * 4) * 3) * 0.02;
    pos.setXYZ(i, x, y * 0.36 * taper + vein, z * 0.6 * taper);
    c.copy(skin).lerp(dark, Math.max(0, vein * 30) + noise3(x * 8, y * 8, z * 8) * 0.3);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function raisinGeometry() {
  // 건포도: 쭈글쭈글한 납작 덩어리
  const g = new THREE.IcosahedronGeometry(1, 3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = 0.7 + noise3(x * 3 + 7, y * 3, z * 3) * 0.35 + noise3(x * 9, y * 9, z * 9) * 0.12;
    pos.setXYZ(i, x * r * 1.1, y * r * 0.55, z * r * 0.85);
  }
  g.computeVertexNormals();
  return g;
}

// tone: 떨어지는 소리 성격 — click(딱딱한 정도 0~1), pitch(배수), weight(무게감), soft(말랑함)
export const FEED_TYPES = [
  {
    id: 'sunflower', name: '해바라기씨', size: [0.0062, 0.0062, 0.0062], radius: 0.0019, rate: 26, max: 900,
    geometry: sunflowerGeometry, material: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }),
    colors: [0xffffff, 0xe8e4dc, 0xd0ccc4], label: { bg: '#c9a46a', ink: '#3a2a14', text: '해바라기씨' },
    tone: { click: 0.9, pitch: 1.15, weight: 0.8, soft: 0 },
  },
  {
    id: 'millet', name: '좁쌀', size: [0.0014, 0.0014, 0.0014], radius: 0.0012, rate: 110, max: 2600,
    geometry: milletGeometry, material: () => new THREE.MeshStandardMaterial({ roughness: 0.5 }),
    colors: [0xe9c35a, 0xf0cf6a, 0xd9ad45, 0xe4bb52, 0xc99a3a], label: { bg: '#e7d7a8', ink: '#5a4512', text: '좁쌀' },
    tone: { click: 1, pitch: 1.6, weight: 0.35, soft: 0 },
  },
  {
    id: 'peanut', name: '땅콩', size: [0.0058, 0.0058, 0.0058], radius: 0.0014, rate: 12, max: 420,
    geometry: peanutGeometry, material: () => new THREE.MeshStandardMaterial({ roughness: 0.62 }),
    colors: [0xe2c28f, 0xd9b47c, 0xb6714c, 0xc98a5e, 0xe9cf9f], label: { bg: '#a5643f', ink: '#fff3e2', text: '땅콩' },
    tone: { click: 0.7, pitch: 0.85, weight: 1.1, soft: 0.1 },
  },
  {
    id: 'pumpkin', name: '호박씨', size: [0.0068, 0.0068, 0.0068], radius: 0.0014, rate: 20, max: 700,
    geometry: pumpkinGeometry, material: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
    colors: [0xffffff, 0xe9efe0, 0xd6dccb], label: { bg: '#6f8a48', ink: '#f5f8ec', text: '호박씨' },
    tone: { click: 0.85, pitch: 1.05, weight: 0.85, soft: 0 },
  },
  {
    id: 'walnut', name: '호두', size: [0.0085, 0.0085, 0.0085], radius: 0.0034, rate: 8, max: 260,
    geometry: walnutGeometry, material: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
    colors: [0xffffff, 0xf0e6da, 0xe2d4c2], label: { bg: '#7b5330', ink: '#fbefe0', text: '호두' },
    tone: { click: 0.6, pitch: 0.7, weight: 1.4, soft: 0.15 },
  },
  {
    id: 'almond', name: '아몬드', size: [0.0105, 0.0105, 0.0105], radius: 0.0036, rate: 7, max: 240,
    geometry: almondGeometry, material: () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
    colors: [0xffffff, 0xf3e4d6, 0xe6d2bf], label: { bg: '#b07a4c', ink: '#fff6ea', text: '아몬드' },
    tone: { click: 0.75, pitch: 0.75, weight: 1.35, soft: 0 },
  },
  {
    id: 'raisin', name: '건포도', size: [0.0055, 0.0055, 0.0055], radius: 0.0026, rate: 12, max: 360,
    geometry: raisinGeometry, material: () => new THREE.MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.35, sheen: 0.3 }),
    colors: [0x3b1d24, 0x4a2430, 0x2e1720, 0x553028, 0x41231a], label: { bg: '#5a2c3a', ink: '#fbe9ee', text: '건포도' },
    tone: { click: 0.15, pitch: 0.6, weight: 0.9, soft: 1 },
  },
];

// ── 모이 봉지 (크라프트지) ──
function bagTexture(label, text = label.text, sub = '새 모이') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 384;
  const x = c.getContext('2d');
  x.fillStyle = '#b8936a'; x.fillRect(0, 0, 256, 384);
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '70,48,26' : '235,210,170'},${Math.random() * 0.12})`; x.fillRect(Math.random() * 256, Math.random() * 384, rand(1, 3), rand(1, 6)); }
  x.fillStyle = label.bg; x.fillRect(34, 150, 188, 120);
  x.fillStyle = label.ink; x.textAlign = 'center';
  let size = 30;
  do { x.font = `800 ${size}px "Apple SD Gothic Neo", sans-serif`; size -= 2; } while (x.measureText(text).width > 172 && size > 14);
  x.fillText(text, 128, 222);
  x.font = '600 14px sans-serif'; x.fillText(sub, 128, 250);
  x.strokeStyle = 'rgba(60,40,20,.35)'; x.lineWidth = 2; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(0, 30 + i * 6); x.lineTo(256, 30 + i * 6); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// 언어가 바뀌면 봉지 글자도 바꿈
export function relabelBag(bag, feed, text, sub) {
  const mesh = bag.children[0];
  mesh.material.map.dispose();
  mesh.material.map = bagTexture(feed.label, text, sub);
  mesh.material.needsUpdate = true;
}

export function makeBag(feed) {
  const g = new THREE.BoxGeometry(0.085, 0.13, 0.045, 6, 10, 4);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const top = (y + 0.065) / 0.13;
    // 위로 갈수록 오므라든 입구 + 구김
    const pinch = 1 - Math.max(0, top - 0.75) * 1.3;
    const crumple = 0.0018 * Math.sin(x * 160 + y * 90) * Math.sin(y * 120 + z * 70);
    pos.setXYZ(i, x * (1 + crumple * 10), y, z * pinch + crumple);
  }
  g.computeVertexNormals();
  g.translate(0, -0.065, 0); // 입구(윗면)가 원점 → 기울이면 입구에서 알갱이가 나옴
  const mat = new THREE.MeshStandardMaterial({ map: bagTexture(feed.label), roughness: 0.85 });
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = true;
  const bag = new THREE.Group(); bag.add(mesh); bag.visible = false; bag.scale.setScalar(0.85);
  return bag;
}

// ── 시뮬레이션 ──
export class FeedSystem {
  constructor(scene, { onImpact, onSplash } = {}) {
    this.scene = scene;
    this.dishes = [];
    this.onImpact = onImpact || (() => {});
    this.onSplash = onSplash || (() => {});
    this.water = null;
    this.pools = FEED_TYPES.map(type => {
      const mesh = new THREE.InstancedMesh(type.geometry(), type.material(), type.max);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      scene.add(mesh);
      return { type, mesh, grains: [], colors: type.colors.map(c => new THREE.Color(c)) };
    });
    this.byId = Object.fromEntries(this.pools.map(p => [p.type.id, p]));
    this.railGrains = [];
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.p = new THREE.Vector3();
    this.e = new THREE.Euler();
  }

  // (x,z)에서 가장 높은 면
  surface(x, z) {
    for (const d of this.dishes) { const s = d.surface(x, z); if (s) return { ...s, dish: d }; }
    if (x > RAIL.x0 && x < RAIL.x1 && z > RAIL.zBack && z < RAIL.zFront) return { y: RAIL.y, sound: 'rail', dish: null };
    return { y: 0, sound: 'floor', dish: null };
  }

  spawn(typeId, x, y, z) {
    const pool = this.byId[typeId];
    if (pool.grains.length >= pool.type.max) this.removeGrain(pool.grains.find(g => g.state === 'settled') || pool.grains[0]);
    const g = {
      type: pool.type, pool, x, y, z,
      vx: rand(-0.06, 0.06), vy: rand(-0.35, -0.15), vz: rand(-0.06, 0.06),
      state: 'air', dish: null, cell: -1, rest: 0,
      rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6.3), rand(0, 6.3), rand(0, 6.3))),
      spin: new THREE.Vector3(rand(-20, 20), rand(-20, 20), rand(-20, 20)),
      color: Math.floor(Math.random() * pool.colors.length), scale: rand(0.85, 1.15), idx: pool.grains.length,
    };
    pool.grains.push(g);
    return g;
  }

  removeGrain(g) {
    if (!g) return;
    if (g.dish) g.dish.removeGrain(g);
    if (g.state === 'rail') { const k = this.railGrains.indexOf(g); if (k >= 0) this.railGrains.splice(k, 1); }
    const list = g.pool.grains, last = list[list.length - 1];
    list[g.idx] = last; last.idx = g.idx; list.pop();
    g.state = 'gone';
  }

  // 그릇을 치우면 그 위 알갱이는 같이 사라짐
  clearDish(dish) { for (const g of dish.allGrains()) this.removeGrain(g); }

  settle(g, surf) {
    g.vx = g.vy = g.vz = 0;
    // 눕힌 자세: 무작위 방향으로 평평하게
    g.rot.setFromEuler(this.e.set(rand(-0.15, 0.15), rand(0, Math.PI * 2), rand(-0.15, 0.15)));
    if (surf.dish && surf.dish.addGrain(g)) g.state = 'settled';
    else if (surf.sound === 'rail') { g.state = 'rail'; this.railGrains.push(g); }
    else g.state = 'floor';
  }

  update(dt) {
    const h = 0.0035;
    for (const pool of this.pools) {
      const r = pool.type.radius;
      for (let i = pool.grains.length - 1; i >= 0; i--) {
        const g = pool.grains[i];
        if (g.state === 'settled' || g.state === 'rail') continue;
        if (g.state === 'floor') { g.rest += dt; if (g.rest > 1.5) this.removeGrain(g); continue; }
        const steps = 3, sdt = dt / steps;
        for (let s = 0; s < steps && g.state === 'air'; s++) {
          g.vy -= G * sdt;
          const prevY = g.y;
          g.x += g.vx * sdt; g.y += g.vy * sdt; g.z += g.vz * sdt;
          // 물에 빠지면 '퐁' 하고 천천히 가라앉음
          if (this.water && !g.wet) {
            for (const d of this.dishes) {
              const wy = this.water.surfaceAt(d, g.x, g.z);
              if (wy !== null && prevY > wy && g.y <= wy) {
                g.wet = true; this.onSplash(d, g); g.vy *= 0.18; g.vx *= 0.4; g.vz *= 0.4; break;
              }
            }
          }
          if (g.wet) g.vy = Math.max(g.vy, -0.12);
          const surf = this.surface(g.x, g.z);
          if (g.y - r > surf.y) continue;
          // 경사 (유한차분)
          const sx = (this.surface(g.x + h, g.z).y - this.surface(g.x - h, g.z).y) / (2 * h);
          const sz = (this.surface(g.x, g.z + h).y - this.surface(g.x, g.z - h).y) / (2 * h);
          const steep = Math.hypot(sx, sz);
          const below = surf.y - (g.y - r);
          // 가파른 벽 옆면에 깊이 박혔으면 (벽을 뚫고 온 경우) 벽 밖으로 밀어냄
          if (below > 0.02 && steep > 3) { g.x -= sx / steep * 0.004; g.z -= sz / steep * 0.004; g.vx *= -0.3; g.vz *= -0.3; continue; }
          g.y = surf.y + r;
          if (g.vy < -0.35) {
            this.onImpact(surf.sound, Math.min(1, -g.vy / 3), g.x, g.y, g.z, pool.type.tone);
            g.vy = -g.vy * rand(0.12, 0.3);
            g.vx = g.vx * 0.5 + rand(-0.12, 0.12) - sx * 0.2; g.vz = g.vz * 0.5 + rand(-0.12, 0.12) - sz * 0.2;
            g.spin.multiplyScalar(0.6);
          } else {
            g.vy = 0;
            // 경사를 따라 미끄러짐 + 마찰
            const slide = steep > 0.45 ? 1 : 0.15;
            g.vx += -sx / (1 + steep * steep) * G * slide * sdt;
            g.vz += -sz / (1 + steep * steep) * G * slide * sdt;
            const f = Math.exp(-7 * sdt); g.vx *= f; g.vz *= f;
            g.spin.multiplyScalar(Math.exp(-10 * sdt));
            g.rest += sdt;
            if (Math.hypot(g.vx, g.vz) < 0.03 && (steep < 0.6 || g.rest > 0.8)) { this.settle(g, surf); break; }
          }
        }
        if (g.state === 'air') {
          const w = g.spin.length();
          if (w > 0.01) { this.q.setFromAxisAngle(this.s.copy(g.spin).divideScalar(w), w * dt); g.rot.premultiply(this.q); }
          if (g.y < -0.5) this.removeGrain(g);
        }
      }
    }
    this.draw();
  }

  draw() {
    for (const pool of this.pools) {
      const { mesh, grains, type } = pool;
      const [sx, sy, sz] = type.size;
      for (let i = 0; i < grains.length; i++) {
        const g = grains[i];
        this.s.set(sx * g.scale, sy * g.scale, sz * g.scale);
        this.m.compose(this.p.set(g.x, g.y, g.z), g.rot, this.s);
        mesh.setMatrixAt(i, this.m);
        mesh.setColorAt(i, pool.colors[g.color]);
      }
      mesh.count = grains.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // 새가 먹을 수 있는 알갱이 (그릇 + 난간에 흘린 것)
  totalFood() {
    let n = this.railGrains.length;
    for (const d of this.dishes) n += d.count;
    return n;
  }

  eat(g) { this.removeGrain(g); }
}
