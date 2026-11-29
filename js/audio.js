// 소리: 전부 코드로 합성 (녹음 파일 없음)
// - 숲 바람 · 멀리 새소리 (은은하게)
// - 알갱이가 그릇에 떨어지는 소리: 그릇 재질마다 다르게
// - 쪼는 소리 · 날갯짓 · 가까운 새 울음
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class AudioEngine {
  constructor() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = noise;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.002; comp.release.value = 0.12;
    comp.connect(ctx.destination);
    this.fx = ctx.createGain(); this.fx.gain.value = 1.15; this.fx.connect(comp);
    this.ambient = ctx.createGain(); this.ambient.gain.value = 0.2; this.ambient.connect(comp);
    // 가까운 새 소리 (울음 · 날갯짓)
    this.near = ctx.createGain(); this.near.gain.value = 0.55; this.near.connect(comp);
    this.lastImpact = 0; this.impactBudget = 0;
    this.ambBase = 0.2; this.busy = 0;

    this.windLow = this.loopNoise('lowpass', 320, 0.7);
    this.windHigh = this.loopNoise('bandpass', 1300, 0.5);
    this.leaves = this.loopNoise('highpass', 4200, 0.4);
    this.pourHiss = this.loopNoise('bandpass', 5200, 0.8, this.fx);
    this.timers = { bird: rand(1, 3), far: rand(5, 12), woodpecker: rand(30, 60), crow: rand(25, 50) };
    this.wind = { value: 0.3, target: 0.3, timer: 3 };

    // 먼 새소리 버스: 고음을 살짝 줄이고 숲 메아리
    this.birds = ctx.createGain();
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 6000;
    const echo = ctx.createDelay(0.6); echo.delayTime.value = 0.19;
    const echoGain = ctx.createGain(); echoGain.gain.value = 0.28;
    const echoTone = ctx.createBiquadFilter(); echoTone.type = 'lowpass'; echoTone.frequency.value = 2800;
    this.birds.connect(tone).connect(this.ambient);
    tone.connect(echo).connect(echoTone).connect(echoGain).connect(this.ambient);
    echoGain.connect(echo);
  }

  resume() { return this.ctx.resume(); }

  applyAmbient() {
    this.ambient.gain.setTargetAtTime(this.ambBase * (this.busy ? 0.5 : 1), this.ctx.currentTime, 0.5);
  }

  // 관찰 모드: 주변 소리는 낮추고, 새 · 그릇 · 모이 소리를 가까이 듣는 것처럼 키움
  setFocus(on) {
    const t = this.ctx.currentTime;
    this.ambBase = on ? 0.075 : 0.2;
    this.applyAmbient();
    this.near.gain.setTargetAtTime(on ? 1.15 : 0.55, t, 0.6);
    this.fx.gain.setTargetAtTime(on ? 1.5 : 1.15, t, 0.6);
  }

  loopNoise(type, freq, q, dest = this.ambient) {
    const { ctx } = this;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    src.playbackRate.value = rand(0.9, 1.1);
    const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(dest);
    src.start(0, Math.random() * 2);
    return { gain, filter };
  }

  set(node, value, time = 0.6) { node.gain.setTargetAtTime(value, this.ctx.currentTime, time); }

  // 짧은 노이즈 알갱이
  click(t, dur, freq, q, gain, pan, type = 'bandpass', dest = this.fx) {
    const { ctx } = this;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const filter = ctx.createBiquadFilter(); filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t); env.gain.linearRampToValueAtTime(gain, t + 0.001);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
    src.connect(filter).connect(env).connect(p).connect(dest);
    src.start(t, Math.random() * 2.5, dur + 0.02);
  }

  // 짧게 울리는 음 (유리 · 사기 그릇의 '팅')
  ring(t, freq, dur, gain, pan, dest = this.fx) {
    const { ctx } = this;
    const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(dest);
    for (const [mult, level, decay] of [[1, 1, 1], [2.76, 0.45, 0.55], [5.4, 0.2, 0.3]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * level, t + 0.001);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * decay);
      o.connect(g).connect(p); o.start(t); o.stop(t + dur + 0.02);
    }
  }

  // 공명하는 짧은 울림 (플라스틱 통 · 나무의 '통/톡')
  body(t, freq, q, dur, gain, pan) {
    this.click(t, dur, freq, q, gain, pan);
  }

  // 알갱이가 어딘가에 떨어짐 — 가까이서 녹음한 ASMR 처럼 또렷하게.
  // strength 0~1, pan -1~1, tone: 모이 종류별 소리 성격, near: 가까울수록 1
  impact(sound, strength, pan, tone = {}, near = 1) {
    const { ctx } = this;
    const now = ctx.currentTime;
    this.impactBudget = Math.min(8, this.impactBudget + (now - this.lastImpact) * 140);
    this.lastImpact = now;
    if (this.impactBudget < 1 || sound === 'floor') return;
    this.impactBudget -= 1;
    const { click = 0.8, pitch = 1, weight = 1, soft = 0 } = tone;
    const t = now + rand(0, 0.004);
    const v = (0.18 + strength * 0.6) * (0.55 + weight * 0.45) * rand(0.75, 1.1) * Math.min(1.6, near);
    pan = clamp(pan + rand(-0.06, 0.06), -1, 1);
    // 1) 맨 처음 '틱' (껍질이 딱딱할수록 또렷)
    if (click > 0.2) this.click(t, 0.0035, rand(5500, 8500) * Math.min(1.2, pitch), 0.9, v * 0.45 * click, pan, 'highpass');
    // 2) 말랑한 것(건포도)은 '툭'
    if (soft > 0.5) { this.click(t, 0.03, rand(280, 420), 1.2, v * 0.8, pan, 'lowpass'); return; }
    // 3) 그릇 재질의 울림
    switch (sound) {
      case 'glass':
        this.ring(t, rand(3600, 5200) * (0.9 + pitch * 0.1), rand(0.14, 0.26), v * 0.075, pan);
        this.click(t, 0.008, 6800, 2, v * 0.3, pan);
        break;
      case 'ceramic':
        this.ring(t, rand(2600, 3500) * (0.9 + pitch * 0.1), rand(0.07, 0.12), v * 0.06, pan);
        this.click(t, 0.012, 4600, 2.5, v * 0.35, pan);
        break;
      case 'plastic':
        this.body(t, rand(1700, 2300) * (0.85 + pitch * 0.15), 3, 0.018, v * 0.6, pan);
        this.body(t, rand(850, 1050), 9, 0.045, v * 0.35, pan);   // 통 속이 비어 '통' 울림
        break;
      case 'wood':
        this.body(t, rand(950, 1300) * (0.85 + pitch * 0.15), 3.5, 0.02, v * 0.65, pan);
        this.body(t, rand(420, 520), 6, 0.035, v * 0.25 * weight, pan);
        break;
      case 'rail':
        this.body(t, rand(650, 900) * (0.85 + pitch * 0.15), 3, 0.028, v * 0.65, pan);
        break;
      case 'grain': {
        // 모이 더미 위: 자잘하게 '사락' 여러 번
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) this.click(t + i * rand(0.003, 0.009), 0.006, rand(3000, 6000) * pitch, 1.5, v * 0.35 * (1 - i / n), clamp(pan + rand(-0.1, 0.1), -1, 1));
        break;
      }
      default: break;
    }
  }

  // 쏟는 중: 봉지 속 알갱이가 흘러내리는 '사르르' + 봉지 종이 바스락
  pour(amount, tone = {}) {
    const p = tone.pitch || 1;
    this.set(this.pourHiss.gain, amount * 0.07, 0.08);
    this.pourHiss.filter.frequency.setTargetAtTime(3200 * Math.min(1.5, p), this.ctx.currentTime, 0.1);
    // 쏟는 동안 주변 소리를 살짝 낮춤
    this.busy = amount > 0.05 ? 1 : 0; this.applyAmbient();
  }

  // 봉지 종이 구겨지는 소리 (기울일 때)
  crinkle(amount, pan) {
    const t = this.ctx.currentTime;
    const n = Math.round(amount * 3);
    for (let i = 0; i < n; i++) this.click(t + rand(0, 0.03), rand(0.006, 0.02), rand(2200, 7000), rand(1, 3), rand(0.05, 0.14) * amount, clamp(pan + rand(-0.15, 0.15), -1, 1));
  }

  // ── 물 ──
  // 물방울 '퐁': 짧은 사인이 위로 미끄러짐 (공명 공기방울 소리)
  bloop(t, freq, gain, pan, dur = 0.03) {
    const { ctx } = this;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * rand(1.5, 2.2), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
    o.connect(g).connect(p).connect(this.fx); o.start(t); o.stop(t + dur + 0.01);
  }

  // 붓는 중 소리. amount 0~1, fill: 그릇이 찬 정도 (찰수록 '졸졸' 음이 올라감), onDish: 그릇에 붓는지
  water(dt, amount, fill, onDish, pan) {
    if (!this.stream) {
      this.stream = this.loopNoise('bandpass', 1800, 0.9, this.fx);
      this.streamLow = this.loopNoise('lowpass', 500, 0.7, this.fx);
      this.bubbleAcc = 0;
    }
    const now = this.ctx.currentTime;
    this.set(this.stream.gain, amount * (onDish ? 0.05 : 0.09), 0.06);
    this.set(this.streamLow.gain, amount * (onDish ? 0.12 * (1 - fill * 0.6) : 0.05), 0.06);
    this.stream.filter.frequency.setTargetAtTime(onDish ? 1400 + fill * 1600 : 2600, now, 0.15);
    this.busy = amount > 0.05 ? 1 : 0; this.applyAmbient();
    if (amount < 0.05) return;
    this.bubbleAcc += dt * amount * (onDish ? 38 : 22);
    while (this.bubbleAcc >= 1) {
      this.bubbleAcc -= 1;
      const t = now + rand(0, 0.025);
      if (onDish) this.bloop(t, (380 + fill * 1300) * rand(0.8, 1.3), rand(0.02, 0.06), pan + rand(-0.08, 0.08), rand(0.02, 0.05));
      else this.click(t, 0.02, rand(900, 2200), 1.2, rand(0.06, 0.14), pan); // 나무 위로 튀는 물
    }
  }

  // 물에 무언가 떨어짐 · 새가 물 마심
  plip(pan, size = 1) {
    const t = this.ctx.currentTime;
    this.bloop(t, rand(700, 1100) / size, 0.07 * size, pan, 0.04);
    this.click(t, 0.012, 2500, 1, 0.06 * size, pan);
  }

  // 목욕 첨벙: 날개로 물을 치는 빠른 첨벙첨벙
  bathSplash(pan, near = 1, power = 1) {
    const t0 = this.ctx.currentTime, v = Math.min(1.6, near) * power;
    const n = Math.round(rand(9, 15));
    for (let i = 0; i < n; i++) {
      const t = t0 + i * rand(0.022, 0.04), p = clamp(pan + rand(-0.12, 0.12), -1, 1);
      this.click(t, rand(0.02, 0.05), rand(1200, 3800), rand(0.8, 1.6), rand(0.08, 0.18) * v, p, 'bandpass', this.near);
      if (Math.random() < 0.6) this.bloop(t + rand(0, 0.015), rand(600, 1400), rand(0.02, 0.05) * v, p, rand(0.02, 0.04));
    }
    this.flap(pan, Math.round(n * 0.6), 22, 0.35 * power);
  }

  // 부리로 쪼는 소리 (그릇에 부리가 닿는 '톡')
  peck(sound, pan, near = 1) {
    const t = this.ctx.currentTime, v = Math.min(1.6, near);
    const f = { glass: 4200, ceramic: 3000, plastic: 1900, wood: 1200, rail: 900, grain: 3600 }[sound] || 2500;
    if (sound === 'glass' || sound === 'ceramic') this.ring(t, f, 0.06, 0.03 * v, pan);
    this.click(t, 0.012, f, 2, 0.16 * v, pan);
    this.click(t + 0.001, 0.006, 6500, 1, 0.07 * v, pan, 'highpass');
  }

  // 먹는 소리: 씨앗 껍질 '딱' 까고 오물오물 · 견과는 '와작' · 건포도는 말랑
  munch(tone = {}, pan, near = 1, size = 1) {
    const t0 = this.ctx.currentTime + 0.05, v = Math.min(1.6, near) * 0.9;
    const { click = 0.8, pitch = 1, weight = 1, soft = 0 } = tone;
    if (soft > 0.5) {
      for (let i = 0; i < 3; i++) this.click(t0 + i * rand(0.07, 0.1), 0.035, rand(500, 800), 1.5, 0.07 * v, pan, 'bandpass', this.near);
      return;
    }
    // 껍질/알갱이 깨지는 '딱' (단단할수록 또렷, 클수록 낮게)
    const crack = rand(2600, 4200) * pitch / Math.sqrt(weight);
    this.click(t0, 0.006, crack, 2.5, 0.28 * click * v, pan, 'bandpass', this.near);
    this.click(t0 + 0.004, 0.012, crack * 0.6, 1.2, 0.12 * v, pan, 'bandpass', this.near);
    // 오물오물: 작은 바삭임 몇 번 (견과는 더 여러 번 · 묵직하게)
    const chews = Math.round(rand(2, 3) + weight * 1.5);
    let t = t0 + rand(0.06, 0.09);
    for (let i = 0; i < chews; i++) {
      const n = 2 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) this.click(t + k * rand(0.004, 0.01), 0.008, rand(1800, 4500) * pitch / Math.sqrt(weight), 1.3, rand(0.04, 0.09) * v * (1 - i / chews * 0.5), pan, 'bandpass', this.near);
      t += rand(0.07, 0.12) * (0.8 + size * 0.2);
    }
  }

  // 물 마시는 소리: 부리를 담갔다 빼며 '쪽'
  sip(pan, near = 1) {
    const t = this.ctx.currentTime + 0.03, v = Math.min(1.6, near);
    this.bloop(t, rand(900, 1300), 0.04 * v, pan, 0.03);
    this.click(t + 0.03, 0.02, 1500, 3, 0.05 * v, pan, 'bandpass', this.near);
  }

  // 그릇을 내려놓을 때 '달그락': 바닥에 닿고 몇 번 잦아드는 덜컥임
  clatter(material, pan, near = 1, lift = false) {
    const t0 = this.ctx.currentTime, v = Math.min(1.6, near);
    const hits = lift ? 1 : Math.round(rand(3, 5));
    let t = t0, gap = rand(0.045, 0.07), amp = lift ? 0.4 : 1;
    for (let i = 0; i < hits; i++) {
      const p = clamp(pan + rand(-0.05, 0.05), -1, 1), a = amp * v;
      switch (material) {
        case 'glass':
          this.ring(t, rand(2600, 3400), 0.25, 0.06 * a, p);
          this.click(t, 0.01, 5200, 2, 0.35 * a, p);
          break;
        case 'ceramic':
          this.ring(t, rand(1900, 2500), 0.16, 0.06 * a, p);
          this.click(t, 0.012, 3800, 2, 0.4 * a, p);
          this.click(t, 0.03, 600, 2, 0.15 * a, p);
          break;
        case 'plastic':
          this.click(t, 0.025, rand(1100, 1500), 3, 0.5 * a, p);
          this.click(t, 0.05, rand(500, 650), 6, 0.3 * a, p);
          break;
        default: // 나무
          this.click(t, 0.03, rand(700, 950), 3.5, 0.6 * a, p);
          this.click(t, 0.05, rand(240, 320), 3, 0.3 * a, p);
          this.click(t, 0.008, 3000, 1, 0.12 * a, p);
      }
      t += gap; gap *= rand(0.55, 0.75); amp *= rand(0.45, 0.6);
    }
  }

  // 날갯짓: 짧은 바람 소리 덩어리를 빠르게 반복
  flap(pan, beats = 8, rate = 15, vol = 0.5) {
    const t0 = this.ctx.currentTime;
    for (let i = 0; i < beats; i++) {
      const t = t0 + i / rate + rand(-0.004, 0.004), fade = 1 - i / beats * 0.6;
      this.click(t, 0.05, rand(500, 800), 0.8, vol * 0.35 * fade, pan, 'bandpass', this.near);
      this.click(t, 0.03, 2200, 0.7, vol * 0.12 * fade, pan, 'bandpass', this.near);
    }
  }

  chirp(t, a, b, dur, vol, pan, dest = this.birds) {
    const { ctx } = this;
    const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(dest);
    for (const [mult, level] of [[1, 1], [2, 0.16]]) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(a * mult, t); o.frequency.exponentialRampToValueAtTime(b * mult, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * level, t + Math.min(0.008, dur * 0.3));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(p); o.start(t); o.stop(t + dur + 0.02);
    }
  }

  // 새 울음 패턴. voice: 'robin'(맑고 떨어지는 노래) · 'tit'(쯔삐) · 'sparrow'(짹) · 'coo'(비둘기)
  song(voice, pan, vol, dest = this.birds) {
    const t0 = this.ctx.currentTime + 0.02;
    if (voice === 'robin') {
      const n = Math.round(rand(5, 9));
      let t = t0;
      for (let i = 0; i < n; i++) {
        const f = rand(2600, 6800), dur = rand(0.05, 0.14);
        this.chirp(t, f, f * rand(0.75, 1.25), dur, vol * rand(0.6, 1), pan, dest);
        if (Math.random() < 0.35) { // 빠른 떨림
          for (let k = 0; k < 4; k++) this.chirp(t + dur + k * 0.03, f * 1.1, f * 0.9, 0.025, vol * 0.5, pan, dest);
          t += 0.12;
        }
        t += dur + rand(0.03, 0.09);
      }
    } else if (voice === 'tit') {
      const n = Math.round(rand(3, 5)), hi = rand(6200, 7000), lo = rand(4200, 4800);
      for (let i = 0; i < n; i++) {
        const t = t0 + i * 0.24;
        this.chirp(t, hi, hi * 0.96, 0.07, vol * 0.8, pan, dest);
        this.chirp(t + 0.09, lo, lo * 0.97, 0.09, vol * 0.8, pan, dest);
      }
    } else if (voice === 'coo') {
      // 구구- 구우: 낮은 사인 + 약간의 떨림
      const { ctx } = this;
      const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(dest);
      [[0, 0.32], [0.45, 0.2], [0.7, 0.45]].forEach(([dt, dur]) => {
        const t = t0 + dt;
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(rand(420, 460), t); o.frequency.linearRampToValueAtTime(rand(360, 390), t + dur);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * 1.4, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(f).connect(g).connect(p); o.start(t); o.stop(t + dur + 0.05);
      });
    } else {
      const n = Math.round(rand(2, 4));
      for (let i = 0; i < n; i++) this.chirp(t0 + i * rand(0.11, 0.19), rand(5200, 6200), rand(3600, 4200), rand(0.035, 0.06), vol, pan, dest);
    }
  }

  // 까마귀 '까악'
  crow(pan, vol) {
    const { ctx } = this, t0 = ctx.currentTime + 0.02;
    const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(this.birds);
    for (let i = 0; i < Math.round(rand(2, 4)); i++) {
      const t = t0 + i * rand(0.35, 0.5), dur = rand(0.22, 0.3);
      const saw = ctx.createOscillator(); saw.type = 'sawtooth';
      saw.frequency.setValueAtTime(rand(560, 640), t); saw.frequency.linearRampToValueAtTime(rand(430, 480), t + dur);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 1.6;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      saw.connect(bp).connect(g).connect(p); saw.start(t); saw.stop(t + dur + 0.02);
    }
  }

  // 딱따구리: 멀리서 '따르르르'
  woodpecker(pan) {
    const t0 = this.ctx.currentTime;
    const n = Math.round(rand(14, 22));
    for (let i = 0; i < n; i++) this.click(t0 + i * 0.045, 0.02, rand(900, 1100), 3, 0.18 * (1 - i / n * 0.5), pan, 'bandpass', this.birds);
  }

  // 바람 세기 0~1 (나무 흔들림과 같이 씀)
  update(dt) {
    const w = this.wind;
    w.timer -= dt;
    if (w.timer <= 0) { w.timer = rand(3, 9); w.target = Math.random() < 0.25 ? rand(0.6, 1) : rand(0.12, 0.45); }
    w.value += (w.target - w.value) * Math.min(1, dt / 2.5);
    const now = this.ctx.currentTime;
    this.set(this.windLow.gain, 0.3 + w.value * 0.8);
    this.windLow.filter.frequency.setTargetAtTime(220 + w.value * 300, now, 0.8);
    this.set(this.windHigh.gain, 0.05 + w.value * 0.22);
    this.set(this.leaves.gain, 0.04 + w.value * 0.3);
    const T = this.timers;
    for (const k in T) T[k] -= dt;
    if (T.bird <= 0) { T.bird = rand(2.5, 7); this.song(['robin', 'tit', 'sparrow', 'robin'][Math.floor(rand(0, 4))], rand(-0.9, 0.9), rand(0.02, 0.045)); }
    if (T.far <= 0) { T.far = rand(6, 14); this.song('tit', rand(-1, 1), rand(0.012, 0.022)); }
    if (T.woodpecker <= 0) { T.woodpecker = rand(40, 90); this.woodpecker(rand(-0.9, 0.9)); }
    if (T.crow <= 0) { T.crow = rand(30, 70); this.crow(rand(-0.9, 0.9), rand(0.025, 0.04)); }
    return w.value;
  }
}
