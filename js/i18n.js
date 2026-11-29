// 한국어 / English
const STRINGS = {
  ko: {
    title: '모이 한 줌',
    lede: '숲이 보이는 베란다 난간에 그릇을 놓고 모이와 물을 담아 두세요.<br>준비가 끝나면 새가 날아와 먹고 가요.',
    sound: '🎧 이어폰을 끼고 하는 걸 추천해요. 모이 쏟는 소리, 새가 콕콕 쪼는 소리가 훨씬 생생해요.',
    loading: '불러오는 중…', start: '베란다로 나가기', loadFail: '불러오지 못했어요',
    credits: '새 모델: Assets_Animated · kenchoo (Sketchfab, CC BY 4.0) · 배경·소품: Poly Haven (CC0) · <a href="CREDITS.md" target="_blank" rel="noopener">자세히</a>',
    tabDish: '그릇', tabFeed: '모이·물',
    hand: '치우기', observe: '관찰하기', water: '물 주전자',
    ready: '준비 완료', readySub: '새 부르기', again: '다시 준비', againSub: '그릇 채우기',
    step1: '① 그릇을 고르고 난간 위를 눌러 놓아요 · 여러 개(최대 5개) 놓아도 돼요',
    step2: '그릇을 다 놓았으면 <b>② 모이·물</b>에서 골라 그릇 위를 꾹 눌러요 · 그릇마다 다른 모이나 물을 담아도 돼요',
    step3: '다 담았으면 <b>준비 완료</b>를 눌러 새를 불러요 · 더 담아도 돼요',
    maxDish: '그릇은 5개까지 놓을 수 있어요',
    handHint: '치울 그릇을 눌러요',
    step4: '조용히 기다리면 새가 날아와요 · 🔭 관찰하기로 가까이 볼 수 있어요',
    stepDone: '빈 곳을 끌면 둘러볼 수 있어요',
    needFood: '그릇에 모이나 물을 담아 주세요', waiting: '조용히 기다리면 새가 날아와요', reset: '새들이 돌아갔어요. 그릇을 다시 채워 보세요',
    noDish: '먼저 그릇을 난간에 놓아 주세요',
    obsHint: '새를 누르면 그 새를 따라가요 · 끌어서 각도 바꾸기 · 두 손가락이나 휠로 확대',
    back: '← 돌아가기',
    dish: { plastic: '플라스틱 통', glass: '유리 접시', ceramic: '사기 종지', woodbowl: '나무 그릇', woodplate: '나무 접시' },
    feed: { sunflower: '해바라기씨', millet: '좁쌀', peanut: '땅콩', pumpkin: '호박씨', walnut: '호두', almond: '아몬드', raisin: '건포도' },
    bagSub: '새 모이',
  },
  en: {
    title: 'A Handful of Seeds',
    lede: 'Set bowls on a balcony railing overlooking the forest and fill them with seeds and water.<br>When you’re ready, birds fly in to eat.',
    sound: '🎧 Earphones recommended — the pouring seeds and pecking beaks sound so much better.',
    loading: 'Loading…', start: 'Step onto the balcony', loadFail: 'Couldn’t load',
    credits: 'Bird models: Assets_Animated · kenchoo (Sketchfab, CC BY 4.0) · Scenery & props: Poly Haven (CC0) · <a href="CREDITS.md" target="_blank" rel="noopener">Details</a>',
    tabDish: 'Bowls', tabFeed: 'Seeds & Water',
    hand: 'Remove', observe: 'Observe', water: 'Water jug',
    ready: 'Ready', readySub: 'Call birds', again: 'Refill', againSub: 'Set up again',
    step1: '① Pick a bowl and tap the railing to place it · You can place several (up to 5)',
    step2: 'Done placing bowls? Pick from <b>② Seeds & Water</b> and press and hold over a bowl · Mix different seeds and water across bowls',
    step3: 'All set? Tap <b>Ready</b> to call the birds · Feel free to add more first',
    maxDish: 'You can place up to 5 bowls',
    handHint: 'Tap a bowl to remove it',
    step4: 'Wait quietly and birds will come · 🔭 Observe to see them up close',
    stepDone: 'Drag empty space to look around',
    needFood: 'Fill a bowl with seeds or water first', waiting: 'Wait quietly — birds are on their way', reset: 'The birds flew off. Fill the bowls again',
    noDish: 'Place a bowl on the railing first',
    obsHint: 'Tap a bird to follow it · Drag to change angle · Pinch or scroll to zoom',
    back: '← Back',
    dish: { plastic: 'Plastic tub', glass: 'Glass dish', ceramic: 'Ceramic bowl', woodbowl: 'Wooden bowl', woodplate: 'Wooden plate' },
    feed: { sunflower: 'Sunflower', millet: 'Millet', peanut: 'Peanut', pumpkin: 'Pumpkin seed', walnut: 'Walnut', almond: 'Almond', raisin: 'Raisin' },
    bagSub: 'BIRD SEED',
  },
};

let lang = localStorage.getItem('moi-lang') || ((navigator.language || '').toLowerCase().startsWith('ko') ? 'ko' : 'en');
if (!STRINGS[lang]) lang = 'ko';
const listeners = new Set();

export const t = key => key.split('.').reduce((o, k) => (o ? o[k] : undefined), STRINGS[lang]) ?? key;
export const getLang = () => lang;
export function setLang(next) {
  if (!STRINGS[next] || next === lang) return;
  lang = next; localStorage.setItem('moi-lang', next);
  document.documentElement.lang = next;
  listeners.forEach(fn => fn(next));
}
export const onLang = fn => listeners.add(fn);

// data-i18n 속성이 있는 요소의 글자를 현재 언어로 (HTML 허용 문구는 data-i18n-html)
export function applyStatic() {
  document.documentElement.lang = lang;
  document.title = lang === 'ko' ? '모이 한 줌 — 베란다 새 모이 주기' : 'A Handful of Seeds — balcony bird feeding';
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll('.lang button').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
}
