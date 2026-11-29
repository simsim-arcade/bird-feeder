// 물: 주전자로 그릇에 부으면 물높이가 오르고, 잔물결이 생기고, 새가 와서 마신다.
import * as THREE from 'three';
import { RAIL } from './dishes.js';

const rand = (a, b) => a + Math.random() * (b - a);
export const POUR_RATE = 3.2e-5;  // 초당 물의 양 (m³) ≈ 32ml
export const SIP = 1.2e-6;        // 한 모금

// 잔물결 노멀맵 (캔버스로 만든 물결 무늬)
function rippleNormal() {
  const size = 256, c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'), img = x.createImageData(size, size);
  const h = (i, j) => {
    const u = i / size * Math.PI * 2, v = j / size * Math.PI * 2;
    return Math.sin(u * 3 + Math.sin(v * 2) * 1.3) * 0.5 + Math.sin(v * 5 + u * 2) * 0.3 + Math.sin((u - v) * 7) * 0.15;
  };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const dx = h(i + 1, j) - h(i - 1, j), dy = h(i, j + 1) - h(i, j - 1);
    const k = (j * size + i) * 4;
    img.data[k] = 128 + dx * 60; img.data[k + 1] = 128 + dy * 60; img.data[k + 2] = 255; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// 그릇 안쪽 모양으로 높이 → (반지름, 부피) 표 만들기
function buildLevels(profile) {
  const floor = profile.at(0), top = profile.rimY - 0.002, N = 48;
  const rows = [];
  let vol = 0, prevR = 0;
  for (let k = 0; k <= N; k++) {
    const y = floor + (top - floor) * k / N;
    let r = 0;
    for (let s = 0; s <= 200; s++) { const rr = profile.rimR * s / 200; if (profile.at(rr) > y) break; r = rr; }
    if (k > 0) vol += Math.PI * ((r + prevR) / 2) ** 2 * ((top - floor) / N);
    rows.push({ y, r, vol }); prevR = r;
  }
  return rows;
}

export class WaterSystem {
  constructor(scene, feed) {
    this.scene = scene; this.feed = feed;
    this.normal = rippleNormal();
    this.time = 0;
    // 튀는 물방울 (목욕 · 첨벙)
    this.drops = [];
    this.dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshPhysicalMaterial({ color: 0xf4fbfb, roughness: 0.05, transmission: 0.7, transparent: true, opacity: 0.75, ior: 1.33 }), 260);
    this.dropMesh.count = 0; this.dropMesh.frustumCulled = false;
    scene.add(this.dropMesh);
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.sv = new THREE.Vector3();
  }

  // 물방울 튀기기: 사방으로 작은 포물선
  splash(x, y, z, n = 12, power = 1) {
    for (let i = 0; i < n && this.drops.length < 260; i++) {
      const a = Math.random() * Math.PI * 2, sp = rand(0.25, 0.75) * power;
      this.drops.push({ x, y: y + 0.005, z, vx: Math.cos(a) * sp, vy: rand(0.6, 1.4) * power, vz: Math.sin(a) * sp, life: rand(0.35, 0.7), age: 0, r: rand(0.0012, 0.0028) });
    }
  }

  // 그릇마다 물 상태 붙이기 (그릇을 놓을 때 호출)
  attach(dish) {
    const material = new THREE.MeshPhysicalMaterial({
      color: 0xe3f1ee, roughness: 0.03, transmission: 0.96, thickness: 0.025, ior: 1.333,
      attenuationColor: new THREE.Color(0x8fbfb4), attenuationDistance: 0.05, clearcoat: 1, clearcoatRoughness: 0.02,
      normalMap: this.normal.clone(), normalScale: new THREE.Vector2(0.06, 0.06), envMapIntensity: 1.6,
      transparent: true, opacity: 1, specularIntensity: 1,
    });
    material.normalMap.repeat.set(2, 2);
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 64), material);
    mesh.rotation.x = -Math.PI / 2; mesh.visible = false; mesh.receiveShadow = true;
    dish.object.add(mesh);
    dish.water = { volume: 0, levels: buildLevels(dish.profile), mesh, ripple: 0, y: 0, r: 0 };
    dish.water.max = dish.water.levels[dish.water.levels.length - 1].vol;
  }

  detach(dish) { dish.water = null; }

  // 물 높이(그릇 기준) · 수면 반지름
  level(dish) {
    const w = dish.water, rows = w.levels;
    if (w.volume <= 0) return { y: rows[0].y, r: 0 };
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].vol >= w.volume) {
        const a = rows[i - 1], b = rows[i], t = (w.volume - a.vol) / Math.max(1e-12, b.vol - a.vol);
        return { y: a.y + (b.y - a.y) * t, r: a.r + (b.r - a.r) * t };
      }
    }
    const last = rows[rows.length - 1];
    return { y: last.y, r: last.r };
  }

  // 0~1 얼마나 찼나 (붓는 소리 높이에 씀)
  fill(dish) { return dish.water ? dish.water.volume / dish.water.max : 0; }

  add(dish, volume) {
    const w = dish.water;
    w.volume = Math.max(0, Math.min(w.max, w.volume + volume));
    w.ripple = Math.min(1, w.ripple + (volume > 0 ? 0.08 : 0.5));
  }

  disturb(dish, amount = 0.6) { if (dish.water) dish.water.ripple = Math.min(1, dish.water.ripple + amount); }

  // 월드 좌표의 수면 높이 (그 위치에 물이 없으면 null)
  surfaceAt(dish, x, z) {
    const w = dish.water;
    if (!w || w.volume <= 0) return null;
    if (Math.hypot(x - dish.x, z - dish.z) > w.r) return null;
    return dish.y + w.y;
  }

  update(dt) {
    this.time += dt;
    let n = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt; d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.age > d.life || d.y < 0) { this.drops.splice(i, 1); continue; }
      const k = d.r * (1 - d.age / d.life * 0.6);
      this.m4.compose(this.v.set(d.x, d.y, d.z), this.q, this.sv.set(k, k * 1.25, k));
      this.dropMesh.setMatrixAt(n++, this.m4);
    }
    this.dropMesh.count = n; this.dropMesh.instanceMatrix.needsUpdate = true;
    for (const d of this.feed.dishes) {
      const w = d.water;
      if (!w) continue;
      const { y, r } = this.level(d);
      w.y = y; w.r = r;
      w.mesh.visible = w.volume > 2e-7 && r > 0.004;
      if (!w.mesh.visible) continue;
      w.mesh.position.y = y + 0.0004;
      w.mesh.scale.setScalar(r * 0.995);
      w.ripple *= Math.exp(-dt * 1.4);
      const m = w.mesh.material, s = 0.04 + w.ripple * 0.9;
      m.normalScale.set(s, s);
      m.normalMap.offset.set(Math.sin(this.time * 0.13) * 0.2 + this.time * 0.02, this.time * (0.015 + w.ripple * 0.3));
      m.normalMap.rotation = w.ripple * Math.sin(this.time * 9) * 0.05;
    }
  }
}

// 주전자에서 떨어지는 물줄기
export function makeStream() {
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 12, 8, true);
  geometry.translate(0, -0.5, 0); // 위끝이 원점
  const material = new THREE.MeshPhysicalMaterial({ color: 0xf2fbfa, roughness: 0.05, transmission: 1, thickness: 0.004, ior: 1.333, transparent: true, opacity: 0.85 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.visible = false;
  const base = geometry.attributes.position.array.slice();
  mesh.userData.wobble = time => {
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = base[i * 3 + 1];
      const k = 1 + Math.sin(time * 40 + y * 30) * 0.18 * -y; // 아래로 갈수록 출렁
      pos.setX(i, base[i * 3] * k * (1 + y * 0.35)); pos.setZ(i, base[i * 3 + 2] * k * (1 + y * 0.35));
    }
    pos.needsUpdate = true;
  };
  return mesh;
}

export function waterTargetHeight(feed, water, x, z) {
  for (const d of feed.dishes) {
    if (Math.hypot(d.x - x, d.z - z) < d.profile.rimR) {
      const s = water.surfaceAt(d, x, z);
      return { dish: d, y: s ?? d.y + d.profile.at(Math.hypot(d.x - x, d.z - z)) };
    }
  }
  const onRail = x > RAIL.x0 && x < RAIL.x1 && z > RAIL.zBack && z < RAIL.zFront;
  return { dish: null, y: onRail ? RAIL.y : 0 };
}

export { rand };
