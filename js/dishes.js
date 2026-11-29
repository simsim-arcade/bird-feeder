// 난간과 그릇. 그릇마다 안쪽 면 높이(반지름별)를 구해 두고, 모이가 닿는 면 계산에 쓴다.
import * as THREE from 'three';

// 난간 윗판: 카메라(0, EYE, 0)에서 정면(-Z)으로 약 0.5~0.75m
export const RAIL = { y: 1.0, zFront: -0.48, zBack: -0.76, x0: -2.4, x1: 2.4 };
RAIL.zMid = (RAIL.zFront + RAIL.zBack) / 2;
RAIL.depth = RAIL.zFront - RAIL.zBack;

const lathe = (points, segments = 72) => {
  const geometry = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
  geometry.computeVertexNormals();
  return geometry;
};

// 매끈한 프로파일: 몇 개의 조절점을 Catmull-Rom 으로 이어 촘촘한 점 목록으로
const smooth = (points, perSegment = 6) => {
  const curve = new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y)));
  return curve.getPoints(points.length * perSegment).map(p => [Math.max(0, p.x), p.y]);
};

export const DISH_TYPES = [
  {
    id: 'plastic', name: '플라스틱 통', sound: 'plastic',
    build() {
      // 반찬통 같은 얇은 반투명 통 (벽 두께 약 1mm)
      const outer = smooth([[0, 0], [0.041, 0], [0.0455, 0.003], [0.05, 0.026], [0.0545, 0.049], [0.0585, 0.0512], [0.0588, 0.0545]], 5);
      const inner = smooth([[0.0572, 0.0548], [0.0535, 0.0505], [0.0492, 0.026], [0.0447, 0.0034], [0.04, 0.0013], [0, 0.0013]], 5);
      const geometry = lathe([...outer, ...inner]);
      const material = new THREE.MeshPhysicalMaterial({
        color: 0xf3f1ec, roughness: 0.36, transmission: 0.62, thickness: 0.0015, ior: 1.46,
        side: THREE.DoubleSide, specularIntensity: 0.6,
      });
      return new THREE.Mesh(geometry, material);
    },
  },
  {
    id: 'glass', name: '유리 접시', sound: 'glass',
    build() {
      const outer = smooth([[0, 0], [0.05, 0], [0.056, 0.0025], [0.07, 0.011], [0.0815, 0.0225], [0.0862, 0.028], [0.0866, 0.0305]], 5);
      const inner = smooth([[0.0838, 0.0312], [0.0795, 0.026], [0.0675, 0.016], [0.052, 0.0082], [0.03, 0.0068], [0, 0.0066]], 5);
      const geometry = lathe([...outer, ...inner]);
      const material = new THREE.MeshPhysicalMaterial({
        color: 0xffffff, roughness: 0.03, transmission: 1, thickness: 0.006, ior: 1.52,
        attenuationColor: new THREE.Color(0xcfeadc), attenuationDistance: 0.09,
        specularIntensity: 1, envMapIntensity: 1.3, side: THREE.DoubleSide,
      });
      return new THREE.Mesh(geometry, material);
    },
  },
  {
    id: 'ceramic', name: '사기 종지', sound: 'ceramic',
    build() {
      const outer = smooth([[0, 0.002], [0.026, 0.002], [0.029, 0], [0.032, 0.0015], [0.033, 0.007], [0.044, 0.013], [0.0565, 0.026], [0.0625, 0.0355], [0.0632, 0.038]], 5);
      const inner = smooth([[0.0605, 0.0385], [0.0585, 0.0345], [0.0515, 0.0255], [0.04, 0.0165], [0.024, 0.0118], [0, 0.011]], 5);
      const geometry = lathe([...outer, ...inner]);
      // 흰 유약 + 입구 쪽 남색 띠 한 줄, 굽은 유약 없는 흙색
      const pos = geometry.attributes.position, colors = new Float32Array(pos.count * 3);
      const glaze = new THREE.Color(0xf1efe8), cobalt = new THREE.Color(0x27407a), clay = new THREE.Color(0xb59a7c), c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i), r = Math.hypot(pos.getX(i), pos.getZ(i));
        c.copy(glaze);
        if (y > 0.0305 && y < 0.0335 && r > 0.055) c.copy(cobalt);
        if (y < 0.0035 && r > 0.024) c.copy(clay);
        colors.set([c.r, c.g, c.b], i * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 });
      return new THREE.Mesh(geometry, material);
    },
  },
  { id: 'woodbowl', name: '나무 그릇', sound: 'wood', model: 'wooden_bowl_02', scale: 1 },
  { id: 'woodplate', name: '나무 접시', sound: 'wood', model: 'carved_wooden_plate', scale: 0.78 },
];

// 모델을 바닥 중앙이 원점이 되도록 정리
export function prepareModel(gltfScene, scale = 1) {
  const root = new THREE.Group();
  const inner = gltfScene.clone(true);
  inner.scale.setScalar(scale);
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const center = box.getCenter(new THREE.Vector3());
  inner.position.set(-center.x, -box.min.y, -center.z);
  root.add(inner);
  return root;
}

// 반지름별 윗면 높이. 오목한 그릇은 각 반지름에서 가장 높은 점이 안쪽 면(또는 테두리)이다.
const BINS = 48;
export function computeProfile(object) {
  object.updateMatrixWorld(true);
  let R = 0;
  const pts = [];
  const v = new THREE.Vector3();
  object.traverse(o => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      const r = Math.hypot(v.x, v.z);
      pts.push(r, v.y); if (r > R) R = r;
    }
  });
  const top = new Float32Array(BINS + 1).fill(-1);
  for (let i = 0; i < pts.length; i += 2) {
    const b = Math.min(BINS, Math.round(pts[i] / R * BINS));
    if (pts[i + 1] > top[b]) top[b] = pts[i + 1];
  }
  // 비어 있는 칸은 이웃으로 채움
  for (let b = 0; b <= BINS; b++) if (top[b] < 0) top[b] = b > 0 ? top[b - 1] : 0;
  let rimY = 0, rimR = 0;
  for (let b = 0; b <= BINS; b++) if (top[b] > rimY) { rimY = top[b]; rimR = b / BINS * R; }
  return {
    R, rimR, rimY, top,
    at(r) {
      if (r >= R) return -1;
      const f = r / R * BINS, b = Math.floor(f), t = f - b;
      return top[b] * (1 - t) + top[Math.min(BINS, b + 1)] * t;
    },
  };
}

// 그릇 위 모이 더미: 격자 칸마다 쌓인 높이와 그 칸의 알갱이 목록
const GRID = 18;
export class Dish {
  constructor(type, object, profile) {
    this.type = type; this.object = object; this.profile = profile;
    this.R = profile.R; this.sound = type.sound;
    this.cell = (2 * this.R) / GRID;
    this.heapTop = new Float32Array(GRID * GRID).fill(-1);
    this.cells = Array.from({ length: GRID * GRID }, () => []);
    this.x = 0; this.z = 0; this.y = RAIL.y;
    object.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  setPosition(x, z) { this.x = x; this.z = z; this.object.position.set(x, this.y, z); }
  get deep() { return this.profile.rimY - this.profile.at(0) > 0.03; }

  cellIndex(x, z) {
    const i = Math.floor((x - this.x + this.R) / this.cell), j = Math.floor((z - this.z + this.R) / this.cell);
    if (i < 0 || j < 0 || i >= GRID || j >= GRID) return -1;
    return j * GRID + i;
  }

  // (x,z)에서 윗면 높이(월드). 그릇 밖이면 null
  surface(x, z) {
    const r = Math.hypot(x - this.x, z - this.z);
    if (r >= this.R) return null;
    const base = this.y + this.profile.at(r);
    const c = this.cellIndex(x, z);
    const heap = c >= 0 ? this.heapTop[c] : -1;
    return heap > base ? { y: heap, sound: 'grain' } : { y: base, sound: this.sound };
  }

  addGrain(grain) {
    const c = this.cellIndex(grain.x, grain.z);
    if (c < 0) return false;
    this.cells[c].push(grain); grain.cell = c; grain.dish = this;
    this.heapTop[c] = Math.max(this.heapTop[c], grain.y + grain.type.radius * 0.9);
    return true;
  }

  removeGrain(grain) {
    const list = this.cells[grain.cell];
    const k = list.indexOf(grain);
    if (k >= 0) list.splice(k, 1);
    let top = -1;
    for (const g of list) top = Math.max(top, g.y + g.type.radius * 0.9);
    this.heapTop[grain.cell] = top;
    grain.dish = null;
  }

  // 그 자리의 실제 그릇 윗면 높이 (울퉁불퉁한 테두리용): 위에서 아래로 광선을 쏴서 잼
  topAt(x, z) {
    const ray = Dish.ray || (Dish.ray = new THREE.Raycaster());
    ray.set(new THREE.Vector3(x, this.y + 0.5, z), new THREE.Vector3(0, -1, 0));
    this.object.updateMatrixWorld(true);
    const hits = ray.intersectObject(this.object, true).filter(h => h.object.visible && h.object.geometry.type !== 'CircleGeometry');
    return hits.length ? hits[0].point.y : null;
  }

  // 테두리 위 서는 자리: 방향(ux,uz) 쪽 테두리에서 가장 높은 곳
  rimPoint(ux, uz) {
    let best = null;
    for (const k of [-0.006, -0.003, 0, 0.003]) {
      const r = this.profile.rimR + k, x = this.x + ux * r, z = this.z + uz * r, y = this.topAt(x, z);
      if (y !== null && (!best || y > best.y)) best = new THREE.Vector3(x, y, z);
    }
    return best || new THREE.Vector3(this.x + ux * this.profile.rimR, this.y + this.profile.rimY, this.z + uz * this.profile.rimR);
  }

  get count() { let n = 0; for (const l of this.cells) n += l.length; return n; }

  // 가장 위에 있는 알갱이 (가까운 칸 우선)
  topGrainNear(x, z, maxDist = 1) {
    let best = null, bestScore = Infinity;
    for (const list of this.cells) {
      if (!list.length) continue;
      let top = list[0];
      for (const g of list) if (g.y > top.y) top = g;
      const d = Math.hypot(top.x - x, top.z - z);
      if (d > maxDist) continue;
      const score = d - top.y * 0.5;
      if (score < bestScore) { bestScore = score; best = top; }
    }
    return best;
  }

  allGrains() { return this.cells.flat(); }
}
