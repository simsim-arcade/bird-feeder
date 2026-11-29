// 새: 숲에서 날아와 난간에 앉고 → 두리번 → 콩콩 뛰어 그릇으로 → 쪼아 먹고 → 날아감.
// 갑자기 움직이면 놀라서 날아간다.
import * as THREE from 'three';
import { clone as cloneSkinned } from '../vendor/utils/SkeletonUtils.js';
import { RAIL } from './dishes.js';
import { SIP } from './water.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const _q = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion();
// 뼈를 월드 축 기준으로 회전 (부모 회전과 상관없이)
function rotateBoneWorld(bone, axis, angle) {
  _q.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(_wq);
  bone.parent.getWorldQuaternion(_pq);
  bone.quaternion.copy(_pq.invert().multiply(_wq.premultiply(_q)));
  bone.updateMatrixWorld(true);
}
const norm = n => n.replace(/[^A-Za-z0-9]/g, '');
function findBone(root, prefix) { let f = null; const k = norm(prefix); root.traverse(o => { if (!f && o.isBone && norm(o.name).startsWith(k)) f = o; }); return f; }
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

// 모델 파일이 있는 종만 등장. length = 부리~꼬리 길이(m), clips = 동작 이름
// 동작이 없는 부분(먹기·날갯짓)은 뼈를 코드로 움직여 채운다 (peckBones · wingBones)
export const SPECIES = [
  {
    id: 'robin_b', name: '울새', file: 'assets/birds/robin_b.glb', length: 0.14, voice: 'robin', weight: 3,
    beak: 'Beak_012',
    clips: { idle: 'Robin_Bird_Idle', idle2: 'Robin_Bird_Idle2', eat: 'Robin_Bird_Eat', eat2: 'Robin_Bird_Eat2', eat3: 'Robin_Bird_Eat3', hop: 'Robin_Bird_Walk', fly: 'Robin_Bird_Fly', call: 'Robin_Bird_Call' },
  },
  {
    id: 'bluebird', name: '파랑새', file: 'assets/birds/bluebird.glb', length: 0.16, voice: 'tit', weight: 2,
    beak: 'HeadEnd_M',
    clips: { idle: 'Animation' },
    peckBones: [['Chest_M', 0.3], ['Neck_M', 0.55], ['Head_M', 0.35]],
    wingBones: ['Scapula_L', 'Scapula_R'],
  },
];

// ── 모델이 하나도 없을 때 쓰는 임시 새 (동작 확인용) ──
function placeholderBird() {
  const root = new THREE.Group();
  const brown = new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.8 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xd9884a, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222018, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), brown); body.scale.set(0.85, 0.8, 1.25); body.position.set(0, 0.045, 0);
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), belly); chest.position.set(0, 0.04, 0.02);
  const neck = new THREE.Group(); neck.position.set(0, 0.07, 0.03);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), brown); head.position.set(0, 0.012, 0.012);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.006, 0.018, 8), dark); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.008, 0.038);
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), dark); eyeL.position.set(0.016, 0.018, 0.024);
  const eyeR = eyeL.clone(); eyeR.position.x = -0.016;
  neck.add(head, beak, eyeL, eyeR);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.05), brown); tail.position.set(0, 0.05, -0.055); tail.rotation.x = -0.3;
  const wingGeo = new THREE.SphereGeometry(0.03, 12, 8); wingGeo.scale(0.25, 0.6, 1.3);
  const wingL = new THREE.Group(), wingR = new THREE.Group();
  wingL.position.set(0.028, 0.06, 0); wingR.position.set(-0.028, 0.06, 0);
  const wl = new THREE.Mesh(wingGeo, brown); wl.position.set(0.004, -0.01, -0.01); wingL.add(wl);
  const wr = wl.clone(); wr.position.x = -0.004; wingR.add(wr);
  const legGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 0.022, 5);
  const legL = new THREE.Mesh(legGeo, dark); legL.position.set(0.01, 0.011, 0.005);
  const legR = legL.clone(); legR.position.x = -0.01;
  root.add(body, chest, neck, tail, wingL, wingR, legL, legR);
  root.userData.parts = { neck, wingL, wingR };
  return root;
}

class Bird {
  constructor(manager, species, template) {
    this.m = manager; this.species = species;
    this.root = new THREE.Group();
    this.procedural = !template;
    this.model = template ? cloneSkinned(template.scene) : placeholderBird();
    if (template) {
      this.model.scale.setScalar(template.scale);
      this.model.position.copy(template.offset);
      this.model.rotation.y = species.yaw || 0;
    }
    this.model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    // 몸 기울이기(깊은 곳을 쪼을 때)용: 발을 중심으로 앞으로 숙임
    this.tilt = new THREE.Group(); this.tilt.add(this.model); this.root.add(this.tilt);
    this.lean = 0; this.leanT = 0;
    this.reach = template ? template.reach : { fwd: 0.06, y: 0.01, frac: 0.5 };
    this.actions = {};
    if (template) {
      this.mixer = new THREE.AnimationMixer(this.model);
      for (const [key, clip] of Object.entries(template.clips)) this.actions[key] = this.mixer.clipAction(clip);
    }
    this.current = null;
    this.size = species.length / 0.14;
    this.peckBones = []; this.wingBones = [];
    if (template) {
      // 불러올 때 이름의 점(.) 등이 지워지므로 영문·숫자만 비교
      const find = prefix => findBone(this.model, prefix);
      for (const [name, amount] of species.peckBones || []) { const bone = find(name); if (bone) this.peckBones.push([bone, amount]); }
      for (const name of species.wingBones || []) { const bone = find(name); if (bone) this.wingBones.push(bone); }
    }
    this.peck = 0; this.peckPhase = 0; this.flapPhase = 0;
    // 덧입힌 회전이 쌓이지 않게 기본 자세를 기억했다가 매 프레임 되돌림
    this.boneBase = [...this.peckBones.map(([bone]) => bone), ...this.wingBones].map(bone => [bone, bone.quaternion.clone()]);
    this.state = 'fly_in'; this.t = 0; this.timer = 0;
    this.heading = 0; this.appetite = Math.round(rand(8, 22)) * (species.big ? 2 : 1);
    this.eaten = 0; this.anim = { flap: 0, peck: 0, look: 0, lookTarget: 0 };
    this.pos = new THREE.Vector3();
  }

  play(name, { loop = true, fade = 0.2, speed = 1 } = {}) {
    if (this.procedural) { this.current = name; return 0.45; }
    this.mode = name;
    if (name.startsWith('eat') && !this.actions[name]) { this.playClip(this.actions.idle, loop, fade, speed); return 0.5; }
    return this.playClip(this.actions[name] || this.actions.idle, loop, fade, speed);
  }

  playClip(action, loop, fade, speed) {
    if (!action) return 0.5;
    if (this.current === action) return action.getClip().duration / speed;
    action.reset();
    action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !loop;
    action.timeScale = speed;
    action.play();
    if (this.current) this.current.crossFadeTo(action, fade, false);
    this.current = action;
    return action.getClip().duration / speed;
  }

  has(name) { return this.procedural || !!this.actions[name]; }
  canEat() { return this.procedural || !!this.actions.eat || this.peckBones.length > 0; }

  // 3차 베지어 비행 경로
  setPath(p0, p3, up, duration) {
    const dir = p3.clone().sub(p0);
    this.path = [p0.clone(), p0.clone().add(dir.clone().multiplyScalar(0.35)).add(new THREE.Vector3(0, up, 0)),
      p3.clone().add(new THREE.Vector3(-dir.x * 0.12, Math.max(0.15, up * 0.4), -dir.z * 0.12)), p3.clone()];
    this.t = 0; this.duration = duration;
  }

  pathAt(t, out) {
    const [a, b, c, d] = this.path, u = 1 - t;
    return out.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
  }
}

export class BirdManager {
  constructor(scene, feed, audio, camera) {
    this.scene = scene; this.feed = feed; this.audio = audio; this.camera = camera;
    this.templates = []; this.birds = [];
    this.arrival = rand(5, 9); this.hadFood = false;
    this.enabled = false;   // 준비 완료를 눌러야 새가 옴
    this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3(); this.axisX = new THREE.Vector3(); this.axisZ = new THREE.Vector3();
  }

  // gltf 결과를 새 템플릿으로 (크기 맞춤 + 동작 이름 찾기)
  addTemplate(species, gltf) {
    const scene = gltf.scene;
    // 받침 · 그림자 판 같은 군더더기 메시 제거 (새 몸은 스킨 메시)
    const junk = [];
    scene.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) junk.push(o); });
    junk.forEach(o => o.parent.remove(o));
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const scale = species.length / size.z;
    const clips = {};
    for (const [key, name] of Object.entries(species.clips || {})) {
      const clip = gltf.animations.find(c => c.name === name);
      if (clip) clips[key] = clip;
    }
    if (!clips.idle && gltf.animations.length) clips.idle = gltf.animations[0];
    const center = box.getCenter(new THREE.Vector3());
    const offset = new THREE.Vector3(-center.x * scale, -box.min.y * scale, -center.z * scale);
    const template = { species, scene, scale, clips, offset };
    template.reach = this.measureReach(template);
    this.templates.push(template);
  }

  // 쪼는 동작에서 부리 끝이 가장 낮게 내려가는 지점 (발 기준 앞쪽 거리 · 높이) 과 그 시점
  measureReach(t) {
    const model = cloneSkinned(t.scene);
    model.scale.setScalar(t.scale); model.position.copy(t.offset);
    const root = new THREE.Group(); root.add(model);
    const beak = findBone(model, t.species.beak || 'Beak');
    const fallback = { fwd: t.species.length * 0.45, y: 0.008, frac: 0.5 };
    if (!beak) return fallback;
    // 부리 뼈의 가장 끝 자식
    let tip = beak, depth = 0;
    beak.traverse(o => { let d = 0, p = o; while (p && p !== beak) { d++; p = p.parent; } if (o.isBone && d > depth) { depth = d; tip = o; } });
    const mixer = new THREE.AnimationMixer(model);
    const clip = t.clips.eat || t.clips.idle;
    const speed = t.species.eatSpeed || 1;
    mixer.clipAction(clip).play();
    const bones = (t.species.peckBones || []).map(([n, a]) => [findBone(model, n), a]).filter(([b]) => b);
    const v = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
    let best = null;
    const N = 48;
    for (let i = 0; i <= N; i++) {
      mixer.setTime(clip.duration * i / N);
      root.updateMatrixWorld(true);
      if (!t.clips.eat) for (const [bone, a] of bones) rotateBoneWorld(bone, X, a);
      tip.getWorldPosition(v);
      if (!best || v.y < best.y) best = { fwd: v.z, y: v.y, frac: i / N };
    }
    if (!t.clips.eat) best.frac = 0.32;            // 코드로 쪼는 경우: 0.5초 중 가장 숙인 때
    best.len = t.clips.eat ? clip.duration / speed : 0.5;
    best.fwd = Math.max(0.025, best.fwd + 0.004); // 부리 끝 약간 더
    return best;
  }

  get count() { return this.birds.length; }

  // 준비 완료 ↔ 다시 준비
  setActive(on) {
    this.enabled = on;
    if (on) { this.arrival = rand(2.5, 5); this.hadFood = true; }
    else for (const b of this.birds) if (b.state !== 'fly_out') this.flyAway(b, false);
  }

  // 착지할 자리: 먹이 있는 그릇 옆 난간
  landingSpot(size) {
    const dishes = this.feed.dishes.filter(d => d.count > 0);
    const target = dishes.length ? pick(dishes) : null;
    for (let tries = 0; tries < 12; tries++) {
      let x;
      if (target) x = target.x + (Math.random() < 0.5 ? -1 : 1) * (target.R + rand(0.04, 0.14) * size);
      else if (this.feed.railGrains.length) x = pick(this.feed.railGrains).x + rand(-0.1, 0.1);
      else x = rand(-1, 1);
      const z = rand(RAIL.zBack + 0.05, RAIL.zFront - 0.05);
      const s = this.feed.surface(x, z);
      if (s.dish || s.sound === 'floor') continue;
      if (this.birds.some(b => Math.hypot(b.pos.x - x, b.pos.z - z) < 0.12 * Math.max(size, b.size))) continue;
      return new THREE.Vector3(x, RAIL.y, z);
    }
    return null;
  }

  spawn() {
    const available = this.templates.length ? this.templates : [null];
    const weights = available.map(t => (t ? t.species.weight : 1));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0), template = available[0];
    for (let i = 0; i < available.length; i++) { r -= weights[i]; if (r <= 0) { template = available[i]; break; } }
    const species = template ? template.species : { id: 'placeholder', length: 0.14, voice: 'robin', weight: 1 };
    const bird = new Bird(this, species, template);
    const land = this.landingSpot(bird.size);
    if (!land) return;
    const start = new THREE.Vector3(rand(-9, 9), RAIL.y + rand(-1, 4), rand(-26, -14));
    bird.setPath(start, land, rand(0.8, 2.2), start.distanceTo(land) / rand(5.5, 7.5));
    bird.pos.copy(start);
    bird.play('fly', { speed: 1 });
    this.scene.add(bird.root);
    this.birds.push(bird);
  }

  // 갑자기 움직이면 놀람. point 주변(radius)만, 없으면 전부
  startle(point = null, radius = 0.15, chance = 1) {
    for (const b of this.birds) {
      if (b.state === 'fly_out' || b.state === 'fly_in') continue;
      if (point && b.pos.distanceTo(point) > radius * b.size) continue;
      if (Math.random() < chance) this.flyAway(b, true);
    }
  }

  flyAway(b, scared = false) {
    b.state = 'fly_out';
    const away = new THREE.Vector3(b.pos.x + rand(-5, 5), b.pos.y + rand(1, 4), rand(-24, -14));
    b.setPath(b.pos.clone(), away, rand(0.3, 0.9), rand(1.6, 2.6));
    b.play(b.has('takeoff') ? 'takeoff' : 'fly', { loop: !b.has('takeoff') });
    b.takeoffTime = 0;
    const pan = this.pan(b.pos);
    this.audio?.flap(pan, scared ? 10 : 7, 16, scared ? 0.8 : 0.5);
    if (scared && Math.random() < 0.6) this.audio?.song(b.species.voice === 'coo' ? 'coo' : 'sparrow', pan, 0.08, this.audio.near);
  }

  pan(p) {
    this.tmp2.copy(p).project(this.camera);
    return Math.max(-1, Math.min(1, this.tmp2.x * 0.9));
  }

  // 먹을 것(알갱이 또는 물)과 서 있을 자리 고르기.
  // 서는 자리 = 부리 끝이 쪼는 순간 닿는 곳이 정확히 먹이 위가 되도록 (reach.fwd 만큼 뒤)
  chooseMeal(b) {
    const feed = this.feed, fwd = b.reach.fwd;
    const wet = feed.dishes.filter(d => d.water && d.water.volume > 4e-6 && d.water.r > 0.012);
    const hasFood = feed.totalFood() > 0;
    let dish = null, target = null, drink = false;
    // 목욕: 몸이 들어갈 만큼 넓고 물이 조금 고인 그릇
    const tubs = wet.filter(d => d.water.r > 0.042 * b.size && d.water.y - d.profile.at(0) > 0.005);
    if (tubs.length && !b.bathed && Math.random() < (hasFood ? 0.2 : 0.4)) {
      dish = pick(tubs); b.bathed = true;
      const w = dish.water, floor = dish.y + dish.profile.at(0);
      const stand = new THREE.Vector3(dish.x + rand(-0.01, 0.01), Math.max(floor, dish.y + w.y - 0.014 * b.size), dish.z + rand(-0.01, 0.01));
      b.meal = { bath: true, dish, stand, grain: { x: dish.x, z: dish.z - 1, state: 'water' } };
      b.state = 'hop_wait'; b.timer = rand(0.1, 0.4);
      return true;
    }
    if (wet.length && (!hasFood || Math.random() < 0.28) && !b.drank) {
      dish = wet.reduce((a, c) => (Math.hypot(c.x - b.pos.x, c.z - b.pos.z) < Math.hypot(a.x - b.pos.x, a.z - b.pos.z) ? c : a));
      drink = true; b.drank = true;
    } else {
      const options = feed.dishes.filter(d => d.count > 0).sort((p, q) => Math.hypot(p.x - b.pos.x, p.z - b.pos.z) - Math.hypot(q.x - b.pos.x, q.z - b.pos.z));
      if (options.length) dish = (options.length > 1 && Math.random() < 0.25) ? options[1] : options[0];
      else if (feed.railGrains.length) target = feed.railGrains.reduce((best, g) => (Math.hypot(g.x - b.pos.x, g.z - b.pos.z) < Math.hypot(best.x - b.pos.x, best.z - b.pos.z) ? g : best));
      else return false;
    }
    const stand = new THREE.Vector3();
    if (dish) {
      // 그릇 가장자리 중 새가 있는 쪽
      const ox = b.pos.x - dish.x, oz = b.pos.z - dish.z, ol = Math.hypot(ox, oz) || 1, ux = ox / ol, uz = oz / ol;
      if (drink || dish.deep) {
        // 테두리(깊은 그릇) 또는 그릇 바로 바깥(얕은 그릇)에 서서 안쪽으로 고개를 뻗음
        const edge = dish.deep ? dish.profile.rimR : dish.R + 0.006;
        if (dish.deep) stand.copy(dish.rimPoint(ux, uz));
        else { stand.set(dish.x + ux * edge, 0, dish.z + uz * edge); stand.y = feed.surface(stand.x, stand.z).y; }
        const bx = stand.x - ux * fwd, bz = stand.z - uz * fwd;   // 부리가 닿는 곳
        if (drink) target = { x: bx, z: bz, y: dish.y + dish.water.y, water: true, state: 'water' };
        else target = dish.topGrainNear(bx, bz, fwd * 0.9);
        if (!target && !drink) {
          // 닿는 곳에 없으면 그릇 안 가장 가까운 알갱이 쪽 테두리로
          const g = dish.topGrainNear(b.pos.x, b.pos.z, 2);
          if (!g) return false;
          const gx = g.x - dish.x, gz = g.z - dish.z, gl = Math.hypot(gx, gz) || 1;
          if (dish.deep) stand.copy(dish.rimPoint(gx / gl, gz / gl));
          else { const sx = dish.x + gx / gl * edge, sz = dish.z + gz / gl * edge; stand.set(sx, feed.surface(sx, sz).y, sz); }
          target = g;
        }
      } else {
        target = dish.topGrainNear(b.pos.x, b.pos.z, 2);
        if (!target) return false;
      }
    }
    if (!stand.lengthSq() || (dish && !dish.deep && !drink)) {
      // 얕은 그릇 · 난간: 먹이에서 부리 길이만큼 떨어져 섬
      const dx = target.x - b.pos.x, dz = target.z - b.pos.z, len = Math.hypot(dx, dz) || 1;
      const sx = target.x - dx / len * fwd, sz = target.z - dz / len * fwd;
      stand.set(sx, feed.surface(sx, sz).y, sz);
    }
    b.meal = { grain: target, dish, stand, drink, sips: Math.round(rand(3, 7)) };
    b.state = 'hop_wait'; b.timer = rand(0.05, 0.3);
    return true;
  }

  startPeck(b) {
    b.state = 'eat'; b.peckPhase = 0;
    const name = b.has('eat2') && Math.random() < 0.3 ? 'eat2' : 'eat';
    // 동작을 처음부터 다시 틀어 부리가 내려가는 순간과 먹는 순간을 맞춤
    if (b.actions[name] && b.current === b.actions[name]) b.actions[name].time = 0;
    b.peckLen = b.play(name, { fade: 0.08, speed: b.species.eatSpeed || 1 });
    b.timer = b.peckLen * b.reach.frac;
  }

  nearness(p) { return Math.min(1.8, 0.6 / Math.max(0.15, this.camera.position.distanceTo(p))); }

  // 깊은 그릇은 밟지 않고 뛰어넘음: 다음 착지점과 필요한 점프 높이
  planHop(b, s) {
    const feed = this.feed;
    const dx = s.x - b.pos.x, dz = s.z - b.pos.z, dist = Math.hypot(dx, dz);
    const ux = dx / (dist || 1), uz = dz / (dist || 1);
    let len = Math.min(dist, 0.065 * b.size);
    let height = 0.026 * b.size;
    for (const d of feed.dishes) {
      const cx = d.x - b.pos.x, cz = d.z - b.pos.z, along = cx * ux + cz * uz, side = Math.abs(cx * uz - cz * ux);
      if (along < -d.R || along > dist + d.R || side > d.R + 0.02) continue;
      const top = d.y + d.profile.rimY + 0.02;
      const target = d === b.meal.dish;
      // 가는 길에 다른 깊은 그릇이 있으면 반대편까지 한 번에
      if (!target && d.deep && along > 0) {
        const over = Math.min(dist, along + Math.sqrt(Math.max(0, (d.R + 0.03) ** 2 - side * side)));
        if (over > len) len = over;
      }
      if (along < len + d.R) height = Math.max(height, top - Math.max(b.pos.y, s.y) + 0.01);
    }
    const last = len >= dist - 1e-4;
    const tx = b.pos.x + ux * len, tz = b.pos.z + uz * len;
    return { to: new THREE.Vector3(tx, last ? s.y : feed.surface(tx, tz).y, tz), height, len, last };
  }

  update(dt, wind = 0) {
    const food = this.feed.totalFood();
    const wet = this.feed.dishes.some(d => d.water && d.water.volume > 4e-6);
    if (this.enabled && (food > 0 || wet)) {
      if (!this.hadFood) { this.hadFood = true; this.arrival = rand(4, 9); }
      this.arrival -= dt;
      const maxBirds = Math.min(4, 1 + Math.floor(food / 45));
      if (this.arrival <= 0) {
        this.arrival = rand(4, 12);
        if (this.birds.length < maxBirds) {
          this.spawn();
          if (Math.random() < 0.25 && this.birds.length < maxBirds) setTimeout(() => this.spawn(), rand(400, 1500));
        }
      }
    } else this.hadFood = false;

    for (let i = this.birds.length - 1; i >= 0; i--) {
      const b = this.birds[i];
      this.step(b, dt);
      b.root.position.copy(b.pos);
      b.root.rotation.y = b.heading;
      b.lean += ((b.state === 'eat' || b.state === 'eat_start' || b.state === 'bath' ? b.leanT : 0) - b.lean) * (1 - Math.exp(-dt * (b.state === 'bath' ? 20 : 8)));
      b.tilt.rotation.x = b.lean;
      if (b.mixer) { for (const [bone, q] of b.boneBase) bone.quaternion.copy(q); b.mixer.update(dt); this.overlay(b, dt); }
      else this.animateProcedural(b, dt);
      if (b.state === 'gone') { this.scene.remove(b.root); this.birds.splice(i, 1); }
    }
  }

  step(b, dt) {
    const feed = this.feed;
    switch (b.state) {
      case 'fly_in': case 'fly_out': {
        b.t += dt / b.duration;
        const t = Math.min(1, b.t);
        // 착지 직전에 속도를 줄임
        const eased = b.state === 'fly_in' ? 1 - Math.pow(1 - t, 1.6) : t * t * (1.6 - 0.6 * t);
        const prev = this.tmp.copy(b.pos);
        b.pathAt(eased, b.pos);
        const vx = b.pos.x - prev.x, vz = b.pos.z - prev.z;
        if (Math.hypot(vx, vz) > 1e-4) b.heading = lerpAngle(b.heading, Math.atan2(vx, vz), Math.min(1, dt * 8));
        if (b.state === 'fly_in' && t > 0.86 && !b.landing) {
          b.landing = true;
          if (b.has('land')) b.play('land', { loop: false });
          this.audio?.flap(this.pan(b.pos), 5, 14, 0.4);
        }
        if (b.state === 'fly_out' && b.has('takeoff') && (b.takeoffTime += dt) > 0.5) b.play('fly');
        if (t >= 1) {
          if (b.state === 'fly_out') { b.state = 'gone'; break; }
          b.state = 'perch'; b.timer = rand(0.8, 2.2); b.play('idle', { fade: 0.25 });
          if (Math.random() < 0.5) this.audio?.song(b.species.voice, this.pan(b.pos), 0.05, this.audio.near);
        }
        break;
      }
      case 'perch':
        b.timer -= dt; b.leanT = 0;
        if (b.timer <= 0) { if (!this.chooseMeal(b)) { b.timer = rand(1, 2); if (feed.totalFood() === 0 && Math.random() < 0.5) this.flyAway(b); } }
        break;
      case 'hop_wait':
        b.timer -= dt; b.leanT = 0;
        if (b.timer <= 0) {
          const m = b.meal;
          if (!m || (!m.drink && m.grain.state === 'gone')) { b.state = 'perch'; b.timer = 0.2; break; }
          const s = m.stand;
          if (Math.hypot(s.x - b.pos.x, s.z - b.pos.z) < 0.004 && Math.abs(s.y - b.pos.y) < 0.004) { b.state = 'eat_start'; b.timer = rand(0.1, 0.3); break; }
          const hop = this.planHop(b, s);
          b.hopFrom = b.pos.clone(); b.hopTo = hop.to; b.hopH = hop.height;
          b.heading = Math.atan2(hop.to.x - b.pos.x, hop.to.z - b.pos.z);
          b.state = 'hop'; b.t = 0; b.hopDur = 0.13 + hop.len * 0.9 + hop.height * 1.5;
          if (b.has('hop')) b.play('hop', { fade: 0.08, speed: 1.4 });
          // 높이 뛰면 날개를 살짝 퍼덕
          if (hop.height > 0.05) this.audio?.flap(this.pan(b.pos), 3, 18, 0.25);
        }
        break;
      case 'hop': {
        b.t += dt / b.hopDur;
        const t = Math.min(1, b.t);
        b.pos.lerpVectors(b.hopFrom, b.hopTo, t);
        b.pos.y += Math.sin(t * Math.PI) * b.hopH;
        if (t >= 1) {
          b.pos.copy(b.hopTo);
          const s = b.meal.stand;
          if (Math.hypot(s.x - b.pos.x, s.z - b.pos.z) < 0.004) { b.state = 'eat_start'; b.timer = rand(0.1, 0.35); b.play('idle', { fade: 0.1 }); }
          else { b.state = 'hop_wait'; b.timer = rand(0.04, 0.22); }
        }
        break;
      }
      case 'eat_start': {
        b.timer -= dt;
        if (b.meal.bath) { b.state = 'bath'; b.timer = rand(3, 6); b.burstT = rand(0.2, 0.6); b.bursting = 0; b.play('idle', { fade: 0.2 }); break; }
        const g = b.meal.grain;
        b.heading = lerpAngle(b.heading, Math.atan2(g.x - b.pos.x, g.z - b.pos.z), Math.min(1, dt * 12));
        // 부리가 먹이 높이까지 닿도록 몸을 숙이는 정도
        const gy = g.water ? (b.meal.dish.y + (b.meal.dish.water?.y || 0)) : g.y;
        const need = b.pos.y + b.reach.y - gy;
        b.leanT = need > 0.003 ? Math.min(0.85, Math.asin(Math.min(1, need / Math.max(0.03, b.reach.fwd)))) : 0;
        if (b.timer <= 0) this.startPeck(b);
        break;
      }
      case 'eat': {
        b.timer -= dt;
        if (b.timer > 0) break;
        const meal = b.meal;
        const pan = this.pan(b.pos), near = this.nearness(b.pos);
        if (meal.drink) {
          // 한 모금: 물이 줄고 잔물결 + '퐁'
          if (!meal.dish.water || meal.dish.water.volume <= 0) { b.state = 'perch'; b.timer = 0.3; b.play('idle'); break; }
          this.water?.add(meal.dish, -SIP); this.water?.disturb(meal.dish, 0.35);
          this.audio?.plip(pan, 0.7);
          this.audio?.sip(pan, near);
          if (--meal.sips <= 0) { b.state = 'perch'; b.timer = rand(0.4, 1.2); b.play('idle', { fade: 0.2 }); break; }
          // 물을 머금고 고개를 들어 삼킴
          b.state = 'look'; b.timer = rand(0.5, 1.0); b.leanT = 0; b.play('idle', { fade: 0.15 });
          break;
        }
        // 부리 끝이 닿은 곳의 알갱이
        const c = Math.cos(b.lean);
        const bx = b.pos.x + Math.sin(b.heading) * b.reach.fwd * c, bz = b.pos.z + Math.cos(b.heading) * b.reach.fwd * c;
        const r = 0.022 * b.size;
        let g = meal.dish ? meal.dish.topGrainNear(bx, bz, r) : null;
        if (!g) for (const rg of feed.railGrains) if (Math.hypot(rg.x - bx, rg.z - bz) < r) { g = rg; break; }
        if (g) {
          const surf = feed.surface(g.x, g.z);
          const tone = g.type.tone;
          feed.eat(g); b.eaten++;
          this.audio?.peck(surf.sound === 'grain' ? (meal.dish ? meal.dish.sound : 'rail') : surf.sound, pan, near * 0.7);
          this.audio?.munch(tone, pan, near, b.size);
        }
        if (b.eaten >= b.appetite) { this.flyAway(b); break; }
        if (!g) { b.state = 'perch'; b.timer = rand(0.1, 0.3); b.leanT = 0; break; }   // 다음 알갱이 쪽으로 다시 자리 잡기
        // 다음 알갱이도 부리 닿는 곳에 있으면 계속 쪼고, 아니면 자리 옮김
        const next = meal.dish ? meal.dish.topGrainNear(bx, bz, r * 1.3) : null;
        if (!next) { b.state = 'perch'; b.timer = rand(0.15, 0.4); b.leanT = 0; break; }
        meal.grain = next;
        if (Math.random() < 0.2) {
          b.state = 'look'; b.timer = rand(0.6, 1.6); b.leanT = 0;
          b.play(b.has('idle2') && Math.random() < 0.5 ? 'idle2' : 'idle', { fade: 0.15 });
          if (Math.random() < 0.25) { this.audio?.song(b.species.voice, pan, 0.035, this.audio.near); if (b.has('call')) b.play('call', { fade: 0.1 }); }
        } else b.timer = b.peckLen;
        break;
      }
      case 'bath': {
        // 물속에서 몸을 담갔다 들며 날개로 물을 튀김 (여러 번), 끝나면 털고 날아감
        const d = b.meal.dish;
        b.timer -= dt; b.burstT -= dt;
        if (!d.water || d.water.volume < 2e-6) b.timer = Math.min(b.timer, 0);
        if (b.bursting > 0) {
          b.bursting -= dt;
          b.bathClock = (b.bathClock || 0) + dt;
          b.leanT = 0.3 + 0.28 * Math.sin(b.bathClock * 28);
          b.bathFlap = true;
          if (Math.random() < dt * 30) this.water?.splash(b.pos.x + rand(-0.03, 0.03), d.y + d.water.y, b.pos.z + rand(-0.03, 0.03), 3, 0.8);
          if (b.bursting <= 0) { b.bathFlap = false; b.leanT = 0; b.play('idle', { fade: 0.15 }); }
        } else if (b.burstT <= 0 && b.timer > 0) {
          b.bursting = rand(0.35, 0.7); b.burstT = b.bursting + rand(0.5, 1.3);
          if (b.actions.fly) b.play('fly', { fade: 0.08, speed: 1.4 });
          b.heading += rand(-0.6, 0.6);
          this.water?.splash(b.pos.x, d.y + d.water.y, b.pos.z, 16, 1);
          this.water?.disturb(d, 1); this.water?.add(d, -SIP * 1.5);
          this.audio?.bathSplash(this.pan(b.pos), this.nearness(b.pos), 1);
        }
        if (b.timer <= 0 && b.bursting <= 0) {
          // 몸을 부르르 털고 날아감
          b.bathFlap = false;
          this.audio?.flap(this.pan(b.pos), 6, 26, 0.3);
          this.water?.splash(b.pos.x, b.pos.y + 0.03, b.pos.z, 10, 0.6);
          this.flyAway(b, false);
        }
        break;
      }
      case 'look':
        b.timer -= dt;
        if (b.timer <= 0) { b.state = 'eat_start'; b.timer = 0.12; }
        break;
      default: break;
    }
  }

  // 동작 파일에 없는 쪼기 · 날갯짓을 뼈 회전으로 덧입힘
  overlay(b, dt) {
    const eatingByCode = b.state === 'eat' && !b.actions[b.mode];
    if (eatingByCode) b.peckPhase += dt;
    // 한 번 쪼기 = 0.5초: 빠르게 숙였다가(0.12s) 잠깐 멈추고 천천히 듦
    const ph = (b.peckPhase % 0.5) / 0.5;
    const target = eatingByCode ? (ph < 0.24 ? ph / 0.24 : ph < 0.4 ? 1 : 1 - (ph - 0.4) / 0.6) : 0;
    b.peck += (target - b.peck) * Math.min(1, dt * 30);
    const flying = (b.state === 'fly_in' && !b.landing) || b.state === 'fly_out';
    b.flapPhase += dt * (b.bathFlap ? 34 : 24);
    const flap = (flying || b.bathFlap) && !b.actions.fly ? Math.sin(b.flapPhase) : 0;
    if (b.peck < 0.002 && !flap) return;
    b.root.updateMatrixWorld(true);
    const h = b.heading;
    if (b.peck >= 0.002) {
      const side = this.axisX.set(Math.cos(h), 0, -Math.sin(h));
      for (const [bone, amount] of b.peckBones) rotateBoneWorld(bone, side, b.peck * amount);
    }
    if (flap) {
      const fwd = this.axisZ.set(Math.sin(h), 0, Math.cos(h));
      b.wingBones.forEach((bone, i) => rotateBoneWorld(bone, fwd, (i === 0 ? 1 : -1) * (0.25 + flap * 0.85)));
    }
  }

  // 임시 새의 간단한 동작
  animateProcedural(b, dt) {
    const p = b.model.userData.parts, a = b.anim;
    const flying = b.state === 'fly_in' || b.state === 'fly_out';
    a.flap += dt * (flying ? 26 : 0);
    const wing = flying ? Math.sin(a.flap) * 1.1 : 0;
    p.wingL.rotation.z = -wing; p.wingR.rotation.z = wing;
    const eating = b.state === 'eat';
    a.peck += dt * (eating ? 9 : 0);
    const dip = eating ? Math.max(0, Math.sin(a.peck)) : 0;
    p.neck.rotation.x = dip * 0.9;
    p.neck.position.z = 0.03 + dip * 0.012;
    a.look -= dt;
    if (a.look <= 0) { a.look = rand(0.3, 1.2); a.lookTarget = (b.state === 'perch' || b.state === 'look') ? rand(-0.9, 0.9) : 0; }
    p.neck.rotation.y += (a.lookTarget - p.neck.rotation.y) * Math.min(1, dt * 14);
  }

  // 화면 클릭이 새에 닿았는지 (가까우면 놀라 날아감)
  hit(raycaster) {
    for (const b of this.birds) {
      const c = this.tmp.copy(b.pos); c.y += 0.04 * b.size;
      if (raycaster.ray.distanceSqToPoint(c) < (0.05 * b.size) ** 2) return b;
    }
    return null;
  }
}
