// 모이 한 줌 — 숲이 보이는 베란다 난간에 모이를 놓고 새를 기다리는 게임. 점수 없음, 끝 없음.
import * as THREE from 'three';
import { manager, setRenderer, tex, loadGLTF, tryGLTF, loadHDR, rollEquirect } from './assets.js';
import { RAIL, DISH_TYPES, Dish, prepareModel, computeProfile } from './dishes.js';
import { FEED_TYPES, FeedSystem, makeBag, relabelBag } from './feed.js';
import { t, getLang, setLang, onLang, applyStatic } from './i18n.js';
import { BirdManager, SPECIES } from './birds.js';
import { AudioEngine } from './audio.js';
import { WaterSystem, makeStream, waterTargetHeight, POUR_RATE } from './water.js';

const isTouch = matchMedia('(pointer: coarse)').matches;
const quality = isTouch ? { shadow: 1024, pixelRatio: 1.5, bg: 'assets/env/bg_4k.webp' } : { shadow: 2048, pixelRatio: 1.75, bg: 'assets/env/bg_8k.webp' };
// 배경 사진(360°)을 찍은 자리에 카메라를 고정 → 고개를 돌려도 사진과 3D가 어긋나지 않음
const EYE = 1.42;
const BG_ROLL = 0.45; // 배경 이미지를 이만큼 돌려 숲이 정면(-Z)에 오게 함 (bg_*.webp 는 미리 돌려 둠)
const YAW_LIMIT = 1.35, PITCH_MIN = -1.15, PITCH_MAX = 0.45;
const MAX_DISHES = 5;
const rand = (a, b) => a + Math.random() * (b - a);

// ── 렌더러 · 씬 ──
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setRenderer(renderer);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.03, 120);
camera.rotation.order = 'YXZ';
camera.position.set(0, EYE, 0);

// 해: 배경 사진 속 해 지는 쪽(왼쪽 앞, 낮게)
const SUN_DIR = new THREE.Vector3(-0.8, 0.32, -0.55).normalize();
const sun = new THREE.DirectionalLight(0xffdcb0, 1.05);
sun.castShadow = true;
sun.shadow.mapSize.set(quality.shadow, quality.shadow);
Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.2, bottom: -1.2, near: 0.5, far: 8 });
sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.004; sun.shadow.radius = 3;
sun.position.copy(SUN_DIR).multiplyScalar(4).add(new THREE.Vector3(0, RAIL.y, RAIL.zMid));
sun.target.position.set(0, RAIL.y, RAIL.zMid);
scene.add(sun, sun.target);

// 배경: 톤매핑 없이 사진 그대로 보여 주는 구
function makeSky(texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter;
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: texture } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
        gl_FragColor = texture2D(map, uv);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 64, 32), material);
  sky.renderOrder = -1;
  return sky;
}

// ── 난간 ──
function buildRail() {
  const color = tex('assets/tex/hinoki_color.webp', { color: true });
  const normal = tex('assets/tex/hinoki_normal.webp');
  const arm = tex('assets/tex/hinoki_arm.webp');
  const mat = (rx, ry, rot = 0) => {
    const m = new THREE.MeshStandardMaterial({ map: color.clone(), normalMap: normal.clone(), roughnessMap: arm.clone(), aoMap: arm.clone(), metalness: 0, color: 0xfff4e4 });
    for (const t of [m.map, m.normalMap, m.roughnessMap, m.aoMap]) { t.repeat.set(rx, ry); t.rotation = rot; t.offset.set(Math.random(), 0.37); t.needsUpdate = true; }
    return m;
  };
  const group = new THREE.Group();
  const len = RAIL.x1 - RAIL.x0;
  const add = (w, h, d, x, y, z, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh); return mesh;
  };
  // 윗판: 판자 한 장 폭만 보이게
  const board = add(len, 0.04, RAIL.depth, 0, RAIL.y - 0.02, RAIL.zMid, mat(len / 2, RAIL.depth / 2));
  board.geometry.attributes.uv2 = board.geometry.attributes.uv;
  const beamMat = mat(len / 2, 0.04);
  add(len, 0.07, 0.075, 0, RAIL.y - 0.075, RAIL.zMid, beamMat);
  add(len, 0.05, 0.075, 0, 0.06, RAIL.zMid, beamMat);
  const postMat = mat(0.05, RAIL.y / 2, Math.PI / 2);
  for (let x = RAIL.x0 + 0.05; x <= RAIL.x1; x += 1.2) add(0.09, RAIL.y - 0.04, 0.09, x, (RAIL.y - 0.04) / 2, RAIL.zMid, postMat);
  const slatMat = mat(0.02, 0.45, Math.PI / 2);
  for (let x = RAIL.x0 + 0.12; x < RAIL.x1 - 0.05; x += 0.13) add(0.034, RAIL.y - 0.2, 0.034, x, 0.085 + (RAIL.y - 0.2) / 2, RAIL.zMid, slatMat);
  // 바닥 그림자 받이 (바닥은 배경 사진)
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.ShadowMaterial({ opacity: 0.28 }));
  catcher.rotation.x = -Math.PI / 2; catcher.position.set(0, 0.001, -0.6); catcher.receiveShadow = true;
  group.add(catcher);
  return group;
}

// ── 상태 ──
const HOME = new THREE.Vector3(0, EYE, 0);
// 카메라: 목표값(target)을 정하면 실제 값이 부드럽게 따라감 (힐링 게임이라 급한 움직임 없음)
const cam = {
  yaw: 0, pitch: -0.47, yawT: 0, pitchT: -0.47, velYaw: 0, velPitch: 0,
  pos: HOME.clone(), posT: HOME.clone(), fov: 55, fovT: 55, baseFov: 55, angSpeed: 0,
};
// 관찰 모드: focus 주위를 천천히 도는 카메라
const observe = { on: false, bird: null, focus: new THREE.Vector3(0, RAIL.y + 0.05, RAIL.zMid), focusT: new THREE.Vector3(), yaw: 0.15, pitch: 0.38, dist: 0.42, distT: 0.42 };
const ui = { tool: null, kind: null };    // kind: 'dish' | 'feed' | 'water' | 'hand'
const pointer = { x: 0, y: 0, down: false, id: null, mode: null, moved: 0, over: false, lastT: 0 };
const touches = new Map();
let feed, birds, water, audio = null, ready = false, started = false;
const dishTemplates = {};
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const railPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -RAIL.y);
const pourPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(RAIL.y + 0.03));
let ghost = null, bags = {}, jug = null, stream = null;
const pour = { acc: 0, tilt: 0, target: new THREE.Vector3(), seen: false };

const startBtn = document.getElementById('startBtn');
manager.onProgress = (_, loaded, total) => { if (!ready) startBtn.textContent = `${t('loading')} ${Math.round(loaded / total * 100)}%`; };

async function init() {
  const bgTexture = tex(quality.bg, { color: true, mipmaps: false });
  bgTexture.wrapS = THREE.RepeatWrapping;
  const [hdr, bowlGltf, plateGltf, potGltf, jugGltf, ...birdGltfs] = await Promise.all([
    loadHDR('assets/env/treetop_balcony_1k.hdr'),
    loadGLTF('assets/models/wooden_bowl_02.glb'), loadGLTF('assets/models/carved_wooden_plate.glb'),
    loadGLTF('assets/models/potted_plant_04.glb'), loadGLTF('assets/models/jug_01.glb'),
    ...SPECIES.map(s => tryGLTF(s.file)),
  ]);
  rollEquirect(hdr, BG_ROLL);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr; scene.environmentIntensity = 1.25;
  scene.add(makeSky(bgTexture));
  scene.add(buildRail());

  const pot = prepareModel(potGltf.scene, 1);
  pot.position.set(1.75, RAIL.y, RAIL.zMid);
  pot.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(pot);

  const models = { wooden_bowl_02: bowlGltf.scene, carved_wooden_plate: plateGltf.scene };
  for (const type of DISH_TYPES) {
    const object = type.model ? prepareModel(models[type.model], type.scale) : wrap(type.build());
    dishTemplates[type.id] = { type, object, profile: computeProfile(object) };
  }

  feed = new FeedSystem(scene, {
    onImpact: (sound, strength, x, y, z, tone) => audio?.impact(sound, strength, panOf(x, y, z), tone, nearness(x, y, z)),
    onSplash: (dish, g) => { water.disturb(dish, 0.25); audio?.plip(panOf(g.x, g.y, g.z), 0.5 + g.type.radius * 150); },
  });
  water = new WaterSystem(scene, feed);
  feed.water = water;
  birds = new BirdManager(scene, feed, null, camera);
  birds.water = water;
  SPECIES.forEach((s, i) => { if (birdGltfs[i]) birds.addTemplate(s, birdGltfs[i]); });
  for (const type of FEED_TYPES) { bags[type.id] = makeBag(type); scene.add(bags[type.id]); }
  jug = makeJug(jugGltf.scene); scene.add(jug);
  stream = makeStream(); scene.add(stream);

  buildTray(jugGltf.scene);
  setupInput();
  // 자동 테스트용 (?debug 일 때만)
  if (new URLSearchParams(location.search).has('debug')) window.__bird = { THREE, scene, camera, feed, birds, water, cam, observe, placeDish, select, setObserve, setReady, RAIL };
  ready = true;
  startBtn.disabled = false; startBtn.textContent = t('start');
  for (const type of FEED_TYPES) relabelBag(bags[type.id], type, t(`feed.${type.id}`), t('bagSub'));
}

function wrap(mesh) { const g = new THREE.Group(); g.add(mesh); return g; }

// 주전자: 주둥이 끝을 회전 중심으로 (기울이면 주둥이에서 물이 나옴)
function makeJug(source) {
  const body = prepareModel(source, 0.6);
  body.traverse(o => { if (o.isMesh) o.castShadow = true; });
  const box = new THREE.Box3().setFromObject(body);
  const spout = new THREE.Vector3(box.max.x - 0.004, box.max.y - 0.004, (box.min.z + box.max.z) / 2);
  body.position.sub(spout);
  const pivot = new THREE.Group(); pivot.add(body); pivot.visible = false;
  return pivot;
}

const tmpV = new THREE.Vector3();
function panOf(x, y, z) { tmpV.set(x, y, z).project(camera); return Math.max(-1, Math.min(1, tmpV.x * 0.9)); }
// 가까울수록 크게 (관찰 모드에서 귀 가까이)
function nearness(x, y, z) { return Math.min(1.8, 0.6 / Math.max(0.15, camera.position.distanceTo(tmpV.set(x, y, z)))); }

// ── 아래 도구 막대: ① 그릇 ② 모이 ③ 물 탭 + 관찰하기 · 준비 완료 ──
const thumbs = {};
let activeTab = 'dish';
const guide = { step: 1, shownAt: 0 };

function buildTray(jugSource) {
  for (const type of DISH_TYPES) thumbs[`dish:${type.id}`] = thumbnail(dishTemplates[type.id].object, 1.25);
  for (const type of FEED_TYPES) thumbs[`feed:${type.id}`] = thumbnail(feedPile(type), 1.15, 2.4);
  thumbs['water:water'] = thumbnail(prepareModel(jugSource, 0.6), 1.3);
  const tray = document.getElementById('tray');
  tray.innerHTML = `
    <div class="tabs" role="tablist">
      <button class="tab" data-tab="dish" role="tab"></button>
      <button class="tab" data-tab="feed" role="tab"></button>
      <span class="spacer"></span>
      <button class="chip" id="handBtn"></button>
      <button class="chip" id="observeBtn"></button>
      <button class="ready" id="readyBtn"></button>
    </div>
    <div class="items" id="items"></div>`;
  tray.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => openTab(tab.dataset.tab)));
  document.getElementById('observeBtn').addEventListener('click', () => setObserve(true));
  document.getElementById('handBtn').addEventListener('click', () => select('hand', 'hand'));
  document.getElementById('readyBtn').addEventListener('click', () => setReady(!birds.enabled));
  document.getElementById('backBtn').addEventListener('click', () => setObserve(false));
  renderTray();
}

function renderTray() {
  const tabNames = { dish: `① ${t('tabDish')}`, feed: `② ${t('tabFeed')}` };
  document.querySelectorAll('.tab').forEach(tab => {
    tab.textContent = tabNames[tab.dataset.tab];
    tab.classList.toggle('on', tab.dataset.tab === activeTab);
    tab.setAttribute('aria-selected', tab.dataset.tab === activeTab);
  });
  document.getElementById('observeBtn').innerHTML = `<span aria-hidden="true">🔭</span><span class="txt"> ${t('observe')}</span>`;
  document.getElementById('observeBtn').title = t('observe');
  const hand = document.getElementById('handBtn');
  hand.innerHTML = `<span aria-hidden="true">✋</span><span class="txt"> ${t('hand')}</span>`;
  hand.title = t('hand');
  hand.classList.toggle('on', ui.kind === 'hand');
  const on = birds?.enabled;
  document.getElementById('readyBtn').innerHTML = on ? `<b>${t('again')}</b><span>${t('againSub')}</span>` : `<b>${t('ready')}</b><span>${t('readySub')}</span>`;
  const items = document.getElementById('items');
  const list = activeTab === 'dish'
    ? DISH_TYPES.map(d => ['dish', d.id, t(`dish.${d.id}`), thumbs[`dish:${d.id}`]])
    : [...FEED_TYPES.map(f => ['feed', f.id, t(`feed.${f.id}`), thumbs[`feed:${f.id}`]]), ['water', 'water', t('water'), thumbs['water:water']]];
  items.innerHTML = '';
  for (const [kind, id, label, img, emoji] of list) {
    const b = document.createElement('button');
    b.className = 'tool'; b.dataset.kind = kind; b.dataset.id = id; b.title = label;
    b.classList.toggle('on', ui.kind === kind && ui.tool === id);
    b.innerHTML = `<i>${img ? `<img src="${img}" alt="">` : emoji}</i><span>${label}</span>`;
    b.addEventListener('click', () => select(kind, id));
    items.append(b);
  }
}

function openTab(tab) {
  if (activeTab !== tab && ui.kind) select(ui.kind, ui.tool);   // 다른 탭으로 가면 들고 있던 도구 내려놓기
  activeTab = tab;
  renderTray();
  if (guide.rendered && guide.step <= 3) setGuide(guide.step);
}

function select(kind, id) {
  const same = ui.kind === kind && ui.tool === id;
  ui.kind = same ? null : kind; ui.tool = same ? null : id;
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('on', !same && b.dataset.kind === kind && b.dataset.id === id));
  document.getElementById('handBtn')?.classList.toggle('on', ui.kind === 'hand');
  if (ghost) { scene.remove(ghost.object); ghost = null; }
  if (ui.kind === 'dish') {
    const tpl = dishTemplates[ui.tool];
    const object = tpl.object.clone(true);
    object.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.45; o.material.depthWrite = false; o.castShadow = false; } });
    object.visible = false; scene.add(object);
    ghost = { object, tpl };
  }
  if ((ui.kind === 'feed' || ui.kind === 'water') && !feed.dishes.length) toast(t('noDish'));
  if (ui.kind === 'hand') toast(t('handHint'));
  pour.seen = false;
  canvas.className = (ui.kind === 'feed' || ui.kind === 'water') ? 'pour' : ui.kind === 'dish' ? 'place' : '';
}

// ── 안내: ① 그릇 → ② 모이 → ③ 준비 완료 → 기다리기 ──
function updateGuide() {
  const hasFood = feed.totalFood() > 0 || feed.dishes.some(d => d.water && d.water.volume > 4e-6);
  let step = guide.step;
  if (step === 1 && feed.dishes.length) step = 2;
  if (step === 2 && hasFood) step = 3;
  if (step === 3 && birds.enabled) step = 4;
  if (step === 4 && performance.now() - guide.shownAt > 9000) step = 5;
  if (step !== guide.step || !guide.rendered) setGuide(step);
}

function setGuide(step) {
  guide.step = step; guide.rendered = true; guide.shownAt = performance.now();
  const hint = document.getElementById('hint');
  const key = ['step1', 'step1', 'step2', 'step3', 'step4', 'stepDone'][step];
  hint.innerHTML = t(key);
  hint.classList.toggle('fade', step >= 5);
  hint.classList.toggle('guide', step < 5);
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('pulse', (step === 1 && tab.dataset.tab === 'dish') || (step === 2 && tab.dataset.tab === 'feed' && activeTab !== 'feed')));
  document.getElementById('readyBtn').classList.toggle('pulse', step === 3);
}

// ── 준비 ↔ 새 기다리기 ──
function setReady(on) {
  if (on) {
    const hasSomething = feed.totalFood() > 0 || feed.dishes.some(d => d.water && d.water.volume > 4e-6);
    if (!hasSomething) { toast(t('needFood')); return; }
    if (ui.kind) select(ui.kind, ui.tool);
    toast(t('waiting'));
  } else toast(t('reset'));
  birds.setActive(on);
  document.body.classList.toggle('waiting', on);
  if (!on && guide.step >= 4) setGuide(5);
  renderTray();
}

let toastTimer = 0;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

// 언어 바꾸기
function setupLang() {
  document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => setLang(b.dataset.lang)));
  onLang(() => {
    applyStatic();
    if (ready) {
      startBtn.textContent = t('start');
      renderTray();
      guide.rendered = false;
      for (const type of FEED_TYPES) relabelBag(bags[type.id], type, t(`feed.${type.id}`), t('bagSub'));
    }
  });
  applyStatic();
}
setupLang();

// ── 관찰 모드 ──
function setObserve(on) {
  if (observe.on === on) return;
  observe.on = on;
  document.body.classList.toggle('observing', on);
  if (on) {
    if (ui.kind) select(ui.kind, ui.tool);   // 도구 내려놓기
    observe.bird = pickBird();
    observe.focusT.copy(focusPoint());
    observe.focus.copy(observe.focusT);
    observe.yaw = THREE.MathUtils.clamp(Math.atan2(-observe.focus.x, 1) * 0.6, -0.6, 0.6);
    observe.pitch = 0.36; observe.distT = 0.42;
    cam.fovT = 40;
  } else {
    observe.bird = null;
    cam.posT.copy(HOME); cam.fovT = cam.baseFov;
    // 돌아올 때는 지금 보던 곳을 계속 바라보게
    const d = observe.focus.clone().sub(HOME);
    cam.yawT = Math.atan2(-d.x, -d.z); cam.pitchT = Math.max(PITCH_MIN, Math.atan2(d.y, Math.hypot(d.x, d.z)));
  }
  document.getElementById('obsHint').classList.toggle('fade', !on);
  audio?.setFocus(on);
}

function pickBird() {
  const sitting = birds.birds.filter(b => b.state !== 'fly_out' && b.state !== 'fly_in');
  if (sitting.length) return sitting.reduce((a, b) => (Math.abs(b.pos.x) < Math.abs(a.pos.x) ? b : a));
  return null;
}

function focusPoint() {
  const b = observe.bird;
  if (b && b.state !== 'gone') return tmpV.set(b.pos.x, b.pos.y + 0.045 * b.size, b.pos.z);
  // 새가 없으면 먹이가 많은 그릇
  let best = null;
  for (const d of feed.dishes) if (!best || d.count + (d.water?.volume || 0) * 1e5 > best.count) best = d;
  if (best) return tmpV.set(best.x, best.y + 0.04, best.z);
  return tmpV.set(0, RAIL.y + 0.05, RAIL.zMid);
}

function updateObserve(dt) {
  // 따라가던 새가 날아가면 잠깐 눈으로 좇다가 다른 새로
  const b = observe.bird;
  if (!b || b.state === 'gone' || (b.state === 'fly_out' && b.t > 0.35)) observe.bird = pickBird();
  else if (!observe.bird) observe.bird = pickBird();
  observe.focusT.copy(focusPoint());
  // 너무 멀리 가면 따라가지 않음 (난간 근처만)
  observe.focusT.y = Math.min(observe.focusT.y, RAIL.y + 0.5);
  observe.focusT.z = Math.max(observe.focusT.z, RAIL.zBack - 0.4);
  observe.focus.lerp(observe.focusT, 1 - Math.exp(-dt * 2.2));
  observe.dist += (observe.distT - observe.dist) * (1 - Math.exp(-dt * 4));
  const cp = Math.cos(observe.pitch);
  cam.posT.set(
    observe.focus.x + Math.sin(observe.yaw) * cp * observe.dist,
    observe.focus.y + Math.sin(observe.pitch) * observe.dist,
    observe.focus.z + Math.cos(observe.yaw) * cp * observe.dist,
  );
  const d = tmpV.copy(observe.focus).sub(cam.pos);
  cam.yawT = Math.atan2(-d.x, -d.z); cam.pitchT = Math.atan2(d.y, Math.hypot(d.x, d.z));
}

// 작은 미리보기 이미지
function thumbnail(object, distance, bright = 1.6) {
  const size = 112;
  const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Scene(); s.environment = scene.environment; s.environmentIntensity = 1.1;
  const light = new THREE.DirectionalLight(0xffffff, bright); light.position.set(0.4, 1, 0.6); s.add(light);
  const clone = object.clone(true); s.add(clone);
  const box = new THREE.Box3().setFromObject(clone), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.001, 10);
  cam.position.set(c.x, c.y + r * distance * 0.9, c.z + r * distance * 1.6); cam.lookAt(c);
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
  renderer.render(s, cam); renderer.setRenderTarget(null);
  const px = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
  rt.dispose();
  const c2 = document.createElement('canvas'); c2.width = c2.height = size;
  const ctx = c2.getContext('2d'), img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) img.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
  ctx.putImageData(img, 0, 0);
  return c2.toDataURL();
}

function feedPile(type) {
  const n = { millet: 160, sunflower: 26, pumpkin: 22, peanut: 16, raisin: 16, walnut: 9, almond: 9 }[type.id] || 16;
  const mesh = new THREE.InstancedMesh(type.geometry(), type.material(), n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(...type.size), p = new THREE.Vector3();
  const spread = type.size[0] * (type.id === 'millet' ? 6 : 3.2);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    p.set(Math.cos(a) * r, (1 - r / spread) * spread * 0.5, Math.sin(a) * r);
    q.setFromEuler(e.set(rand(-0.4, 0.4), rand(0, 6.3), rand(-0.4, 0.4)));
    mesh.setMatrixAt(i, m.compose(p, q, s));
    mesh.setColorAt(i, new THREE.Color(type.colors[i % type.colors.length]));
  }
  return mesh;
}


// ── 그릇 놓기 · 치우기 ──
function dishFits(tpl, x, z, ignore = null) {
  if (x - tpl.profile.R < RAIL.x0 + 0.1 || x + tpl.profile.R > 1.6) return false;
  for (const d of feed.dishes) if (d !== ignore && Math.hypot(d.x - x, d.z - z) < d.R + tpl.profile.R + 0.012) return false;
  for (const b of birds.birds) if (Math.hypot(b.pos.x - x, b.pos.z - z) < tpl.profile.R + 0.03) return false;
  return true;
}

function clampDishZ(tpl, z) {
  const R = tpl.profile.R, lo = RAIL.zBack + Math.min(R, RAIL.depth / 2) * 0.75, hi = RAIL.zFront - Math.min(R, RAIL.depth / 2) * 0.75;
  return Math.min(hi, Math.max(lo, z));
}

function placeDish(typeId, x, z) {
  const tpl = dishTemplates[typeId];
  z = clampDishZ(tpl, z);
  if (feed.dishes.length >= MAX_DISHES) { toast(t('maxDish')); return null; }
  if (!dishFits(tpl, x, z)) return null;
  const object = tpl.object.clone(true);
  const dish = new Dish(tpl.type, object, tpl.profile);
  dish.setPosition(x, z);
  water.attach(dish);
  scene.add(object);
  feed.dishes.push(dish);
  audio?.clatter(tpl.type.sound, panOf(x, RAIL.y, z), nearness(x, RAIL.y, z));
  birds.startle(new THREE.Vector3(x, RAIL.y, z), 0.25, 0.8);
  return dish;
}

function removeDish(dish) {
  audio?.clatter(dish.sound, panOf(dish.x, dish.y, dish.z), nearness(dish.x, dish.y, dish.z), true);
  feed.clearDish(dish);
  scene.remove(dish.object);
  feed.dishes.splice(feed.dishes.indexOf(dish), 1);
  for (const b of birds.birds) if (b.meal && b.meal.dish === dish) birds.flyAway(b, true);
}

function dishAt(point) {
  return feed.dishes.find(d => Math.hypot(d.x - point.x, d.z - point.z) < d.R + 0.01) || null;
}

// ── 입력 ──
function rayFrom(clientX, clientY) {
  ndc.set(clientX / innerWidth * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster;
}

function onRail(p, margin = 0.05) {
  return p && p.x > RAIL.x0 && p.x < RAIL.x1 && p.z > RAIL.zBack - margin && p.z < RAIL.zFront + margin;
}

function look(dx, dy) {
  const k = (camera.fov * Math.PI / 180) / innerHeight;
  if (observe.on) {
    observe.yaw = THREE.MathUtils.clamp(observe.yaw - dx * k * 1.6, -1.0, 1.0);
    observe.pitch = THREE.MathUtils.clamp(observe.pitch + dy * k * 1.2, 0.05, 1.1);
    return;
  }
  const ddx = dx * k * 1.05, ddy = dy * k * 1.05;
  cam.yawT = THREE.MathUtils.clamp(cam.yawT + ddx, -YAW_LIMIT, YAW_LIMIT);
  cam.pitchT = THREE.MathUtils.clamp(cam.pitchT + ddy, PITCH_MIN, PITCH_MAX);
  // 손을 떼도 살짝 미끄러지듯 멈추도록 속도 기억
  const now = performance.now(), dtp = Math.max(8, now - pointer.lastT) / 1000;
  pointer.lastT = now;
  cam.velYaw = cam.velYaw * 0.6 + (ddx / dtp) * 0.4; cam.velPitch = cam.velPitch * 0.6 + (ddy / dtp) * 0.4;
}

function zoom(factor) {
  if (observe.on) observe.distT = THREE.MathUtils.clamp(observe.distT * factor, 0.16, 0.9);
  else cam.fovT = THREE.MathUtils.clamp(cam.fovT * factor, 25, cam.baseFov);
}

function setupInput() {
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  canvas.addEventListener('pointerdown', e => {
    if (!started) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { pointer.mode = 'pinch'; const [a, b] = [...touches.values()]; pointer.pinch = Math.hypot(a.x - b.x, a.y - b.y); return; }
    if (pointer.down) return;
    canvas.setPointerCapture(e.pointerId);
    Object.assign(pointer, { down: true, id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, mode: 'look', over: true, lastT: performance.now() });
    cam.velYaw = cam.velPitch = 0;
    const ray = rayFrom(e.clientX, e.clientY);
    const bird = birds.hit(ray);
    if (bird) {
      if (observe.on) { observe.bird = bird; pointer.mode = 'none'; return; }
      birds.flyAway(bird, true); pointer.mode = 'none'; return;
    }
    if (observe.on || birds.enabled) return;
    const hit = ray.ray.intersectPlane(pourPlane, new THREE.Vector3());
    if (e.button === 0 && (ui.kind === 'feed' || ui.kind === 'water') && hit && onRail(hit, 0.12)) { pointer.mode = 'pour'; }
    else if (e.button === 0 && (ui.kind === 'dish' || ui.kind === 'hand') && hit && onRail(hit)) pointer.mode = 'click';
    canvas.classList.toggle('dragging', pointer.mode === 'look');
  });
  canvas.addEventListener('pointermove', e => {
    pointer.over = true;
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointer.mode === 'pinch' && touches.size === 2) {
      const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      zoom(pointer.pinch / Math.max(1, d)); pointer.pinch = d; return;
    }
    if (pointer.down && e.pointerId !== pointer.id) return;
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    pointer.x = e.clientX; pointer.y = e.clientY;
    if (!pointer.down) return;
    pointer.moved += Math.abs(dx) + Math.abs(dy);
    if (pointer.mode === 'click' && pointer.moved > 8) { pointer.mode = 'look'; canvas.classList.add('dragging'); }
    if (pointer.mode === 'look') look(dx, dy);
  });
  const end = e => {
    touches.delete(e.pointerId);
    if (pointer.mode === 'pinch') { if (touches.size === 0) { pointer.down = false; pointer.mode = null; } return; }
    if (!pointer.down || e.pointerId !== pointer.id) return;
    if (pointer.mode === 'click') {
      const hit = rayFrom(e.clientX, e.clientY).ray.intersectPlane(railPlane, new THREE.Vector3());
      if (hit && ui.kind === 'dish') placeDish(ui.tool, hit.x, hit.z);
      else if (hit && ui.kind === 'hand') { const d = dishAt(hit); if (d) removeDish(d); }
    }
    if (pointer.mode !== 'look' || performance.now() - pointer.lastT > 80) cam.velYaw = cam.velPitch = 0;
    pointer.down = false; pointer.mode = null; canvas.classList.remove('dragging');
    if (e.pointerType === 'touch') pointer.over = false;   // 손가락을 떼면 봉지 · 주전자 숨김
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { if (!pointer.down) pointer.over = false; });
  addEventListener('resize', resize);
  addEventListener('keydown', e => { if (e.key === 'Escape' && observe.on) setObserve(false); });
  document.addEventListener('gesturestart', e => e.preventDefault());
}

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  // 세로 화면에서도 좌우가 너무 좁지 않게 (가로 시야 최소 62°)
  const minH = 62 * Math.PI / 180;
  const vForH = 2 * Math.atan(Math.tan(minH / 2) / camera.aspect) * 180 / Math.PI;
  const prev = cam.baseFov;
  cam.baseFov = Math.min(85, Math.max(55, vForH));
  if (!observe.on && cam.fovT === prev) cam.fovT = cam.baseFov;
  camera.updateProjectionMatrix();
}

startBtn.addEventListener('click', async () => {
  if (!ready) return;
  audio = new AudioEngine(); await audio.resume();
  birds.audio = audio;
  started = true;
  document.getElementById('intro').classList.add('hide');
  document.getElementById('hud').hidden = false;
});

// ── 매 프레임 ──
function hoverPoint() {
  if (!pointer.over || pointer.mode === 'look' || pointer.mode === 'pinch' || observe.on) return null;
  const hover = rayFrom(pointer.x, pointer.y).ray.intersectPlane(pourPlane, new THREE.Vector3());
  if (!hover || !onRail(hover, 0.25) || hover.distanceTo(camera.position) > 2) return null;
  return hover;
}

function updatePour(dt) {
  const type = ui.kind === 'feed' ? ui.tool : null, isWater = ui.kind === 'water';
  for (const id in bags) if (id !== type) bags[id].visible = false;
  if (!isWater) { jug.visible = false; stream.visible = false; }
  const hover = (type || isWater) ? hoverPoint() : null;
  const pouring = pointer.mode === 'pour' && !!hover;
  const prevTilt = pour.tilt;
  pour.tilt += ((pouring ? 1 : 0) - pour.tilt) * (1 - Math.exp(-dt * (pouring ? 5 : 4)));
  if (!type && !isWater) { audio?.pour(0); audio?.water(dt, 0, 0, false, 0); return; }
  const tool = type ? bags[type] : jug;
  tool.visible = !!hover;
  if (!hover) { audio?.pour(0); audio?.water(dt, 0, 0, false, 0); stream.visible = false; pour.seen = false; return; }
  // 처음 나타날 땐 바로 그 자리, 그다음은 부드럽게 따라감
  if (!pour.seen) { pour.target.copy(hover); pour.seen = true; }
  pour.target.lerp(hover, 1 - Math.exp(-dt * 12));
  const pan = panOf(pour.target.x, pour.target.y, pour.target.z);

  if (type) {
    const bag = bags[type], ft = FEED_TYPES.find(f => f.id === type);
    bag.position.set(pour.target.x + 0.01, pour.target.y + 0.12 - pour.tilt * 0.03, pour.target.z + 0.02);
    bag.rotation.set(-0.5 - pour.tilt * 1.75, 0.35, 0.18 + pour.tilt * 0.25);
    audio?.crinkle(Math.min(1, Math.abs(pour.tilt - prevTilt) * 25), pan);
    const flow = pouring ? Math.max(0, (pour.tilt - 0.75) * 4) : 0;
    audio?.pour(flow, ft.tone);
    if (flow > 0) {
      pour.acc += ft.rate * dt * flow;
      while (pour.acc >= 1) {
        pour.acc -= 1;
        const g = feed.spawn(type, bag.position.x + rand(-0.008, 0.008), bag.position.y - 0.005, bag.position.z + rand(-0.008, 0.008));
        g.vz -= 0.08;
      }
      birds.startle(pour.target, 0.1, dt * 3);
    }
    return;
  }

  // 물 붓기
  const target = waterTargetHeight(feed, water, pour.target.x, pour.target.z);
  jug.position.set(pour.target.x, Math.max(target.y, RAIL.y) + 0.11 - pour.tilt * 0.035, pour.target.z);
  jug.rotation.set(0, 0.35, -0.2 - pour.tilt * 1.05);
  jug.updateMatrixWorld(true);
  const flow = pouring ? Math.max(0, (pour.tilt - 0.7) / 0.3) : 0;
  stream.visible = flow > 0.02;
  if (stream.visible) {
    const len = Math.max(0.01, jug.position.y - target.y);
    stream.position.copy(jug.position);
    stream.scale.set(0.0012 + flow * 0.0016, len, 0.0012 + flow * 0.0016);
    stream.userData.wobble(performance.now() / 1000);
    if (target.dish) water.add(target.dish, POUR_RATE * flow * dt);
    birds.startle(pour.target, 0.1, dt * 3);
  }
  audio?.water(dt, flow, target.dish ? water.fill(target.dish) : 0, !!target.dish, pan);
}

function updateGhost() {
  if (!ghost) return;
  let show = false;
  if (pointer.over && (!pointer.down || pointer.mode === 'click') && !observe.on) {
    const hit = rayFrom(pointer.x, pointer.y).ray.intersectPlane(railPlane, new THREE.Vector3());
    if (hit && onRail(hit, 0.1)) {
      const z = clampDishZ(ghost.tpl, hit.z);
      ghost.object.position.set(hit.x, RAIL.y + 0.001, z);
      show = feed.dishes.length < MAX_DISHES && dishFits(ghost.tpl, hit.x, z);
    }
  }
  ghost.object.visible = show;
}

function updateCamera(dt) {
  if (observe.on) updateObserve(dt);
  else if (!pointer.down) {
    // 손을 뗀 뒤 관성
    cam.yawT = THREE.MathUtils.clamp(cam.yawT + cam.velYaw * dt, -YAW_LIMIT, YAW_LIMIT);
    cam.pitchT = THREE.MathUtils.clamp(cam.pitchT + cam.velPitch * dt, PITCH_MIN, PITCH_MAX);
    const decay = Math.exp(-dt * 5); cam.velYaw *= decay; cam.velPitch *= decay;
  }
  const rot = 1 - Math.exp(-dt * (observe.on ? 5 : 10));
  const prevYaw = cam.yaw, prevPitch = cam.pitch;
  cam.yaw += (cam.yawT - cam.yaw) * rot;
  cam.pitch += (cam.pitchT - cam.pitch) * rot;
  cam.pos.lerp(cam.posT, 1 - Math.exp(-dt * 2.4));
  cam.fov += (cam.fovT - cam.fov) * (1 - Math.exp(-dt * 3));
  camera.position.copy(cam.pos);
  camera.rotation.set(cam.pitch, cam.yaw, 0);
  if (Math.abs(camera.fov - cam.fov) > 0.01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
  // 갑자기 크게 고개를 돌리면 새가 놀람 (관찰 모드는 조용히 움직이므로 제외)
  const speed = Math.hypot(cam.yaw - prevYaw, cam.pitch - prevPitch) / Math.max(dt, 1e-3);
  cam.angSpeed += (speed - cam.angSpeed) * Math.min(1, dt * 8);
  if (!observe.on && cam.angSpeed > 2.2) birds.startle(null, 0, dt * 1.5);
}

const clock = new THREE.Clock();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 20);
  if (ready) {
    updateCamera(dt);
    const wind = audio ? audio.update(dt) : 0.3;
    updatePour(dt);
    updateGhost();
    if (started) updateGuide();
    feed.update(dt);
    water.update(dt);
    birds.update(dt, wind);
  }
  renderer.render(scene, camera);
}

resize();
cam.fov = cam.fovT = cam.baseFov;
init().catch(err => { console.error(err); startBtn.textContent = t('loadFail'); });
frame();
