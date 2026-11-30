// 한국어 / English
const STRINGS = {
  ko: {
    title: '모이 한 줌',
    lede: '숲이 내려다보이는 베란다예요.<br>난간에 그릇을 놓고 모이랑 물을 담아 두면 새들이 와서 먹고 가요.',
    sound: '🎧 이어폰을 끼고 해 보세요. 모이 쏟는 소리랑 새가 콕콕 쪼는 소리가 정말 좋아요.',
    loading: '불러오는 중…', start: '베란다로 나가기', loadFail: '불러오지 못했어요',
    credits: '새 모델: Assets_Animated · kenchoo (Sketchfab, CC BY 4.0) · 배경·소품: Poly Haven (CC0) · <a href="CREDITS.md" target="_blank" rel="noopener">자세히</a>',
    tabDish: '그릇', tabFeed: '모이·물',
    hand: '치우기', observe: '관찰하기', water: '물 주전자',
    ready: '준비 완료', readySub: '새 부르기', again: '다시 준비', againSub: '그릇 채우기',
    step1: '먼저 그릇부터 놓아 볼까요? 마음에 드는 걸 골라 난간을 눌러 주세요. 다섯 개까지 놓을 수 있어요.',
    step2: '그릇을 다 놓았으면 <b>모이·물</b>에서 하나 골라 그릇 위를 꾹 눌러 보세요. 그릇마다 다른 걸 담아도 좋아요.',
    step3: '이 정도면 충분해요! <b>준비 완료</b>를 누르면 새들이 찾아와요.',
    maxDish: '그릇은 다섯 개까지만 놓을 수 있어요',
    handHint: '치우고 싶은 그릇을 눌러 주세요',
    step4: '쉿, 조용히 기다려 보세요. 🔭 관찰하기로 가까이서 볼 수도 있어요.',
    stepDone: '빈 곳을 끌면 주위를 둘러볼 수 있어요',
    needFood: '아직 그릇이 비어 있어요. 모이나 물을 먼저 담아 주세요', waiting: '새들이 오고 있어요…', reset: '새들이 다 날아갔어요. 그릇을 다시 채워 볼까요?',
    noDish: '그릇을 먼저 놓아 주세요',
    obsHint: '새를 누르면 그 새를 따라가요. 끌면 각도가 바뀌고, 두 손가락이나 휠로 확대할 수 있어요',
    back: '← 돌아가기',
    dish: { plastic: '플라스틱 통', glass: '유리 접시', ceramic: '사기 종지', woodbowl: '나무 그릇', woodplate: '나무 접시' },
    feed: { sunflower: '해바라기씨', millet: '좁쌀', peanut: '땅콩', pumpkin: '호박씨', walnut: '호두', almond: '아몬드', raisin: '건포도' },
    bagSub: '새 모이',
  },
  en: {
    title: 'A Handful of Seeds',
    lede: 'A quiet balcony overlooking the forest.<br>Set out a few bowls with seeds and water, and the birds will drop by for a bite.',
    sound: '🎧 Try it with earphones — the pouring seeds and tiny pecks sound lovely.',
    loading: 'Loading…', start: 'Step onto the balcony', loadFail: 'Couldn’t load',
    credits: 'Bird models: Assets_Animated · kenchoo (Sketchfab, CC BY 4.0) · Scenery & props: Poly Haven (CC0) · <a href="CREDITS.md" target="_blank" rel="noopener">Details</a>',
    tabDish: 'Bowls', tabFeed: 'Seeds & Water',
    hand: 'Remove', observe: 'Observe', water: 'Water jug',
    ready: 'Ready', readySub: 'Call birds', again: 'Refill', againSub: 'Set up again',
    step1: 'Let’s start with a bowl. Pick one you like and tap the railing to set it down. You can place up to five.',
    step2: 'Done with bowls? Pick something from <b>Seeds & Water</b> and hold it over a bowl to pour. Each bowl can have something different.',
    step3: 'Looks good! Tap <b>Ready</b> and the birds will start coming.',
    maxDish: 'Five bowls is the limit',
    handHint: 'Tap the bowl you want to take away',
    step4: 'Shh, just wait a moment. Try 🔭 Observe to watch them up close.',
    stepDone: 'Drag an empty spot to look around',
    needFood: 'The bowls are still empty — add some seeds or water first', waiting: 'The birds are on their way…', reset: 'The birds have flown off. Want to refill the bowls?',
    noDish: 'Set a bowl down first',
    obsHint: 'Tap a bird to follow it. Drag to change the angle, pinch or scroll to zoom',
    back: '← Back',
    dish: { plastic: 'Plastic tub', glass: 'Glass dish', ceramic: 'Ceramic bowl', woodbowl: 'Wooden bowl', woodplate: 'Wooden plate' },
    feed: { sunflower: 'Sunflower', millet: 'Millet', peanut: 'Peanut', pumpkin: 'Pumpkin seed', walnut: 'Walnut', almond: 'Almond', raisin: 'Raisin' },
    bagSub: 'BIRD SEED',
  },
};

// 주소의 ?lang= (심심풀이닷컴이 넘겨줌, 한국어 말고는 영어로) → 저장된 선택 → 브라우저 언어
const urlLang = (new URLSearchParams(location.search).get('lang') || '').toLowerCase().slice(0, 2);
let lang = (urlLang ? (urlLang === 'ko' ? 'ko' : 'en') : null) || localStorage.getItem('moi-lang') || ((navigator.language || '').toLowerCase().startsWith('ko') ? 'ko' : 'en');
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
