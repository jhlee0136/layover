import { FILMS } from './film.js';
import { Renderer } from './renderer.js';
import { drawStamp } from './stamp.js';
import { drawRoll, BOARD_FONT } from './roll.js';
import { onLanding, showLanding } from './landing.js';
import { createGrid } from './level.js';
import { ROLL, roll } from './darkroom.js';
import { Spring, project, rubber } from './motion.js';
import { read, write, CONTROLS, showValue, toLook, loadPresets, savePresets, loadSettings, saveSettings, cleanSettings, sameSettings, switchFilm, lookFor, usePreset, startOf, firstLook, sameLook, MOVIES } from './presets.js';

const $ = (id) => document.getElementById(id);
$('font').media = 'all';
const video = $('video'), stage = $('stage'), frame = $('frame'), view = $('view'), stampView = $('stampView');
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAX_PHOTO = 4096;

const RATIOS = { '3:4': 4 / 3, '1:1': 1, '9:16': 16 / 9 };
const TIMERS = [0, 3, 10];

const VERSION = 'v30'; // sw.js의 CACHE와 함께 올린다
const s = loadSettings();
let presets = loadPresets();
let tab = 'grain';
let facing = 'environment';
let stream = null, cameraToken = 0, cameraPermission = null;
let mode = 'live';
let still = null;        // { canvas, mirror, date, saved }
let editRatio = 'full';
let comparing = false;
let dirty = true, lastTime = -1, lastSize = '';
let countdown = 0;
let wipe = null;         // 필터를 넘기는 중: { id, from, to }
let noticeOn = false; // 카메라 안내가 떠 있어야 하는 상태인지

const chips = new Map(); // 필터 id → 버튼
let main, lab;
try {
  main = new Renderer(view);
  lab = new Renderer(); // 썸네일과 저장용
  main.onrestore = () => { if (still && mode === 'edit') uploadStill(); lastTime = -1; layout(); };
  lab.onrestore = () => { if (mode === 'edit') drawThumbs(); };
} catch (e) {
  console.error(e);
  notice('이 브라우저에서는 필터를 쓸 수 없어요', '브라우저를 최신 버전으로 업데이트하거나\niPhone은 Safari, Android는 Chrome으로 열어 주세요.', false);
}

const grid = createGrid($('grid'));
const uploadStill = () => main.upload(still.canvas, still.canvas.width, still.canvas.height, true);
const film = () => FILMS.find((f) => f.id === s.film);

// ---------- 카메라 ----------
function notice(title, text, canRetry = true) {
  noticeOn = !!title;
  $('noticeTitle').textContent = title || '';
  $('noticeText').textContent = text || '';
  $('retry').hidden = !canRetry;
  if (title) $('shutter').disabled = true;
  showNotice();
}
// 편집 중에는 안내가 사진을 가리지 않게 한다.
function showNotice() {
  const show = noticeOn && mode === 'live';
  $('notice').hidden = !show;
  frame.hidden = show;
}

// 허용을 묻는 중인 요청. 그사이 또 켜라고 하면 새로 묻지 않고 이 답을 함께 쓴다(허용 창이 두 번 뜨지 않게).
let asking = null;
function stopCamera() {
  cameraToken++;
  if (asking) asking.wanted = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  grid.live(false);
  $('shutter').disabled = true;
}

// 권한은 있는데 카메라가 잠깐 바쁜 경우(앱 전환 직후 등) 스스로 몇 번 다시 켜 본다.
let retries = 0, liveSince = 0;
function retryLater(token) {
  if (retries >= 3) return;
  retries += 1;
  setTimeout(() => { if (token === cameraToken && !stream && mode === 'live' && !document.hidden) startCamera(); }, 500 * retries);
}

async function startCamera() {
  if (onLanding()) return; // 첫 화면을 넘긴 뒤에 카메라 허용을 묻는다
  if (!main) return;
  if (asking?.facing === facing) {
    const same = asking;
    same.wanted = true;
    // 허용했는데도 답이 없으면 그 요청은 버리고 새로 켠다
    setTimeout(() => { if (asking === same && same.wanted && cameraPermission?.state === 'granted') { asking = null; startCamera(); } }, 4000);
    return;
  }
  stopCamera();
  let token = cameraToken;
  if (!navigator.mediaDevices?.getUserMedia) {
    notice('카메라를 사용할 수 없어요', 'https:// 주소로 열어야 카메라가 켜져요.\n사진 불러오기는 지금도 쓸 수 있어요.', false);
    return;
  }
  if (cameraPermission?.state === 'prompt') notice('카메라를 허용해 주세요', '허용하면 필터가 적용된 화면이 바로 보여요.', false);
  const ask = asking = { facing, wanted: false };
  const answered = () => {
    if (asking === ask) asking = null;
    if (ask.wanted) { ask.wanted = false; token = cameraToken; }
  };
  try {
    const st = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 3264 }, height: { ideal: 2448 }, frameRate: { ideal: 30 } },
    });
    answered();
    if (token !== cameraToken) { st.getTracks().forEach((t) => t.stop()); return; }
    stream = st;
    video.srcObject = st;
    await Promise.race([video.play().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]); // 응답이 없어도 멈추지 않게
    if (token !== cameraToken) return;
    const track = st.getVideoTracks()[0];
    track.addEventListener('ended', () => {
      if (stream !== st) return;
      if (performance.now() - liveSince > 5000) retries = 0;
      stopCamera();
      notice('카메라 연결이 끊겼어요', '다른 앱이 카메라를 쓰고 있을 수 있어요.');
      if ((cameraPermission?.state ?? 'granted') === 'granted') retryLater(cameraToken);
    });
    $('torch').hidden = !track.getCapabilities?.().torch;
    setTorch(false);
    notice('');
    $('shutter').disabled = false;
    lastTime = -1; lastSize = ''; liveSince = performance.now();
    grid.live(mode === 'live');
    if (mode === 'live' && !rolling()) hintOnce('film.swipeHint', '좌우로 밀면 필터가, 위아래로 밀면 밝기가 바뀌어요');
  } catch (e) {
    answered();
    if (token !== cameraToken) return;
    console.warn('camera', e);
    if (e.name === 'NotAllowedError') notice('카메라 권한이 필요해요', '브라우저 설정에서 이 사이트의 카메라를 허용하면\n필터가 적용된 화면이 바로 켜져요.');
    else if (e.name === 'NotFoundError') notice('카메라를 찾지 못했어요', '아래 사진 불러오기로 필터를 써 볼 수 있어요.');
    else notice('카메라를 켜지 못했어요', '카메라를 쓰는 다른 앱을 닫고 다시 시도해 주세요.');
    // 거절한 사람에게 다시 묻지 않는다. 허용된 상태에서 난 오류만 재시도.
    const p = cameraPermission?.state;
    if (e.name !== 'NotAllowedError' || p === 'granted') retryLater(token);
  }
}

function setTorch(on) {
  $('torch').setAttribute('aria-pressed', on);
  if (on || !$('torch').hidden) stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {});
}

// ---------- 그리기 ----------
const source = () => (mode === 'edit' && still
  ? { el: still.canvas, w: still.canvas.width, h: still.canvas.height, mirror: still.mirror, ratio: editRatio, pan: still.pan }
  : { el: video, w: video.videoWidth, h: video.videoHeight, mirror: facing === 'user', ratio: s.ratio });

// 폰을 눕히면 비율도 함께 눕는다.
// pan은 잘리고 남길 위치(0 왼쪽·위 ~ 1 오른쪽·아래, 기본 가운데)
function cropFor(w, h, ratio, pan = { x: 0.5, y: 0.5 }) {
  if (ratio === 'full') return [0, 0, 1, 1];
  const want = w >= h ? RATIOS[ratio] : 1 / RATIOS[ratio], have = w / h;
  if (have > want) { const c = want / have; return [(1 - c) * pan.x, 0, c, 1]; }
  const c = have / want;
  return [0, (1 - c) * pan.y, 1, c];
}

function layout() {
  const { w, h, ratio, pan } = source();
  if (!w || !main) return;
  const crop = cropFor(w, h, ratio, pan), aspect = (w * crop[2]) / (h * crop[3]);
  const W = stage.clientWidth, H = stage.clientHeight;
  const cw = Math.max(1, Math.floor(Math.min(W, H * aspect))), ch = Math.max(1, Math.floor(cw / aspect));
  frame.style.width = `${cw}px`;
  frame.style.height = `${ch}px`;
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5, 1800 / Math.max(cw, ch));
  layout.w = Math.max(1, Math.round(cw * dpr));
  layout.h = Math.max(1, Math.round(ch * dpr));
  layout.crop = crop;
  stampView.width = layout.w;
  stampView.height = layout.h;
  if (stampOn()) drawStamp(stampView.getContext('2d'), layout.w, layout.h, mode === 'edit' ? still.date : new Date());
  dirty = true;
  const pannable = canPan();
  frame.classList.toggle('pannable', pannable);
  if (pannable) frame.tabIndex = 0; else frame.removeAttribute('tabindex');
}

const look = () => ({ film: film(), ...toLook(s) });

function tick(now) {
  requestAnimationFrame(tick);
  if (!main || document.hidden) return;
  const src = source();
  if (!src.w || (mode === 'live' && (!stream || video.readyState < 2))) return;
  const size = `${mode}${src.w}x${src.h}`;
  if (size !== lastSize) { lastSize = size; layout(); }
  if (mode === 'live') {
    if (video.currentTime !== lastTime) { lastTime = video.currentTime; main.upload(video, src.w, src.h, s.clarity !== 0); dirty = true; }
  }
  if (!dirty) return;
  dirty = false;
  const base = { width: layout.w, height: layout.h, crop: layout.crop, mirror: src.mirror, seed: mode === 'live' ? Math.floor(now / 80) % 97 : 0 };
  const sliding = wipe && !comparing;
  if (!sliding) { main.draw({ ...(comparing ? { film: FILMS[0] } : look()), ...base }); return; }
  // 두 필터를 각자 보이는 만큼만 그려 한 장 그리는 것과 부담이 같다
  const x = Math.max(-1, Math.min(1, wipeX.value)), at = x < 0 ? 1 + x : x, left = [0, at], right = [at, 1];
  main.draw({ ...wipe.from, ...base, span: x < 0 ? left : right });
  main.draw({ ...wipe.to, ...base, span: x < 0 ? right : left });
}

const TW = 200, TH = 176; // 동그라미 안에서도 또렷한 크기
const thumbSrc = document.createElement('canvas');
thumbSrc.width = TW; thumbSrc.height = TH;
// 촬영 화면에서는 전광판 그림을, 찍거나 불러온 사진이 있으면 그 사진에 필터를 입힌 모습을 보여 준다.
let rolls = true;
function drawThumbs() {
  const { el, w, h, mirror } = source();
  if (!w || !lab || lab.lost) return;
  rolls = false;
  const k = Math.min(w / TW, h / TH), sw = TW * k, sh = TH * k;
  thumbSrc.getContext('2d').drawImage(el, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, TW, TH);
  lab.upload(thumbSrc, TW, TH);
  for (const f of FILMS) {
    // 도시에 딸린 옵션까지 입힌다. 작은 그림에서는 입자가 얼룩처럼 보여 뺀다.
    lab.draw({ film: f, ...(f.look && toLook({ film: f.id, ...startOf(f.id), grain: 'off' })), width: TW, height: TH, mirror });
    chips.get(f.id).querySelector('canvas').getContext('2d').drawImage(lab.canvas, 0, 0);
  }
}
function drawRolls() {
  rolls = true;
  for (const f of FILMS) drawRoll(chips.get(f.id).querySelector('canvas'), f);
}

// ---------- 설정 UI ----------
function pickFilm(f) {
  switchFilm(s, f.id); changed();
  subtitle('', `${f.name}, ${f.desc}`, f.code);
}
for (const f of FILMS) {
  const b = document.createElement('button');
  b.className = 'film';
  const c = document.createElement('canvas'); c.width = TW; c.height = TH;
  const label = document.createElement('span'); label.textContent = f.name;
  const ring = document.createElement('i');
  ring.append(c);
  b.append(ring, label);
  b.onclick = () => {
    if (s.film === f.id) { setOptions(!optionsOpen); return; } // 고른 필터를 한 번 더 누르면 옵션
    pickFilm(f);
  };
  chips.set(f.id, b);
  $('films').append(b);
}
for (const [k, c] of Object.entries(CONTROLS)) {
  const b = document.createElement('button');
  b.dataset.k = k;
  const label = document.createElement('span'); label.textContent = c.label;
  b.append(label, document.createElement('b'));
  if (c.name) b.title = c.name;
  b.onclick = () => { tab = k; refresh(); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); };
  $('tabs').append(b);
}

const icon = (name) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  return t.content.firstChild;
};
function setButton(id, name, text) {
  $(id).querySelector('use').setAttribute('href', `#i-${name}`);
  $(id).querySelector('span').textContent = text;
}

// 고른 필터를 공항 전광판처럼 잠깐 보여 준다. 저장되는 사진에는 들어가지 않는다.
let captionRun;
function subtitle(title, text, sign = '') {
  const el = $('caption'), from = getComputedStyle(el).opacity;
  captionRun?.cancel();
  el.querySelector('b').textContent = title;
  el.lastElementChild.textContent = text;
  flipBoard(sign);
  captionRun = el.animate([{ opacity: from }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], sign ? 2600 : 1900);
}

// 글자판은 위아래 두 장. 윗장이 접혀 내려오며 다음 글자로 바뀐다.
let boardRun = 0;
function flipBoard(word) {
  const run = ++boardRun, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const half = (side, ch) => { const e = document.createElement('em'); e.className = side; e.dataset.c = ch; return e; };
  $('board').replaceChildren(...[...word].map((ch, i) => {
    const tile = document.createElement('i'), up = half('up', calm ? ch : ' '), down = half('down', calm ? ch : ' ');
    tile.append(up, down);
    if (!calm) (async () => {
      let now = ' ';
      for (let left = 2 + Math.ceil(i / 2); left >= 0 && ch !== ' '; left--) { // 뒤쪽 글자일수록 늦게 멈춘다
        const next = left ? String.fromCharCode(65 + Math.floor(Math.random() * 26)) : ch;
        const front = half('up', now), back = half('down', next), t = left ? 55 : 90;
        up.dataset.c = next;
        tile.append(front);
        await front.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-90deg)' }], { duration: t, easing: 'ease-in' }).finished;
        front.replaceWith(back);
        await back.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0)' }], { duration: t, easing: 'ease-out' }).finished;
        down.dataset.c = now = next;
        back.remove();
        if (run !== boardRun) return;
      }
    })().catch(() => {});
    return tile;
  }));
}

// 옵션을 여닫으면 사진은 지금 보이는 크기에서 새 크기로 이어서 움직인다.
let optionsOpen = false;
const place = () => {
  const h = frame.offsetHeight, y = stage.offsetTop + stage.clientHeight / 2;
  frame.style.transform = h ? `translateY(${frameY.value - y}px) scale(${frameH.value / h})` : '';
};
const frameY = new Spring(0, place), frameH = new Spring(0, place);
const panel = new Spring(0, (p) => {
  $('options').style.opacity = p;
  $('options').style.transform = `translateY(${(1 - p) * 28}px)`;
});
function setOptions(open) {
  if (open === optionsOpen) return;
  optionsOpen = open;
  $('optOpen').setAttribute('aria-expanded', open);
  const box = $('options');
  if (!frameY.raf && !frameH.raf) { frameY.value = stage.offsetTop + stage.clientHeight / 2; frameH.value = frame.offsetHeight; }
  if (open) {
    box.hidden = false; box.inert = false;
    box.classList.remove('leaving'); box.removeAttribute('style');
    panel.onUpdate(panel.value);
  } else {
    // 자리는 바로 비우고, 패널은 있던 곳에서 사라진다.
    const { offsetLeft: x, offsetTop: y, offsetWidth: w } = box;
    box.inert = true;
    box.classList.add('leaving');
    Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px` });
  }
  layout();
  panel.to(open ? 1 : 0, { response: 0.3, rest: 0.01, done: () => { if (!open) box.hidden = true; } });
  place(); // 첫 화면부터 이전 위치에서 시작
  const done = () => { if (!frameY.raf && !frameH.raf) frame.style.transform = ''; }; // 둘 다 멈춰야 끝
  frameY.to(stage.offsetTop + stage.clientHeight / 2, { done });
  frameH.to(frame.offsetHeight, { done });
}
$('optOpen').onclick = () => setOptions(!optionsOpen);
$('optClose').onclick = () => { setOptions(false); $('optOpen').focus({ preventScroll: true }); };

let lastFilm = '';
function refresh() {
  for (const [id, b] of chips) b.setAttribute('aria-pressed', id === s.film);
  for (const f of FILMS) if (f.retired) chips.get(f.id).hidden = f.id !== s.film;
  if (lastFilm !== s.film) {
    lastFilm = s.film;
    const b = chips.get(s.film), box = $('films');
    box.scrollTo({ left: b.offsetLeft - box.offsetLeft - (box.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
  }
  for (const b of $('tabs').children) {
    const k = b.dataset.k;
    b.setAttribute('aria-pressed', k === tab);
    b.classList.toggle('changed', s[k] !== CONTROLS[k].def);
    b.lastChild.textContent = showValue(k, s[k]);
  }
  const d = CONTROLS[tab], sl = $('slider');
  $('slide').hidden = !!d.choices;
  $('choices').hidden = !d.choices;
  if (d.choices) {
    if ($('choices').dataset.k !== tab) {
      $('choices').dataset.k = tab;
      $('choices').setAttribute('aria-label', d.name || d.label);
      $('choices').replaceChildren(...Object.entries(d.choices).map(([v, text]) => {
        const b = document.createElement('button');
        b.textContent = text; b.dataset.v = v;
        b.onclick = () => { s[tab] = v; changed(); };
        return b;
      }));
    }
    [...$('choices').children].forEach((b, i, all) => {
      b.setAttribute('aria-pressed', b.dataset.v === s[tab]);
      if (b.dataset.v === s[tab]) { $('choices').style.setProperty('--i', i); $('choices').style.setProperty('--n', all.length); }
    });
  } else {
    sl.min = d.min; sl.max = d.max; sl.step = d.step; sl.value = s[tab];
    sl.setAttribute('aria-label', d.name || d.label);
    sl.disabled = tab === 'strength' && s.film === 'none';
    $('value').textContent = d.show(s[tab]);
    // 기본값에서 얼마나 옮겼는지 막대로 보여 준다.
    const at = (v) => (v - d.min) / (d.max - d.min), a = at(d.def), b = at(s[tab]);
    sl.style.setProperty('--a', Math.min(a, b)); sl.style.setProperty('--b', Math.max(a, b));
  }
  const r = mode === 'edit' ? editRatio : s.ratio;
  setButton('ratio', 'ratio', `비율 ${r === 'full' ? '원본' : r}`);
  $('stamp').setAttribute('aria-pressed', s.stamp);
  $('reset').hidden = sameLook(s, firstLook(s.film));
  setButton('timer', 'clock', s.timer ? `${s.timer}초` : '');
  $('timer').setAttribute('aria-label', s.timer ? `타이머 ${s.timer}초` : '타이머 끔');
  $('timer').classList.toggle('on', s.timer > 0);
  const active = presets.find((p) => sameSettings(p.settings, s));
  $('presetOpen').classList.toggle('on', !!active);
  $('presetName').textContent = active ? active.name : '프리셋';
}

function changed() {
  if (wipe) stopWipe();
  saveSettings(s);
  refresh();
  layout();
}

// 숫자를 누르면 기본값으로
$('value').onclick = () => { s[tab] = CONTROLS[tab].def; changed(); };
$('slider').oninput = (e) => {
  const v = Number(e.target.value);
  if (v === CONTROLS[tab].def && v !== s[tab]) navigator.vibrate?.(6); // 기본값에 걸리는 느낌
  s[tab] = v; changed();
};
// 이 도시의 처음 색감으로. 비율·날짜 스탬프는 그대로 두고, 잘못 눌렀으면 되돌릴 수 있다.
$('reset').onclick = () => {
  const film = s.film, before = { ...s }, first = firstLook(film);
  Object.assign(s, first); changed();
  $('optClose').focus({ preventScroll: true }); // 누른 버튼은 사라진다
  toast(`${FILMS.find((f) => f.id === film).name}의 처음 설정으로 되돌렸어요`, '실행 취소', () => {
    if (s.film !== film) switchFilm(s, film);
    for (const k of Object.keys(first)) s[k] = before[k];
    changed();
  });
};
$('ratio').onclick = () => {
  const list = mode === 'edit' ? ['full', ...Object.keys(RATIOS)] : Object.keys(RATIOS);
  const next = (r) => list[(list.indexOf(r) + 1) % list.length];
  if (mode === 'edit') editRatio = next(editRatio); else s.ratio = next(s.ratio);
  changed();
  if (canPan()) subtitle(`비율 ${editRatio}`, '사진을 끌어 보일 부분을 맞추세요');
};
$('stamp').onclick = () => { s.stamp = !s.stamp; changed(); };
$('timer').onclick = () => { s.timer = TIMERS[(TIMERS.indexOf(s.timer) + 1) % TIMERS.length]; changed(); };
const GRIDS = { '': ['grid', '그리드 끔'], thirds: ['grid', '그리드 3분할'], cross: ['cross', '그리드 십자선'], diagonal: ['diagonal', '그리드 대각선'] };
function showGrid() {
  const [name, text] = GRIDS[grid.mode], b = $('gridOn');
  b.classList.toggle('on', !!grid.mode);
  b.setAttribute('aria-label', text); b.title = text;
  b.querySelector('use').setAttribute('href', `#i-${name}`);
}
showGrid();
$('gridOn').onclick = async () => {
  const asked = grid.next(); // 누른 순간에 허용을 물어야 한다
  showGrid();
  if (grid.mode !== 'thirds') return;
  if (!await asked) toast('동작 센서를 허용하면 수평이 맞을 때 색이 변해요');
  else if ('ontouchstart' in window) hintOnce('film.gridHint', '수평과 수직이 맞으면 선이 노랗게 변해요');
};
$('torch').onclick = () => setTorch($('torch').getAttribute('aria-pressed') !== 'true');
$('flip').onclick = () => { cancelCountdown(); facing = facing === 'user' ? 'environment' : 'user'; startCamera(); };
$('retry').onclick = () => { retries = 0; asking = null; startCamera(); };

// 마우스로 잡고 끌어 넘기기. 손가락은 브라우저의 기본 스크롤이 더 자연스러워 그대로 둔다.
for (const box of [$('films'), $('tabs')]) {
  const glide = new Spring(0, (x) => { box.scrollLeft = x; });
  let grab = null, dragged = false;
  box.onpointerdown = (e) => {
    glide.stop(); dragged = false;
    if (e.pointerType === 'mouse' && e.button === 0) grab = { x: e.clientX, left: box.scrollLeft, moves: [[e.timeStamp, e.clientX]] };
  };
  box.onpointermove = (e) => {
    if (grab && !e.buttons) grab = null; // 창 밖에서 놓고 돌아온 경우
    if (!grab) return;
    if (!dragged) {
      if (Math.abs(e.clientX - grab.x) < 6) return;
      dragged = true; box.setPointerCapture(e.pointerId); box.classList.add('dragging');
    }
    grab.moves = [...grab.moves.filter(([t]) => e.timeStamp - t < 100), [e.timeStamp, e.clientX]];
    box.scrollLeft = grab.left - (e.clientX - grab.x);
  };
  box.onpointerup = box.onpointercancel = (e) => {
    const g = grab; grab = null;
    box.classList.remove('dragging');
    if (!g || !dragged) return;
    const m = g.moves.filter(([t]) => e.timeStamp - t < 100);
    const v = m.length > 1 ? -(m.at(-1)[1] - m[0][1]) / Math.max(1, m.at(-1)[0] - m[0][0]) * 1000 : 0;
    glide.value = box.scrollLeft;
    glide.to(Math.max(0, Math.min(box.scrollWidth - box.clientWidth, box.scrollLeft + project(v, 0.997))), { velocity: v, response: 0.6 });
  };
  box.addEventListener('wheel', () => glide.stop(), { passive: true });
  // 끌고 난 뒤의 클릭으로 필터가 바뀌지 않게
  box.addEventListener('click', (e) => { if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; } }, true);
}

// ---------- 프리셋 ----------
// 영화 프리셋은 ‘도시(영화제목)’으로 보여 준다. 저장된 이름은 바꾸지 않는다.
const label = (p) => (MOVIES.has(p.name) ? `${FILMS.find((f) => f.id === p.settings.film).name}(${p.name.replace(/ \(.*\)$/, '')})` : p.name);
const summary = (p) => [FILMS.find((f) => f.id === p.film).name,
  ...Object.entries(CONTROLS).filter(([k, c]) => p[k] !== c.def || k === 'grain').map(([k, c]) => `${c.label} ${showValue(k, p[k])}`),
  p.ratio, p.timer && `타이머 ${p.timer}초`, p.stamp && '날짜'].filter(Boolean).map((t) => t.replaceAll(' ', '\u00a0')).join(', '); // 이름과 값이 다른 줄로 갈리지 않게

function renderPresets() {
  $('presetNow').textContent = summary(s);
  $('presetList').replaceChildren(...presets.map((p) => {
    const li = document.createElement('li');
    li.classList.toggle('active', sameSettings(p.settings, s));
    const pick = document.createElement('button'); pick.className = 'pick';
    const b = document.createElement('b'); b.textContent = label(p);
    const small = document.createElement('small'); small.textContent = summary(p.settings);
    const text = document.createElement('span');
    text.append(b, small);
    pick.append(text);
    pick.onclick = () => {
      usePreset(s, p.settings);
      if (mode === 'edit') editRatio = s.ratio;
      changed(); closeSheet();
      subtitle('', label(p), film().code);
    };
    const del = document.createElement('button'); del.className = 'tool'; del.append(icon('trash')); del.title = '삭제';
    del.setAttribute('aria-label', `${label(p)} 프리셋 삭제`);
    del.onclick = () => {
      const at = presets.indexOf(p);
      presets = presets.filter((x) => x !== p);
      savePresets(presets); renderPresets(); refresh();
      // 시트가 화면을 덮으므로 닫은 뒤 되돌리기를 보여 준다.
      closeSheet();
      toast(`‘${label(p)}’ 프리셋을 삭제했어요`, '되돌리기', () => { presets = [...presets.slice(0, at), p, ...presets.slice(at)]; savePresets(presets); refresh(); });
    };
    li.append(pick, del);
    return li;
  }));
}
$('presetOpen').onclick = () => { cancelCountdown(); renderPresets(); openSheet(); };

// 아래에서 올라오는 창. 머리 부분을 끌어 내리면 같은 길로 닫힌다.
function makeSheet(el) {
  const head = el.querySelector('.sheet-head');
  const y = new Spring(0, (v) => {
    el.style.transform = v ? `translateY(${v}px)` : '';
    el.style.setProperty('--dim', Math.max(0, Math.min(1, 1 - v / (el.offsetHeight || 1))));
  });
  const open = () => {
    el.showModal(); el.focus(); el.scrollTop = 0;
    y.set(el.offsetHeight);
    y.to(0, { response: 0.35 });
  };
  const close = (velocity) => {
    if (el.open) y.to(el.offsetHeight + 8, { response: 0.3, velocity, rest: 6, done: () => el.close() });
  };
  head.querySelector('button').onclick = () => close();
  el.onclick = (e) => { if (e.target === el) close(); };
  el.oncancel = (e) => { if (e.target === el) { e.preventDefault(); close(); } };
  let drag = null;
  head.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || e.target.closest('button')) return;
    head.setPointerCapture(e.pointerId);
    y.stop(); // 움직이는 중에도 그 자리에서 잡힌다
    drag = { from: e.clientY - y.value, moves: [[e.timeStamp, e.clientY]] };
  };
  head.onpointermove = (e) => {
    if (!drag) return;
    drag.moves = [...drag.moves.filter(([t]) => e.timeStamp - t < 100), [e.timeStamp, e.clientY]];
    const at = e.clientY - drag.from;
    y.set(at < 0 ? rubber(at, el.offsetHeight) : at);
  };
  head.onpointerup = head.onpointercancel = (e) => {
    if (!drag) return;
    const recent = drag.moves.filter(([t]) => e.timeStamp - t < 100), [t0, y0] = recent[0] || [0, 0], [t1, y1] = recent.at(-1) || [0, 0];
    const v = t1 > t0 ? (y1 - y0) / (t1 - t0) * 1000 : 0;
    drag = null;
    if (e.type === 'pointerup' && y.value + project(v) > el.offsetHeight / 3) close(v);
    else y.to(0, { velocity: v, damping: 0.8, response: 0.3 });
  };
  return { open, close };
}
const { open: openSheet, close: closeSheet } = makeSheet($('sheet'));
$('presetForm').onsubmit = (e) => {
  e.preventDefault();
  const typed = $('presetInput').value.trim();
  if (!typed) return;
  const name = presets.find((p) => label(p) === typed)?.name ?? typed; // 보이는 이름으로 적어도 덮어쓴다
  const item = { name, settings: cleanSettings(s) };
  const i = presets.findIndex((p) => p.name === name);
  presets = i < 0 ? [item, ...presets] : presets.map((p, j) => (j === i ? item : p));
  const ok = savePresets(presets);
  navigator.storage?.persist?.().catch(() => {}); // 브라우저가 임의로 지우지 않도록 요청
  $('presetInput').value = '';
  refresh();
  closeSheet();
  toast(ok ? `‘${label(item)}’ 프리셋을 ${i < 0 ? '저장했어요' : '바꿨어요'}` : '저장 공간이 막혀 있어 앱을 닫으면 사라져요');
};

// ---------- 촬영 ----------
function cancelCountdown() {
  clearInterval(countdown);
  countdown = 0;
  $('count').textContent = '';
  $('shutter').classList.remove('counting');
}

// 멀리서도 보이게 화면 가득. 숫자가 바뀔 때마다 살짝 커졌다 자리 잡는다.
function showCount(n) {
  $('count').textContent = n;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $('count').animate([{ transform: 'scale(1.12)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' });
}
$('shutter').onclick = () => {
  if (countdown) { cancelCountdown(); return; }
  if (rolling() && !R.wound) { nudgeWind(); return; }
  if (!s.timer) { capture(); return; }
  let left = s.timer;
  showCount(left);
  $('shutter').classList.add('counting');
  countdown = setInterval(() => {
    left -= 1;
    if (left > 0) { showCount(left); return; }
    cancelCountdown();
    capture();
  }, 1000);
};

function toCanvas(el, w, h) {
  const k = Math.min(1, Math.min(MAX_PHOTO, main.maxTexture) / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; // 투명 PNG 대비
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(el, 0, 0, c.width, c.height);
  return c;
}

function capture() {
  if (mode !== 'live' || !stream || video.readyState < 2 || !video.videoWidth) return;
  const onRoll = rolling();
  if (onRoll && (!R.wound || developing > 1 || shots.length + developing >= ROLL)) return; // 감지 않았거나 앞 사진을 넣는 중
  const canvas = toCanvas(video, video.videoWidth, video.videoHeight);
  navigator.vibrate?.(12);
  $('shade').classList.remove('snap'); void $('shade').offsetWidth; $('shade').classList.add('snap');
  const photo = { canvas, mirror: facing === 'user', date: new Date(), saved: false, imported: false };
  if (onRoll) shootRoll(photo); else openEdit(photo, s.ratio);
}

// 사진 앞부분에 적힌 촬영 시각(EXIF). 여러 개면 가장 이른 것, 없으면 파일 날짜를 쓴다.
async function takenAt(file) {
  const text = new TextDecoder('latin1').decode(await file.slice(0, 262144).arrayBuffer());
  const times = [...text.matchAll(/((?:19|20)\d\d):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/g)]
    .map(([, y, mo, d, h, mi, sec]) => new Date(y, mo - 1, d, h, mi, sec).getTime()).filter((t) => t <= Date.now());
  return new Date(times.length ? Math.min(...times) : file.lastModified);
}

// 파일 칸을 버튼 위에 투명하게 덮으면 크롬이 가장자리 탭을 옆 버튼으로 넘긴다. 진짜 버튼이 대신 연다.
// 아이폰에서 취소했거나 앱을 오간 뒤 반응이 없어진 파일 칸을 다시 쓰지 않도록 누를 때마다 새것으로 바꾼다.
// 고르는 중이라는 표시를 남겨, 창이 안 열렸거나 그사이 앱이 다시 열린 경우를 알아채고 말해 준다.
const PICKING = 'film.picking';
let picking = false, resting = false;
function setPicking(on) {
  picking = on;
  try { if (on) localStorage.setItem(PICKING, Date.now()); else localStorage.removeItem(PICKING); } catch { /* 표시만 못 남긴다 */ }
}
$('pickFile').onclick = () => {
  // 고르는 창이 떠 있으면 버튼을 누를 수 없다. 답 없이 또 눌렸다면 창이 안 열린 것이다.
  // 켜져 있는 카메라가 창을 막았을 수 있어 잠깐 끄고 다시 열어 본다.
  if (picking) {
    // iOS는 홈 화면 앱에서 메뉴형 창을 못 띄울 때가 있다(WebKit 235891, 238318). 사파리에서는 열린다.
    toast(isIOS && installed ? `사진 창이 안 열리면 앱을 완전히 껐다 켜거나 사파리에서 열어 주세요 (${VERSION})` : `사진 창이 안 열리면 앱을 새로 열어 주세요 (${VERSION})`, '새로 열기', () => { setPicking(false); location.reload(); });
    if (stream) { resting = true; stopCamera(); setTimeout(wakeCamera, 4000); }
  }
  const fresh = $('file').cloneNode();
  fresh.value = ''; // 복제하면 먼저 고른 사진까지 따라와 같은 사진을 다시 고를 수 없다
  fresh.addEventListener('change', openFile);
  fresh.addEventListener('cancel', () => { setPicking(false); $('toast').hidden = true; wakeCamera(); });
  $('file').replaceWith(fresh);
  setPicking(true);
  fresh.click();
};
$('file').addEventListener('change', openFile);
const wakeCamera = () => { if (resting && !stream && mode === 'live' && !document.hidden) { retries = 0; startCamera(); } resting = false; };
// 사진을 고르는 사이 아이폰이 메모리를 비우며 앱을 다시 연 경우
function pickLost() {
  let at = 0;
  try { at = Number(localStorage.getItem(PICKING)); } catch { /* 표시가 없다 */ }
  setPicking(false);
  if (at && Date.now() - at < 180000) toast('사진을 고르는 사이 앱이 다시 열렸어요. 한 번 더 불러와 주세요');
}
async function openFile(e) {
  setPicking(false);
  $('toast').hidden = true;
  const file = e.target.files[0];
  if (!file) { toast(`고른 사진을 받지 못했어요. 다시 골라 주세요 (${VERSION})`); return; }
  if (!main) { toast('이 브라우저에서는 필터를 쓸 수 없어요'); return; }
  cancelCountdown();
  const url = URL.createObjectURL(file), img = new Image();
  const slow = setTimeout(() => toast('사진을 불러오고 있어요'), 400);
  try {
    // decode()는 아이폰에서 큰 사진을 거절할 때가 있어 load를 기다린다
    await new Promise((done, fail) => { img.onload = done; img.onerror = fail; img.src = url; });
    const canvas = toCanvas(img, img.naturalWidth, img.naturalHeight);
    const date = await takenAt(file).catch(() => new Date(file.lastModified));
    openEdit({ canvas, mirror: false, date, saved: false, imported: true }, 'full');
  } catch (err) {
    console.warn('open', err);
    toast(`이 사진을 열지 못했어요. 다른 사진이나 JPG로 시도해 주세요 (${VERSION})`);
  } finally { clearTimeout(slow); URL.revokeObjectURL(url); }
}

// ---------- 편집·저장 ----------
function openEdit(photo, ratio) {
  $('toast').hidden = true; // 이전 사진의 되돌리기가 새 사진을 덮지 않게
  still = photo;
  still.pan ??= { x: 0.5, y: 0.5 };
  editRatio = ratio;
  mode = 'edit';
  document.body.dataset.mode = 'edit';
  grid.live(false);
  endSwipe(0); stopWipe();
  showNotice();
  history.pushState({ edit: true }, '');
  uploadStill();
  refresh();
  layout();
  drawThumbs();
  hintOnce('film.holdHint', '사진을 길게 누르면 원본이 보여요');
}
// 처음 한 번만 알려 준다
function hintOnce(key, text) {
  try {
    if (!localStorage.getItem(key)) { localStorage.setItem(key, '1'); toast(text); }
  } catch { /* 저장소가 막힌 경우 안내 생략 */ }
}

function closeEdit() {
  const photo = still, ratio = editRatio;
  mode = 'live';
  document.body.dataset.mode = 'live';
  grid.live(!!stream);
  endHold(); stopWipe();
  still = null; cache = null; lastSize = ''; lastTime = -1;
  showNotice();
  drawRolls();
  refresh();
  refreshRoll();
  if (!stream && (!noticeOn || cameraPermission?.state === 'granted')) { retries = 0; startCamera(); } else video.play().catch(() => {});
  if (!photo.saved && !photo.imported) toast('저장하지 않은 사진이 있어요', '되돌리기', () => openEdit(photo, ratio));
}
$('back').onclick = () => history.back();
window.addEventListener('popstate', () => { if (mode === 'edit') closeEdit(); });

const cmp = $('compare');
const setCompare = (on) => { comparing = on; $('before').hidden = !on; cmp.classList.toggle('on', on); stampView.style.visibility = on ? 'hidden' : ''; dirty = true; };
cmp.onpointerdown = (e) => { cmp.setPointerCapture(e.pointerId); setCompare(true); };
cmp.onpointerup = cmp.onpointercancel = cmp.onblur = () => setCompare(false);
cmp.onkeydown = (e) => { if (e.key === ' ' || e.key === 'Enter') setCompare(true); };
cmp.onkeyup = () => setCompare(false);
cmp.oncontextmenu = (e) => e.preventDefault();

// 사진을 길게 누르는 동안 원본, 떼면 수정본
let holdTimer = 0;
const endHold = () => { clearTimeout(holdTimer); if (comparing) setCompare(false); };
frame.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0) return;
  frame.setPointerCapture(e.pointerId);
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => setCompare(true), 220);
  grip = { x: e.clientX, y: e.clientY };
};
// 비율 때문에 잘리는 사진은 누른 채 움직여 보일 부분을 정한다. 가만히 누르면 원본 보기.
let grip = null, panning = false;
const canPan = () => mode === 'edit' && !!still && !!layout.crop && (layout.crop[2] < 0.999 || layout.crop[3] < 0.999);
function panBy(dx, dy) { // 화면에서 사진이 움직인 비율(가로·세로 1 = 화면 전체)
  const [, , cw, ch] = layout.crop, keep = (v) => Math.max(0, Math.min(1, v)), was = { ...still.pan };
  if (cw < 0.999) still.pan.x = keep(still.pan.x - (still.mirror ? -dx : dx) * cw / (1 - cw));
  if (ch < 0.999) still.pan.y = keep(still.pan.y - dy * ch / (1 - ch));
  if (was.x === still.pan.x && was.y === still.pan.y) return;
  layout.crop = cropFor(still.canvas.width, still.canvas.height, editRatio, still.pan);
  dirty = true;
}
// 촬영 화면을 위로 밀면 밝게, 아래로 밀면 어둡게. 옵션의 ‘밝기’와 같은 값이다.
const EV = CONTROLS.exposure, EV_STEP = 12; // 한 단계(0.1)에 움직일 거리(px)
let swipe = null, swipeTimer = 0;
function showSwipe() {
  $('ev').style.setProperty('--p', (s.exposure - EV.min) / (EV.max - EV.min));
  $('ev').querySelector('b').textContent = EV.show(s.exposure);
}
function swipeTo(y, dx, dy) {
  if (!swipe) {
    if (Math.abs(dy) < (comparing ? 14 : 10) || Math.abs(dy) < Math.abs(dx)) return;
    endHold();
    captionRun?.cancel();
    clearTimeout(swipeTimer);
    swipe = { y, v: s.exposure };
    showSwipe();
    $('ev').classList.add('on');
  }
  const v = Math.max(EV.min, Math.min(EV.max, Math.round(swipe.v + (swipe.y - y) / EV_STEP)));
  if (v === s.exposure) return;
  if (v === EV.def) navigator.vibrate?.(6);
  s.exposure = v; changed(); showSwipe();
}
function endSwipe(wait = 900) {
  swipe = null;
  clearTimeout(swipeTimer);
  swipeTimer = setTimeout(() => $('ev').classList.remove('on'), wait);
}
// 화면을 좌우로 밀면 옆 필터가 손가락을 따라 들어온다. 끝에서는 처음으로 이어진다.
const wipeX = new Spring(0, (x) => { // -1 다음 필터가 다 들어옴 ~ 1 이전 필터가 다 들어옴
  $('edge').style.left = `${(x < 0 ? 1 + x : x) * 100}%`;
  dirty = true;
});
let slide = null;
function stopWipe() {
  slide = null; wipe = null;
  wipeX.set(0);
  $('edge').hidden = true;
}
function slideTo(e, dx) {
  if (!slide) {
    const held = comparing;
    if (Math.abs(dx) < (held ? 40 : 10)) return; // 원본을 보는 동안에는 손가락이 조금 흔들려도 그대로 둔다
    endHold();
    captionRun?.cancel();
    stopWipe(); // 앞서 넘기던 것은 마무리
    const order = FILMS.filter((f) => !f.retired || f.id === s.film);
    slide = { x: held ? e.clientX : e.clientX - dx + 10 * Math.sign(dx), order, at: order.indexOf(film()), from: look(), moves: [] };
  }
  slide.moves = [...slide.moves.filter(([t], i, all) => e.timeStamp - t < 100 || i === all.length - 1), [e.timeStamp, e.clientX]];
  const x = Math.max(-1, Math.min(1, (e.clientX - slide.x) / frame.offsetWidth));
  if (x) {
    const n = slide.order.length, next = slide.order[(slide.at + (x < 0 ? 1 : n - 1)) % n];
    if (wipe?.id !== next.id) wipe = { id: next.id, from: slide.from, to: { film: next, ...toLook({ film: next.id, ...lookFor(next.id) }) } };
    $('edge').hidden = false;
  }
  wipeX.set(x);
}
function endSlide(e) {
  const m = e.timeStamp - (slide.moves.at(-1)?.[0] ?? 0) < 100 ? slide.moves : [], x = wipeX.value, now = wipe;
  slide = null;
  if (!now) return;
  const v = m.length > 1 ? (m.at(-1)[1] - m[0][1]) / Math.max(1, m.at(-1)[0] - m[0][0]) * 1000 / frame.offsetWidth : 0;
  const side = Math.sign(x), go = e.type === 'pointerup' && (x + project(v, 0.997)) * side > 0.3;
  if (go) {
    navigator.vibrate?.(6);
    pickFilm(now.to.film); // 고른 것은 바로 바뀌고, 화면은 이어서 넘어간다
    wipe = now; wipeX.value = x; $('edge').hidden = false;
  }
  wipeX.to(go ? side : 0, { velocity: v, response: 0.3, rest: 0.004, done: stopWipe });
}
frame.onpointermove = (e) => {
  if (!grip || !e.isPrimary) return;
  const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
  // 편집 중에는 좌우로 옮길 여백이 없는 사진만 밀어서 필터를 바꾼다
  if (slide || (!swipe && !panning && Math.abs(dx) > Math.abs(dy) && (mode === 'live' ? stream && !rolling() : layout.crop?.[2] >= 0.999))) { slideTo(e, dx); return; }
  if (mode === 'live') { swipeTo(e.clientY, dx, dy); return; }
  if (!panning) {
    if (Math.hypot(dx, dy) < (comparing ? 14 : 6) || !canPan()) return;
    endHold();
    captionRun?.cancel();
    panning = true; frame.classList.add('panning');
  }
  grip = { x: e.clientX, y: e.clientY };
  panBy(dx / frame.offsetWidth, dy / frame.offsetHeight);
};
frame.onpointerup = frame.onpointercancel = frame.onlostpointercapture = (e) => {
  if (slide) endSlide(e);
  if (swipe) endSwipe();
  grip = null; panning = false; frame.classList.remove('panning');
  endHold();
};
frame.onkeydown = (e) => {
  const step = { ArrowLeft: [-0.04, 0], ArrowRight: [0.04, 0], ArrowUp: [0, -0.04], ArrowDown: [0, 0.04] }[e.key];
  if (!step || !canPan()) return;
  e.preventDefault();
  panBy(...step);
};
frame.oncontextmenu = (e) => e.preventDefault();
window.addEventListener('blur', endHold);

let cache = null; // 같은 설정이면 다시 만들지 않는다 (공유 창 재시도에도 필요)
async function exportPhoto() {
  const key = JSON.stringify([s, editRatio, still.pan, still.date.getTime()]);
  if (cache?.key === key && cache.still === still) return cache.file;
  const photo = still, { file } = await renderPhoto(photo, editRatio);
  cache = { key, still: photo, file };
  return file;
}
// 지금 설정으로 사진 파일을 만든다. 첫 await 전에 그리기를 끝내므로 그 뒤에 설정이 바뀌어도 괜찮다.
async function renderPhoto(photo, ratio, small = 0, tail = '') {
  const { width: w, height: h } = photo.canvas, crop = cropFor(w, h, ratio, photo.pan);
  const W = Math.round(w * crop[2]), H = Math.round(h * crop[3]);
  if (lab.lost) throw new Error('context lost');
  lab.upload(photo.canvas, w, h, true);
  lab.draw({ ...look(), width: W, height: H, crop, mirror: photo.mirror });
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  ctx.drawImage(lab.canvas, 0, 0);
  if (stampOn()) drawStamp(ctx, W, H, photo.date);
  lab.canvas.width = lab.canvas.height = 1; // 큰 버퍼 반환
  const d = photo.date, z = (n) => String(n).padStart(2, '0');
  const name = `layover_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}_${film().slug}${tail}.jpg`;
  const jpeg = async (c, q) => {
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    c.width = c.height = 1;
    if (!blob) throw new Error('encode');
    return blob;
  };
  let thumb = null;
  if (small) {
    const t = document.createElement('canvas'), k = small / Math.min(W, H);
    t.width = Math.round(W * k); t.height = Math.round(H * k);
    const tc = t.getContext('2d');
    tc.imageSmoothingQuality = 'high';
    tc.drawImage(out, 0, 0, t.width, t.height);
    thumb = await jpeg(t, 0.8);
  }
  return { file: new File([await jpeg(out, 0.94)], name, { type: 'image/jpeg' }), thumb };
}

const canShare = (() => {
  try { return !!navigator.canShare?.({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }); } catch { return false; }
})();
$('share').hidden = isIOS || !canShare; // iPhone은 저장 버튼이 곧 공유 창이다

function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function output(viaShare) {
  const photo = still;
  if (!photo) return;
  $('save').disabled = $('share').disabled = true;
  try {
    const file = await exportPhoto();
    if (viaShare) {
      await navigator.share({ files: [file] });
      photo.saved = true;
    } else {
      download(file);
      photo.saved = true;
      toast('사진을 저장했어요');
    }
  } catch (e) {
    if (e.name === 'AbortError') return; // 사용자가 공유 창을 닫음
    if (e.name === 'NotAllowedError') toast('사진이 준비됐어요. 저장을 한 번 더 눌러 주세요');
    else { console.error(e); toast('저장하지 못했어요. 다시 시도해 주세요'); }
  } finally { $('save').disabled = $('share').disabled = false; }
}
$('save').onclick = () => output(isIOS && canShare);
$('share').onclick = () => output(true);

// ---------- 필름 한 롤 ----------
// 필름을 하나 골라 넣으면 24장을 다 찍을 때까지 필터를 바꾸거나 사진을 볼 수 없다. 화면은 필름 카메라로 바뀐다.
// on 찍는 중, done 현상함, film 넣은 필름, stamp 날짜를 넣을지, wound 다음 장으로 감았는지, saved 저장한 사진
const kept = read('film.roll') || {};
const R = { on: kept.on === true, done: kept.done === true, film: FILMS.some((f) => f.id === kept.film) ? kept.film : s.film, wound: kept.wound === true, stamp: kept.stamp === true, saved: Array.isArray(kept.saved) ? kept.saved : [] };
let shots = [], developing = 0; // 모아 둔 사진의 열쇠, 넣는 중인 장수
const rolling = () => R.on && !R.done;
// 필름 카메라에서는 필름을 넣을 때 정한 대로 24장 모두 날짜를 넣거나 뺀다
const stampOn = () => (mode === 'live' && rolling() ? R.stamp : s.stamp);
const keepRoll = () => { write('film.roll', R); refreshRoll(); };
const { open: openRollSheet, close: closeRollSheet } = makeSheet($('rollSheet'));

// 숫자판: 톱니를 미는 만큼 다음 숫자가 돌아 올라온다. 0에서 감으면 1, 1번을 찍고 감으면 2.
const [nowNum, nextNum] = $('counter').querySelectorAll('b span');
let dial = -1;
const STROKE = 85, WIND = STROKE * 2, TOOTH = 17; // 한 번에 감기는 거리, 한 장을 감는 거리, 톱니 한 칸(px)
let wound = 0, stroke = 0, turned = 0, thumb = null;
const drum = new Spring(0, (p) => { nowNum.parentNode.style.setProperty('--p', p); });
function setDial(num) { dial = num; nowNum.textContent = num; nextNum.textContent = num + 1; drum.set(0); }
function turnCounter(num) {
  if (num === dial) return;
  if (num === dial + 1 && rolling()) drum.to(1, { response: 0.25, rest: 0.004, done: () => setDial(num) }); // 밀던 자리에서 이어서 넘어간다
  else setDial(num);
}

function refreshRoll() {
  const on = rolling(), b = $('rollOn'), n = shots.length + developing;
  const text = R.done ? '현상한 사진 보기' : on ? '필름 메뉴' : '필름 카메라';
  b.querySelector('span').textContent = R.done ? '보기' : '';
  b.classList.toggle('on', R.done);
  b.setAttribute('aria-label', text); b.title = text;
  document.body.classList.toggle('roll-done', R.done);
  if (document.body.classList.contains('rolling') !== on) {
    document.body.classList.toggle('rolling', on);
    if (on) { setOptions(false); drawRoll($('loaded'), FILMS.find((f) => f.id === R.film)); } else lastFilm = ''; // 필터 줄을 다시 제자리로
    refresh(); layout();
  }
  if (on && s.film !== R.film && mode === 'live') { switchFilm(s, R.film); changed(); }
  $('loadedName').textContent = FILMS.find((f) => f.id === R.film).name;
  turnCounter(n + (on && R.wound ? 1 : 0));
  $('counter').setAttribute('aria-label', `${ROLL}장 중 ${n}장 찍음`);
  const need = on && !R.wound && n < ROLL;
  $('wind').classList.toggle('need', need);
  $('wind').setAttribute('aria-label', need ? '필름 감기' : '필름을 감았어요');
  showWind();
  $('shutter').classList.toggle('locked', need);
}
roll.keys().then((keys) => {
  shots = [...keys, ...shots];
  if (!shots.length) R.done = false; // 브라우저가 저장 공간을 비운 경우
  else if (shots.length >= ROLL) { R.done = true; R.on = false; }
  refreshRoll();
}).catch((e) => { console.warn('roll', e); R.on = false; refreshRoll(); });
refreshRoll();
document.fonts?.load(BOARD_FONT, 'A').then(() => drawRoll($('loaded'), FILMS.find((f) => f.id === R.film))).catch(() => {});

// 필름 감기: 톱니를 왼쪽에서 오른쪽으로 두 번 민다. 한 번에 길게 밀어도 절반까지만 감기고, 거꾸로는 돌지 않는다.
const wheel = $('wind');
const showTurn = (x) => wheel.style.setProperty('--turn', `${x}px`);
function showWind() {
  $('windText').textContent = !$('wind').classList.contains('need') ? '찍을 수 있어요' : wound < STROKE ? '두 번 밀어 감기' : '한 번 더';
}
function windBy(d) {
  d = Math.min(d, STROKE - stroke);
  if (!rolling() || R.wound || d <= 0) return;
  stroke += d;
  const before = Math.floor(wound / TOOTH);
  wound += d; turned += d; showTurn(turned);
  drum.set(Math.min(1, wound / WIND));
  if (wound >= WIND) { finishWind(); return; }
  showWind();
  if (Math.floor(wound / TOOTH) > before) navigator.vibrate?.(4);
}
function finishWind() { wound = 0; R.wound = true; navigator.vibrate?.(16); keepRoll(); }
wheel.onpointerdown = (e) => { if (!e.isPrimary || e.button !== 0) return; wheel.setPointerCapture(e.pointerId); thumb = e.clientX; stroke = 0; };
wheel.onpointermove = (e) => { if (thumb === null || !e.isPrimary) return; const d = e.clientX - thumb; thumb = e.clientX; windBy(d); };
wheel.onpointerup = wheel.onpointercancel = () => { thumb = null; };
wheel.onclick = (e) => { // 키보드와 화면 읽기 도구에서는 누르면 감긴다
  if (R.wound) return;
  if (e.detail === 0) finishWind(); else if (wound < 6) nudgeWind();
};
function nudgeWind() {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) wheel.animate([{ transform: 'none' }, { transform: 'translateX(10px)' }, { transform: 'none' }], { duration: 320, easing: 'ease-in-out' });
  toast('톱니를 오른쪽으로 두 번 밀어 감아 주세요');
}

async function shootRoll(photo) {
  const ratio = s.ratio;
  developing += 1; R.wound = false;
  write('film.roll', R);
  refreshRoll();
  const left = ROLL - shots.length - developing;
  subtitle('', left ? `${left}장 남았어요` : '다 찍었어요. 사진을 현상하고 있어요');
  try {
    const { file, thumb } = await renderPhoto(photo, ratio, 240, `_${String(ROLL - left).padStart(2, '0')}`);
    const key = Math.max(photo.date.getTime(), (shots.at(-1) ?? 0) + 1); // 시계가 뒤로 가도 찍은 순서대로
    await roll.add(key, file, thumb);
    shots.push(key);
  } catch (e) {
    console.error(e);
    R.wound = true; // 넣지 못한 장은 세지 않는다. 사진은 잃지 않게 바로 보여 준다
    if (mode === 'live') openEdit(photo, ratio);
    toast('롤에 넣지 못했어요. 이 사진은 여기서 저장해 주세요');
  } finally { developing -= 1; refreshRoll(); if ($('rollSheet').open) renderRoll(); }
  if (shots.length >= ROLL) develop();
}
function develop() {
  R.done = true; R.on = false; R.saved = [];
  keepRoll();
  if (mode === 'live' && document.querySelector('dialog[open]') !== $('rollSheet')) openRollSheet();
  if (mode === 'live') { cancelCountdown(); renderRoll(true); }
}
async function startRoll() {
  try { await roll.clear(); } catch (e) { console.error(e); $('rollText').textContent = '이 브라우저에서는 사진을 모아 둘 수 없어요. 비공개 창이라면 일반 창에서 열어 주세요.'; return; }
  shots = []; prepared = null; wound = 0;
  Object.assign(R, { on: true, done: false, film: picked, stamp: $('rollStamp').getAttribute('aria-checked') === 'true', wound: false, saved: [] });
  keepRoll(); closeRollSheet();
  navigator.storage?.persist?.().catch(() => {});
  toast('톱니를 두 번 밀어 감으면 찍을 수 있어요');
}

function rollButton(text, fn, { main = false, sure = '' } = {}) {
  const b = document.createElement('button');
  b.className = main ? 'solid' : 'tool';
  b.textContent = text;
  // 되돌릴 수 없는 일은 한 번 더 눌러야 한다
  b.onclick = () => { if (sure && b.textContent !== sure) { b.textContent = sure; b.classList.add('sure'); return; } fn(); };
  return b;
}
// 넣을 필름 고르기
let picked = s.film;
function renderPick() {
  picked = film().retired ? 'none' : s.film;
  $('rollPick').replaceChildren(...FILMS.filter((f) => !f.retired).map((f) => {
    const b = document.createElement('button'), c = document.createElement('canvas'), ring = document.createElement('i'), name = document.createElement('span');
    b.className = 'film'; c.width = TW; c.height = TH; name.textContent = f.name;
    drawRoll(c, f); ring.append(c); b.append(ring, name);
    b.setAttribute('aria-pressed', f.id === picked);
    b.onclick = () => { picked = f.id; for (const x of $('rollPick').children) x.setAttribute('aria-pressed', x === b); };
    return b;
  }));
}

function renderRoll(fresh = false) {
  const n = shots.length, turnOn = (on) => { R.on = on; keepRoll(); closeRollSheet(); };
  let title = '필름 카메라', text, buttons, pick = false;
  const early = () => rollButton('지금 현상하기', develop, { sure: `${n}장으로 끝내고 보기` });
  if (R.done && !choosing) {
    const rest = shots.filter((k) => !R.saved.includes(k)).length;
    title = `${FILMS.find((f) => f.id === R.film).name} 필름 ${n}장`;
    text = rest ? '사진을 길게 누르면 저장돼요. 저장하지 않은 사진은 이 앱 안에만 있어요.' : '모두 저장했어요. 새 필름을 넣으면 여기 있는 사진은 지워져요.';
    const all = rollButton(!rest ? `${n}장 다시 저장` : rest < n ? `나머지 ${rest}장 저장` : `${n}장 모두 저장`, () => saveRoll(all), { main: true });
    buttons = [all, rollButton('새 필름 넣기', () => { choosing = true; renderRoll(); }),
      rollButton('필름 지우기', async () => {
        await roll.clear().catch(console.error);
        shots = []; prepared = null;
        Object.assign(R, { on: false, done: false, saved: [] });
        keepRoll(); closeRollSheet();
      }, { sure: `${n}장 정말 지우기` })];
  } else if (R.on) {
    text = developing ? '방금 찍은 사진을 넣고 있어요.' : `${n}장 찍었고 ${ROLL - n}장 남았어요. 다 찍으면 사진이 열려요.`;
    buttons = [rollButton('계속 찍기', () => closeRollSheet(), { main: true }), rollButton('잠시 나가기', () => turnOn(false)), ...(n && !developing ? [early()] : [])];
  } else if (n && !R.done) {
    text = `찍다 만 ${FILMS.find((f) => f.id === R.film).name} 필름이 있어요. ${n}장 찍었고 ${ROLL - n}장 남았어요.`;
    buttons = [rollButton('이어서 찍기', () => turnOn(true), { main: true }), ...(developing ? [] : [early()])];
  } else {
    pick = true;
    text = `필름을 하나 고르세요. ${ROLL}장을 다 찍을 때까지 필름을 바꾸거나 사진을 볼 수 없어요.`;
    const rest = R.done && shots.some((k) => !R.saved.includes(k));
    buttons = [rollButton('이 필름 넣기', startRoll, { main: true, sure: rest ? `저장 안 한 사진을 지우고 넣기` : '' }), ...(R.done ? [rollButton('돌아가기', () => { choosing = false; renderRoll(); })] : [])];
  }
  $('rollTitle').textContent = title;
  $('rollText').textContent = text;
  $('rollButtons').replaceChildren(...buttons);
  if (pick && $('rollPick').hidden) $('rollStamp').setAttribute('aria-checked', s.stamp);
  $('rollPick').hidden = $('rollStamp').hidden = !pick;
  if (pick) renderPick(); else $('rollPick').replaceChildren();
  $('rollStrip').hidden = pick || !R.done;
  renderStrip(pick || !R.done ? [] : shots, fresh);
}
let choosing = false; // 현상한 사진이 있는데 새 필름을 고르는 중

// 현상한 필름 띠. 화면 가까이 온 사진만 큰 원본으로 바꿔 메모리를 아낀다.
let stripOf = '', sharp = null;
function renderStrip(keys, fresh) {
  if (stripOf === keys.join() && !fresh) { markStrip(); return; }
  stripOf = keys.join();
  sharp?.disconnect();
  const box = $('rollStrip'), strip = box.firstElementChild;
  for (const img of strip.querySelectorAll('img')) URL.revokeObjectURL(img.src);
  const cells = new Map();
  sharp = new IntersectionObserver((list) => { for (const e of list) cells.get(e.target)?.(e.isIntersecting); }, { root: box, rootMargin: '0px 60%' });
  strip.replaceChildren(...keys.map((key, i) => {
    const cell = document.createElement('div'), img = new Image();
    cell.role = 'button'; cell.tabIndex = 0; cell.dataset.key = key;
    cell.setAttribute('aria-label', `${i + 1}번째 사진 크게 보기`);
    img.alt = ''; img.draggable = false; img.style.setProperty('--i', Math.min(i, 6));
    if (fresh) img.classList.add('fresh'); // 처음 열 때 한 장씩 떠오른다
    cell.append(img);
    let near = null;
    const show = async (big) => {
      if (near === big) return;
      near = big;
      try {
        const blob = big ? await roll.file(key) : await roll.thumb(key);
        if (near !== big || !cell.isConnected) return;
        const old = img.src;
        img.src = URL.createObjectURL(blob);
        if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
      } catch (e) { console.error(e); }
    };
    cells.set(cell, show);
    // 길게 누르면 저장. iPhone은 사진을 길게 눌렀을 때 나오는 자체 메뉴로 사진첩에 저장한다.
    let timer = 0, held = false, from = null;
    const drop = () => { clearTimeout(timer); cell.classList.remove('held'); };
    cell.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      held = false; from = [e.clientX, e.clientY];
      if (isIOS) return;
      cell.classList.add('held');
      timer = setTimeout(async () => {
        held = true; navigator.vibrate?.(16); drop();
        try { download(await roll.file(key)); markSaved([key]); renderRoll(); $('rollText').textContent = `${i + 1}번째 사진을 저장했어요.`; } catch (err) { console.error(err); $('rollText').textContent = '저장하지 못했어요. 다시 시도해 주세요.'; }
      }, 550);
    };
    cell.onpointermove = (e) => { if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) drop(); };
    cell.onpointerup = cell.onpointercancel = cell.onpointerleave = drop;
    cell.onclick = () => { if (!held) showPhoto(i); held = false; };
    cell.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showPhoto(i); } };
    if (!isIOS) cell.oncontextmenu = (e) => e.preventDefault();
    sharp.observe(cell);
    return cell;
  }));
  box.scrollLeft = 0;
  markStrip();
}
const markStrip = () => { for (const c of $('rollStrip').firstElementChild.children) c.classList.toggle('kept', R.saved.includes(Number(c.dataset.key))); };
$('rollStamp').onclick = () => $('rollStamp').setAttribute('aria-checked', $('rollStamp').getAttribute('aria-checked') !== 'true');
$('rollOn').onclick = () => { cancelCountdown(); choosing = false; renderRoll(); openRollSheet(); };
if (isIOS) document.body.classList.add('ios');

// iPhone은 공유 창으로 한꺼번에, 다른 폰은 한 장씩 이어서 내려받는다.
let group = ROLL, prepared = null;
const markSaved = (keys) => { R.saved = [...new Set([...R.saved, ...keys])]; keepRoll(); };
async function saveRoll(button) {
  const rest = shots.filter((k) => !R.saved.includes(k)), todo = rest.length ? rest : shots;
  const say = (t) => { $('rollText').textContent = t; };
  button.disabled = true;
  try {
    if (isIOS && canShare) {
      const keys = todo.slice(0, group), id = keys.join();
      if (prepared?.id !== id) {
        say('사진을 준비하고 있어요');
        const files = [];
        for (const k of keys) files.push(await roll.file(k));
        prepared = { id, files };
      }
      await navigator.share({ files: prepared.files });
      prepared = null;
      if (!rest.length) R.saved = []; // 다시 저장할 때 나눠 보내는 경우 처음부터 센다
      markSaved(keys);
    } else {
      for (const [i, k] of todo.entries()) {
        say(`${todo.length}장 중 ${i + 1}장째 저장하고 있어요. 여러 파일을 받을지 물으면 허용을 눌러 주세요.`);
        download(await roll.file(k));
        await new Promise((r) => { setTimeout(r, 350); }); // 너무 빠르면 브라우저가 몇 장을 빠뜨린다
        markSaved([k]);
      }
    }
    renderRoll();
  } catch (e) {
    renderRoll();
    if (e.name === 'AbortError') return; // 공유 창을 닫음
    if (e.name === 'NotAllowedError') say('사진이 준비됐어요. 저장을 한 번 더 눌러 주세요.');
    else if (isIOS && group > 8) { group = 8; prepared = null; say('한꺼번에 보내지 못했어요. 다시 누르면 8장씩 나눠 저장해요.'); }
    else { console.error(e); say('저장하지 못했어요. 다시 시도해 주세요.'); }
  } finally { button.disabled = false; }
}

// 한 장 크게 보기. 좌우로 밀거나 방향키로 넘긴다.
let shown = 0, shownFile = null, shownUrl = '';
async function showPhoto(i) {
  if (i < 0 || i >= shots.length) return;
  shown = i; shownFile = null;
  $('photoSave').disabled = true;
  $('photoTitle').textContent = `${i + 1} / ${shots.length}`;
  if (!$('photo').open) { $('photoImg').removeAttribute('src'); $('photo').showModal(); }
  try {
    const file = await roll.file(shots[i]);
    if (shown !== i || !$('photo').open) return;
    URL.revokeObjectURL(shownUrl);
    shownFile = file; $('photoImg').src = shownUrl = URL.createObjectURL(file);
    $('photoSave').disabled = false;
  } catch (e) { console.error(e); $('photoTitle').textContent = '사진을 열지 못했어요'; }
}
$('photoClose').onclick = () => $('photo').close();
$('photo').onclose = () => { URL.revokeObjectURL(shownUrl); shownUrl = ''; shownFile = null; $('photoImg').removeAttribute('src'); renderRoll(); };
$('photo').onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) showPhoto(shown + d); };
let turn = 0;
$('photoImg').onpointerdown = (e) => { if (e.isPrimary) { turn = e.clientX; $('photoImg').setPointerCapture(e.pointerId); } };
$('photoImg').onpointerup = (e) => { const d = e.clientX - turn; if (e.isPrimary && Math.abs(d) > 40) showPhoto(shown + (d < 0 ? 1 : -1)); };
$('photoSave').onclick = async () => {
  if (!shownFile) return;
  const key = shots[shown];
  try {
    if (isIOS && canShare) await navigator.share({ files: [shownFile] }); else download(shownFile);
    markSaved([key]);
    if (shots[shown] === key) $('photoTitle').textContent = '저장했어요';
  } catch (e) { if (e.name !== 'AbortError') { console.error(e); $('photoTitle').textContent = '저장하지 못했어요'; } }
};

// ---------- 공통 ----------
let toastTimer;
function toast(text, action, fn) {
  const t = $('toast'), b = t.querySelector('button');
  t.querySelector('span').textContent = text;
  b.hidden = !action;
  b.textContent = action || '';
  b.onclick = () => { t.hidden = true; fn(); };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 2600);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cancelCountdown(); stopCamera(); } else {
    if (mode === 'live') { retries = 0; startCamera(); }
    // 홈 화면 앱은 며칠씩 켜져 있기도 해서, 돌아올 때마다 새 버전을 찾는다
    offerUpdate();
    navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {});
  }
});
// 잠깐 사라졌던 카메라가 다시 잡히면 바로 켠다.
navigator.mediaDevices?.addEventListener?.('devicechange', () => {
  if (!stream && noticeOn && mode === 'live' && !document.hidden && cameraPermission?.state === 'granted') { retries = 0; startCamera(); }
});
new ResizeObserver(() => layout()).observe(stage);

if (history.state?.edit) history.replaceState(null, '');
refresh();
drawRolls();
document.fonts?.load(BOARD_FONT, 'A').then(() => { if (rolls) drawRolls(); }).catch(() => {}); // 글꼴이 늦게 와도 다시 그린다
requestAnimationFrame(tick);
// 설정에서 카메라를 허용하는 순간 바로 라이브 필터 화면으로 넘어간다.
(async () => {
  try {
    cameraPermission = await navigator.permissions.query({ name: 'camera' });
    cameraPermission.onchange = () => {
      if (cameraPermission.state !== 'granted' || stream) return;
      notice('');
      if (mode === 'live' && !document.hidden) startCamera(); // 편집 중이면 돌아올 때 켜진다
    };
  } catch { /* 권한 조회를 지원하지 않는 브라우저 */ }
  startCamera();
})();
let updated = false; // 새 버전이 준비됐는지
function offerUpdate() {
  if (updated && !onLanding() && mode === 'live' && $('toast').hidden) toast('새 버전이 준비됐어요', '새로고침', () => location.reload());
}
if (onLanding()) showLanding(() => { if (updated) location.reload(); else { startCamera(); pickLost(); } });
else pickLost();
// ---------- 홈 화면 추가 안내 ----------
// 이미 설치해 연 경우와 한 번 닫은 뒤에는 보여 주지 않는다.
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvent = null;
const hideInstall = () => {
  $('install').hidden = true;
  try { localStorage.setItem('film.installHint', '1'); } catch { /* 저장소가 막히면 다음에 다시 보인다 */ }
};
function showInstall(text) {
  try { if (localStorage.getItem('film.installHint')) return; } catch { /* 그냥 보여 준다 */ }
  if (installed) return;
  const where = isIOS || /Android/.test(navigator.userAgent) ? '홈 화면' : '바탕화면';
  $('install').querySelector('b').textContent = `${where}에 추가하면 앱처럼 쓸 수 있어요`;
  $('install').querySelector('span').textContent = text;
  $('installAdd').hidden = !installEvent;
  $('install').hidden = false;
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  showInstall('아이콘을 눌러 바로 열어요');
});
window.addEventListener('appinstalled', hideInstall);
$('installAdd').onclick = () => { installEvent?.prompt(); hideInstall(); };
$('installClose').onclick = hideInstall;
if (isIOS) showInstall('공유 버튼을 누르고 ‘홈 화면에 추가’를 고르세요'); // iPhone은 버튼으로 설치할 수 없다

if ('serviceWorker' in navigator && window.isSecureContext) {
  // 처음 연 날에도 폰트가 보관되도록, 준비가 끝나면 이미 쓴 폰트 조각을 한 번 더 거쳐 가게 한다.
  if (!navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => setTimeout(() => {
      for (const r of performance.getEntriesByType('resource')) if (r.name.includes('/pretendard@')) fetch(r.name).catch(() => {});
    }, 1500), { once: true });
  } else {
    // 새 버전을 받으면 알려 주고, 누를 때만 다시 연다.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      updated = true;
      offerUpdate();
    }, { once: true });
  }
  navigator.serviceWorker.register('sw.js').catch(console.warn);
}
