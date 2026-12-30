// 촬영 옵션 프리셋. 이 기기의 브라우저 저장소에만 보관한다.
import { FILMS } from './film.js';

// 순서는 화면에 나오는 순서.
const LEVEL = { min: -5, max: 5, step: 1, def: 0, show: (v) => (v > 0 ? `+${v}` : `${v}`) };
const SHIFT = { ...LEVEL, min: -9, max: 9 };
export const CONTROLS = {
  grain: { label: '그레인', choices: { off: 'Off', weak: 'Weak', medium: 'Medium', strong: 'Strong' }, def: 'weak' },
  chrome: { label: '컬러 크롬', choices: { off: 'Off', on: 'On' }, def: 'off' },
  wbR: { label: 'WB R', name: '화이트 밸런스 빨강', ...SHIFT },
  wbB: { label: 'WB B', name: '화이트 밸런스 파랑', ...SHIFT },
  dr: { label: 'DR', name: '다이나믹 레인지', choices: { 100: '100%', 200: '200%', 400: '400%' }, def: '100' },
  color: { label: '색농도', ...LEVEL },
  sharp: { label: '샤프니스', ...LEVEL },
  noise: { label: '노이즈 감소', ...LEVEL },
  clarity: { label: '선명도', ...LEVEL },
  strength: { label: '필름 강도', min: 0, max: 100, step: 5, def: 100, show: (v) => `${v}` },
  exposure: { label: '밝기', min: -15, max: 15, step: 1, def: 0, show: (v) => (v > 0 ? '+' : '') + (v / 10).toFixed(1) },
  vignette: { label: '비네팅', min: 0, max: 100, step: 5, def: 0, show: (v) => `${v}` },
};
export const showValue = (k, v) => CONTROLS[k].choices?.[v] ?? CONTROLS[k].show(v);

const DEFAULTS = {
  film: 'paris', ...Object.fromEntries(Object.entries(CONTROLS).map(([k, c]) => [k, c.def])),
  ratio: '3:4', timer: 0, stamp: false,
};
export const MOVIES = new Set(['패스트 라이브즈', '로마의 휴일', '이터널 선샤인', '라라랜드', '콜 미 바이 유어 네임', '문라이즈 킹덤', '그녀 (Her)']);
// 필터를 처음 고를 때의 옵션
const lookOf = (s) => Object.fromEntries(Object.keys(CONTROLS).map((k) => [k, s[k]]));
export const startOf = (id) => ({ ...lookOf(DEFAULTS), ...FILMS.find((f) => f.id === id).look });
export const sameLook = (a, b) => Object.keys(CONTROLS).every((k) => a[k] === b[k]);
const movie = (name, film) => ({ name, settings: { ...DEFAULTS, film, ...startOf(film) } });
const PAST_LIVES = movie('패스트 라이브즈', 'seoul'), ROMAN_HOLIDAY = movie('로마의 휴일', 'berlin');
const FIRST = [
  // 영화의 색 인상을 참고한 샘플
  PAST_LIVES,
  { name: '이터널 선샤인', settings: { ...DEFAULTS, film: 'lisbon', grain: 'strong', wbR: 1, wbB: -4, color: -2, sharp: -2, vignette: 15 } },
  movie('라라랜드', 'losangeles'),
  { name: '콜 미 바이 유어 네임', settings: { ...DEFAULTS, film: 'kyoto', wbR: 1, wbB: 4, dr: '200', color: -2, sharp: -1, clarity: -2, exposure: 5 } },
  movie('문라이즈 킹덤', 'boston'),
  movie('그녀 (Her)', 'shanghai'),
  ROMAN_HOLIDAY,
  { name: '인물', settings: { ...DEFAULTS, exposure: 3, dr: '200', sharp: -1, clarity: -1 } },
  { name: '풍경', settings: { ...DEFAULTS, film: 'rio', grain: 'off', chrome: 'on', dr: '200', sharp: 1, clarity: 2 } },
  { name: '일상', settings: { ...DEFAULTS, film: 'seoul' } },
  { name: '추억', settings: { ...DEFAULTS, film: 'tokyo', grain: 'strong', wbR: 1, wbB: -2, sharp: -2, vignette: 35, stamp: true } },
];

/** 설정값을 렌더러가 쓰는 실제 수치로 바꾼다. */
export function toLook(s) {
  const r = 2 ** (s.wbR * 0.05), b = 2 ** (s.wbB * 0.05), k = 0.2126 * r + 0.7152 + 0.0722 * b;
  return {
    wb: s.wbR || s.wbB ? [r / k, 1 / k, b / k] : [1, 1, 1],
    strength: s.strength / 100,
    exposure: s.exposure / 10,
    grain: { off: 0, weak: 0.17, medium: 0.32, strong: 0.52 }[s.grain],
    chrome: s.chrome === 'on' ? 1 : 0,
    dr: { 100: 0, 200: 0.055, 400: 0.11 }[s.dr],
    color: s.color / 5,
    sharp: s.sharp / 5,
    noise: s.film === 'none' && s.noise === 0 ? 0 : ((s.noise + 5) / 10) ** 2, // -5 = 보정 없음, 0 = 약하게, +5 = 강하게
    clarity: s.clarity / 5,
    vignette: s.vignette / 100,
  };
}

const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

// 도시 이름으로 바꾸기 전에 저장한 프리셋도 그대로 열리게 한다.
const OLD_IDS = { portra160: 'paris', velvia50: 'rio', provia: 'seoul', classicneg: 'tokyo', portra400: 'lisbon', astia: 'kyoto', classicchrome: 'newyork', pro400h: 'helsinki', eterna: 'london', acros: 'berlin' };

// 저장된 값이 깨졌거나 예전 버전이어도 앱이 멈추지 않게 정리한다.
export function cleanSettings(x) {
  x = x ?? {};
  const D = DEFAULTS, film = Object.hasOwn(OLD_IDS, x.film) ? OLD_IDS[x.film] : x.film;
  const out = {
    film: FILMS.some((f) => f.id === film) ? film : D.film,
    ratio: ['3:4', '1:1', '9:16'].includes(x.ratio) ? x.ratio : D.ratio,
    timer: [0, 3, 10].includes(x.timer) ? x.timer : D.timer,
    stamp: x.stamp === true,
  };
  for (const [k, c] of Object.entries(CONTROLS)) {
    out[k] = c.choices ? (Object.hasOwn(c.choices, x[k]) ? String(x[k]) : c.def) : num(x[k], c.min, c.max, c.def);
  }
  return out;
}

export const sameSettings = (a, b) => Object.keys(DEFAULTS).every((k) => a[k] === b[k]);

export const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

// 필터마다 자기 옵션을 기억한다. 비율·타이머·날짜 스탬프는 색감이 아니므로 어느 필터에서나 함께 쓴다.
// ‘원본’은 손대지 않은 사진이라 기억하지 않는다. 고를 때마다 옵션과 스탬프를 끄고, 나올 때 스탬프를 되살린다.
const PLAIN = { ...Object.fromEntries(Object.entries(CONTROLS).map(([k, c]) => [k, c.def])), grain: 'off', stamp: false };
/** 이 필터의 처음 옵션. ‘원본’은 모두 끈 상태. */
export const firstLook = (id) => (id === 'none' ? lookOf(PLAIN) : startOf(id));
let looks = {}; // { 필터 id: 옵션, stamp }
function keepLook(s) {
  if (s.film === 'none') return;
  looks[s.film] = lookOf(s); looks.stamp = s.stamp;
  write('film.looks', looks);
}
/** 이 필터를 고르면 쓰게 될 옵션 */
export const lookFor = (id) => (id !== 'none' && looks[id] ? lookOf(cleanSettings(looks[id])) : firstLook(id));
export function switchFilm(s, id) {
  keepLook(s);
  if (id === 'none') Object.assign(s, PLAIN);
  else {
    Object.assign(s, lookFor(id));
    if (s.film === 'none') s.stamp = looks.stamp === true;
  }
  s.film = id;
}
export function usePreset(s, settings) { keepLook(s); Object.assign(s, settings); } // 프리셋은 그 필터의 옵션만 바꾼다

// 도시가 따로 생기기 전에 바탕 필름에 옵션을 얹어 쓰던 설정을 새 도시로 옮긴다. 색은 똑같다.
function moveCity(s) {
  const to = FILMS.find((f) => f.base === s.film && sameLook(s, startOf(f.id)));
  if (to) s.film = to.id;
  return s;
}

const VERSION = 2; // 저장 방식이 바뀌면 올린다
export function loadSettings() {
  const s = cleanSettings(read('film.settings')), saved = read('film.looks');
  if (saved && typeof saved === 'object') looks = saved;
  // 샌프란시스코의 예전 처음 옵션을 손대지 않고 쓰던 폰은 새 옵션으로 바꾼다.
  for (const old of [{ sharp: -1 }, { grain: 'medium', noise: 4 }, { grain: 'medium', noise: -3, clarity: -2 }]) {
    const oldJeju = { ...DEFAULTS, ...old };
    if (looks.jeju && sameLook(cleanSettings(looks.jeju), oldJeju)) delete looks.jeju;
    if (s.film === 'jeju' && sameLook(s, oldJeju)) Object.assign(s, startOf('jeju'));
  }
  if (looks.v === VERSION) return s;
  if (!saved) {
    // 모든 필터가 옵션을 함께 쓰던 때의 상태를 옮긴다. 다른 필터의 프리셋에서 묻어온 옵션은 처음 값으로 돌린다.
    const kept = read('film.kept'), old = moveCity(s.film === 'none' && kept ? cleanSettings(kept) : s);
    const twins = loadPresets().filter((p) => sameLook(p.settings, old));
    if (twins.length && !twins.some((p) => p.settings.film === old.film)) Object.assign(old, startOf(old.film));
    looks = { stamp: old.stamp };
    keepLook(old);
    if (s.film === 'none') Object.assign(s, PLAIN);
  }
  for (const f of FILMS) {
    if (!f.base || !looks[f.base]) continue;
    if (sameLook(cleanSettings(looks[f.base]), startOf(f.id))) delete looks[f.base];
  }
  moveCity(s);
  // 색감이 바뀐 서울과 로마(흑백)는, 손대지 않았던 옵션이면 새 값으로 시작한다.
  for (const id of ['seoul', 'berlin']) {
    if (looks[id] && sameLook(cleanSettings(looks[id]), DEFAULTS)) delete looks[id];
    if (s.film === id && sameLook(s, DEFAULTS)) Object.assign(s, startOf(id));
  }
  if (Array.isArray(read('film.presets'))) {
    const list = loadPresets();
    savePresets([...list, ...[PAST_LIVES, ROMAN_HOLIDAY].filter((m) => !list.some((p) => p.name === m.name))]);
  }
  looks.v = VERSION;
  write('film.looks', looks); write('film.settings', s);
  return s;
}
export const saveSettings = (s) => write('film.settings', s);
export const savePresets = (p) => write('film.presets', p);
export function loadPresets() {
  const p = read('film.presets');
  if (!Array.isArray(p)) return FIRST;
  return p.filter((x) => typeof x?.name === 'string').map((x) => ({
    name: x.name, settings: moveCity(cleanSettings(x.settings)),
  }));
}
