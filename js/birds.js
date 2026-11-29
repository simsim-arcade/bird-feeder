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
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

// 모델 파일이 있는 종만 등장. length = 부리~꼬리 길이(m), clips = 동작 이름
// 동작이 없는 부분(먹기·날갯짓)은 뼈를 코드로 움직여 채운다 (peckBones · wingBones)
export const SPECIES = [
  {
    id: 'robin_b', name: '울새', file: 'assets/birds/robin_b.glb', length: 0.14, voice: 'robin', weight: 3,
    clips: { idle: 'Robin_Bird_Idle', idle2: 'Robin_Bird_Idle2', eat: 'Robin_Bird_Eat', eat2: 'Robin_Bird_Eat2', eat3: 'Robin_Bird_Eat3', hop: 'Robin_Bird_Walk', fly: 'Robin_Bird_Fly', call: 'Robin_Bird_Call' },
  },
  {
    id: 'robin', name: '울새', file: 'assets/birds/robin.glb', length: 0.14, voice: 'robin', weight: 2.5,
    // 먹기 동작이 없어서, 고개를 숙이는 '뛰기 준비' 동작을 쪼기로 씀
    clips: { idle: 'Bird|land_idle_A1', idle2: 'Bird|land_idle_A2', eat: 'Bird|land_hop_start', hop: 'Bird|land_hop_1', fly: 'Bird|air_fly_A0', takeoff: 'Bird|land_fly_start_A', land: 'Bird|land_fly_end_A' },
    eatSpeed: 1.5,
  },
  {
    id: 'bluebird', name: '파랑새', file: 'assets/birds/bluebird.glb', length: 0.16, voice: 'tit', weight: 2,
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
    this.root.add(this.model);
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
      const norm = n => n.replace(/[^A-Za-z0-9]/g, '');
      const find = prefix => { let f = null; const k = norm(prefix); this.model.traverse(o => { if (!f && o.isBone && norm(o.name).startsWith(k)) f = o; }); return f; };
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
    this.templates.push({ species, scene, scale, clips, offset });
  }

  get count() { return this.birds.length; }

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

  // 먹을 알갱이와 서 있을 자리 고르기
  chooseMeal(b) {
    // 물 마시기: 물이 있으면 가끔 (먹이가 없으면 자주)
    const wet = this.feed.dishes.filter(d => d.water && d.water.volume > 4e-6 && d.water.r > 0.01);
    const hasFood = this.feed.totalFood() > 0;
    if (wet.length && (!hasFood || Math.random() < 0.28) && !b.drank) {
      const dish = wet.reduce((a, c) => (Math.hypot(c.x - b.pos.x, c.z - b.pos.z) < Math.hypot(a.x - b.pos.x, a.z - b.pos.z) ? c : a));
      const dx = b.pos.x - dish.x, dz = b.pos.z - dish.z, len = Math.hypot(dx, dz) || 1;
      const stand = dish.deep
        ? new THREE.Vector3(dish.x + dx / len * dish.profile.rimR, dish.y + dish.profile.rimY, dish.z + dz / len * dish.profile.rimR)
        : new THREE.Vector3(dish.x + dx / len * (dish.R + 0.012), 0, dish.z + dz / len * (dish.R + 0.012));
      if (!dish.deep) stand.y = this.feed.surface(stand.x, stand.z).y;
      b.meal = { drink: true, dish, stand, grain: { x: dish.x, z: dish.z, state: 'water' }, sips: Math.round(rand(3, 7)) };
      b.drank = true;
      b.hops = Math.ceil(Math.hypot(stand.x - b.pos.x, stand.z - b.pos.z) / (0.065 * b.size));
      b.state = b.hops ? 'hop_wait' : 'eat_start'; b.timer = rand(0.05, 0.3);
      return true;
    }
    const options = [];
    for (const d of this.feed.dishes) if (d.count > 0) options.push({ d, dist: Math.hypot(d.x - b.pos.x, d.z - b.pos.z) });
    options.sort((a, c) => a.dist - c.dist);
    let grain = null, dish = null;
    if (options.length) {
      dish = (options.length > 1 && Math.random() < 0.25) ? options[1].d : options[0].d;
      grain = dish.topGrainNear(b.pos.x, b.pos.z, 2);
    } else if (this.feed.railGrains.length) {
      grain = this.feed.railGrains.reduce((best, g) => (Math.hypot(g.x - b.pos.x, g.z - b.pos.z) < Math.hypot(best.x - b.pos.x, best.z - b.pos.z) ? g : best));
    }
    if (!grain) return false;
    const reach = 0.05 * b.size;
    const stand = new THREE.Vector3();
    if (dish && dish.deep) {
      // 깊은 그릇: 테두리에 올라섬
      const dx = b.pos.x - dish.x, dz = b.pos.z - dish.z, len = Math.hypot(dx, dz) || 1;
      stand.set(dish.x + dx / len * dish.profile.rimR, dish.y + dish.profile.rimY, dish.z + dz / len * dish.profile.rimR);
    } else {
      const dx = grain.x - b.pos.x, dz = grain.z - b.pos.z, len = Math.hypot(dx, dz) || 1;
      const sx = grain.x - dx / len * reach, sz = grain.z - dz / len * reach;
      stand.set(sx, this.feed.surface(sx, sz).y, sz);
    }
    b.meal = { grain, dish, stand };
    b.hops = Math.max(0, Math.ceil(Math.hypot(stand.x - b.pos.x, stand.z - b.pos.z) / (0.065 * b.size)));
    b.state = b.hops ? 'hop_wait' : 'eat_start';
    b.timer = rand(0.05, 0.3);
    return true;
  }

  update(dt, wind = 0) {
    const food = this.feed.totalFood();
    if (food > 0) {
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
        b.timer -= dt;
        if (b.timer <= 0) { if (!this.chooseMeal(b)) { b.timer = rand(1, 2); if (feed.totalFood() === 0 && Math.random() < 0.5) this.flyAway(b); } }
        break;
      case 'hop_wait':
        b.timer -= dt;
        if (b.timer <= 0) {
          if (!b.meal || b.meal.grain.state === 'gone') { b.state = 'perch'; b.timer = 0.2; break; }
          const s = b.meal.stand, dx = s.x - b.pos.x, dz = s.z - b.pos.z, dist = Math.hypot(dx, dz);
          const len = Math.min(dist, 0.065 * b.size);
          b.hopFrom = b.pos.clone();
          const tx = b.pos.x + dx / (dist || 1) * len, tz = b.pos.z + dz / (dist || 1) * len;
          const last = len >= dist - 1e-4;
          b.hopTo = new THREE.Vector3(tx, last ? s.y : feed.surface(tx, tz).y, tz);
          b.heading = Math.atan2(dx, dz);
          b.state = 'hop'; b.t = 0; b.hopDur = 0.15 + 0.05 * b.size;
          if (b.has('hop')) b.play('hop', { fade: 0.08, speed: 1.4 });
        }
        break;
      case 'hop': {
        b.t += dt / b.hopDur;
        const t = Math.min(1, b.t);
        b.pos.lerpVectors(b.hopFrom, b.hopTo, t);
        b.pos.y += Math.sin(t * Math.PI) * 0.028 * b.size;
        if (t >= 1) {
          const s = b.meal.stand;
          if (Math.hypot(s.x - b.pos.x, s.z - b.pos.z) < 0.005) { b.state = 'eat_start'; b.timer = rand(0.1, 0.4); b.play('idle', { fade: 0.1 }); }
          else { b.state = 'hop_wait'; b.timer = rand(0.04, 0.25); }
        }
        break;
      }
      case 'eat_start': {
        b.timer -= dt;
        const g = b.meal.grain;
        b.heading = lerpAngle(b.heading, Math.atan2(g.x - b.pos.x, g.z - b.pos.z), Math.min(1, dt * 10));
        if (b.timer <= 0) { b.state = 'eat'; b.peckPhase = 0; b.peckLen = b.play(pick(['eat', 'eat', b.has('eat2') ? 'eat2' : 'eat', b.has('eat3') ? 'eat3' : 'eat']), { fade: 0.12, speed: b.species.eatSpeed || 1 }); b.timer = b.peckLen * 0.55; }
        break;
      }
      case 'eat': {
        b.timer -= dt;
        if (b.timer > 0) break;
        // 부리 앞의 알갱이 하나 먹기
        const beak = this.tmp.set(b.pos.x + Math.sin(b.heading) * 0.055 * b.size, 0, b.pos.z + Math.cos(b.heading) * 0.055 * b.size);
        const meal = b.meal;
        if (meal.drink) {
          // 한 모금: 물이 줄고 잔물결 + '퐁'
          if (!meal.dish.water || meal.dish.water.volume <= 0) { b.state = 'perch'; b.timer = 0.3; b.play('idle'); break; }
          this.water?.add(meal.dish, -SIP); this.water?.disturb(meal.dish, 0.35);
          this.audio?.plip(this.pan(b.pos), 0.7);
          if (--meal.sips <= 0) { b.state = 'perch'; b.timer = rand(0.4, 1.2); b.play('idle', { fade: 0.2 }); break; }
          // 새는 물을 머금고 고개를 들어 삼킴
          b.state = 'look'; b.timer = rand(0.5, 1.0); b.play('idle', { fade: 0.15 });
          break;
        }
        let g = meal.dish ? meal.dish.topGrainNear(beak.x, beak.z, 0.05 * b.size) : null;
        if (!g && meal.grain.state === 'rail' && Math.hypot(meal.grain.x - beak.x, meal.grain.z - beak.z) < 0.06 * b.size) g = meal.grain;
        if (g) {
          const surf = feed.surface(g.x, g.z);
          feed.eat(g); b.eaten++;
          this.audio?.peck(surf.sound === 'grain' ? (meal.dish ? meal.dish.sound : 'rail') : surf.sound, this.pan(b.pos));
        }
        if (b.eaten >= b.appetite) { this.flyAway(b); break; }
        if (!g) { b.state = 'perch'; b.timer = rand(0.2, 0.6); b.play('idle'); break; }
        if (Math.random() < 0.18) {
          b.state = 'look'; b.timer = rand(0.6, 1.8); b.play(b.has('idle2') && Math.random() < 0.5 ? 'idle2' : 'idle', { fade: 0.15 });
          if (Math.random() < 0.25) { this.audio?.song(b.species.voice, this.pan(b.pos), 0.035, this.audio.near); if (b.has('call')) b.play('call', { fade: 0.1 }); }
        } else b.timer = b.peckLen * rand(0.8, 1.2);
        break;
      }
      case 'look':
        b.timer -= dt;
        if (b.timer <= 0) { b.state = 'eat'; b.peckPhase = 0; b.peckLen = b.play('eat', { fade: 0.12, speed: b.species.eatSpeed || 1 }); b.timer = b.peckLen * 0.55; }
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
    b.flapPhase += dt * 24;
    const flap = flying && !b.actions.fly ? Math.sin(b.flapPhase) : 0;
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
