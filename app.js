import { FILMS } from './film.js';
import { Renderer } from './renderer.js';
import { drawStamp } from './stamp.js';
import { drawRoll } from './roll.js';
import { COVERS } from './covers.js';
import { Spring, project, rubber } from './motion.js';
import { CONTROLS, showValue, toLook, loadPresets, savePresets, loadSettings, saveSettings, cleanSettings, sameSettings, switchFilm, forgetKept } from './presets.js';

const $ = (id) => document.getElementById(id);
$('font').media = 'all';
const video = $('video'), stage = $('stage'), frame = $('frame'), view = $('view'), stampView = $('stampView');
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAX_PHOTO = 4096;

const RATIOS = { '3:4': 4 / 3, '1:1': 1, '9:16': 16 / 9 };
const TIMERS = [0, 3, 10];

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
let thumbAt = 0;
let noticeOn = false; // 카메라 안내가 떠 있어야 하는 상태인지

const chips = new Map(); // 필터 id → 버튼
let main, lab;
try {
  main = new Renderer(view);
  lab = new Renderer(); // 썸네일과 저장용
  main.onrestore = () => { if (still && mode === 'edit') uploadStill(); lastTime = -1; layout(); };
  lab.onrestore = () => { thumbAt = 0; };
} catch (e) {
  console.error(e);
  notice('이 브라우저에서는 필터를 쓸 수 없어요', '브라우저를 최신 버전으로 업데이트하거나\niPhone은 Safari, Android는 Chrome으로 열어 주세요.', false);
}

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
  if (show && chips.size) drawRolls();
  frame.hidden = show;
}

function stopCamera() {
  cameraToken++;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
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
  if (!main) return;
  stopCamera();
  const token = cameraToken;
  if (!navigator.mediaDevices?.getUserMedia) {
    notice('카메라를 사용할 수 없어요', 'https:// 주소로 열어야 카메라가 켜져요.\n사진 불러오기는 지금도 쓸 수 있어요.', false);
    return;
  }
  if (cameraPermission?.state === 'prompt') notice('카메라를 허용해 주세요', '허용하면 필터가 적용된 화면이 바로 보여요.', false);
  try {
    const st = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 3264 }, height: { ideal: 2448 }, frameRate: { ideal: 30 } },
    });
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
    lastTime = -1; lastSize = ''; thumbAt = 0; liveSince = performance.now();
  } catch (e) {
    if (token !== cameraToken) return;
    console.warn('camera', e);
    if (e.name === 'NotAllowedError') notice('카메라 권한이 필요해요', '브라우저 설정에서 이 사이트의 카메라를 허용하면\n필터가 적용된 화면이 바로 켜져요.');
    else if (e.name === 'NotFoundError') notice('카메라를 찾지 못했어요', '아래 사진 불러오기로 필터를 써 볼 수 있어요.');
    else notice('카메라를 켜지 못했어요', '카메라를 쓰는 다른 앱을 닫고 다시 시도해 주세요.');
    // 거절한 사람에게 다시 묻지 않는다. 허용된 상태에서 난 오류만 재시도.
    const p = cameraPermission?.state;
    if (e.name === 'NotAllowedError' ? p === 'granted' : e.name !== 'NotFoundError') retryLater(token);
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
  if (s.stamp) drawStamp(stampView.getContext('2d'), layout.w, layout.h, mode === 'edit' ? still.date : new Date());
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
    if (now - thumbAt > 1500) { thumbAt = now; drawThumbs(); }
  }
  if (!dirty) return;
  dirty = false;
  const opt = comparing ? { film: FILMS[0] } : look();
  main.draw({ ...opt, width: layout.w, height: layout.h, crop: layout.crop, mirror: src.mirror, seed: mode === 'live' ? Math.floor(now / 80) % 97 : 0 });
}

const TW = 200, TH = 176; // 동그라미 안에서도 또렷한 크기
const thumbSrc = document.createElement('canvas');
thumbSrc.width = TW; thumbSrc.height = TH;
let rolls = true; // 보여 줄 사진이 없어 필름 롤을 그려 둔 상태
function drawThumbs() {
  const { el, w, h, mirror } = source();
  if (!w || !lab || lab.lost) return;
  rolls = false;
  const k = Math.min(w / TW, h / TH), sw = TW * k, sh = TH * k;
  thumbSrc.getContext('2d').drawImage(el, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, TW, TH);
  lab.upload(thumbSrc, TW, TH);
  for (const f of FILMS) {
    lab.draw({ film: f, width: TW, height: TH, mirror });
    chips.get(f.id).querySelector('canvas').getContext('2d').drawImage(lab.canvas, 0, 0);
  }
}
function drawRolls() {
  rolls = true;
  for (const f of FILMS) drawRoll(chips.get(f.id).querySelector('canvas'), f);
}

// ---------- 설정 UI ----------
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
    switchFilm(s, f.id); changed();
    subtitle(f.name, f.desc);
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

// 필터 이름을 영화 자막처럼 잠깐 보여 준다. 저장되는 사진에는 들어가지 않는다.
let captionRun;
function subtitle(title, text) {
  const el = $('caption'), from = getComputedStyle(el).opacity;
  captionRun?.cancel();
  el.firstChild.textContent = title;
  el.lastChild.textContent = text;
  captionRun = el.animate([{ opacity: from }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], 1900);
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
  setButton('timer', 'clock', s.timer ? `${s.timer}초` : '');
  $('timer').setAttribute('aria-label', s.timer ? `타이머 ${s.timer}초` : '타이머 끔');
  $('timer').classList.toggle('on', s.timer > 0);
  const active = presets.find((p) => sameSettings(p.settings, s));
  $('presetOpen').classList.toggle('on', !!active);
  $('presetName').textContent = active ? active.name : '프리셋';
}

function changed() {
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
$('ratio').onclick = () => {
  const list = mode === 'edit' ? ['full', ...Object.keys(RATIOS)] : Object.keys(RATIOS);
  const next = (r) => list[(list.indexOf(r) + 1) % list.length];
  if (mode === 'edit') editRatio = next(editRatio); else s.ratio = next(s.ratio);
  changed();
  if (canPan()) subtitle(`비율 ${editRatio}`, '사진을 끌어 보일 부분을 맞추세요');
};
$('stamp').onclick = () => { s.stamp = !s.stamp; changed(); };
$('timer').onclick = () => { s.timer = TIMERS[(TIMERS.indexOf(s.timer) + 1) % TIMERS.length]; changed(); };
$('torch').onclick = () => setTorch($('torch').getAttribute('aria-pressed') !== 'true');
$('flip').onclick = () => { cancelCountdown(); facing = facing === 'user' ? 'environment' : 'user'; startCamera(); };
$('retry').onclick = () => { retries = 0; startCamera(); };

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
const summary = (p) => [FILMS.find((f) => f.id === p.film).name,
  ...Object.entries(CONTROLS).filter(([k, c]) => p[k] !== c.def || k === 'grain').map(([k, c]) => `${c.label} ${showValue(k, p[k])}`),
  p.ratio, p.timer && `타이머 ${p.timer}초`, p.stamp && '날짜'].filter(Boolean).map((t) => t.replaceAll(' ', '\u00a0')).join(', '); // 이름과 값이 다른 줄로 갈리지 않게

// 고른 포스터 → 직접 그린 영화 그림 → 지금 사진에 적용한 미리보기 순서로 보여 준다.
function coverOf(p) {
  const src = p.cover || COVERS[p.name];
  if (src) {
    const img = new Image(); img.className = 'cover'; img.alt = ''; img.width = 64; img.height = 96; img.src = src;
    return img;
  }
  const c = document.createElement('canvas'); c.className = 'cover'; c.width = 128; c.height = 192;
  const { el, w, h, mirror } = source();
  if (w && lab && !lab.lost && (mode === 'edit' || stream)) {
    const k = Math.min(w / 128, h / 192), t = document.createElement('canvas');
    t.width = 128; t.height = 192;
    t.getContext('2d').drawImage(el, (w - 128 * k) / 2, (h - 192 * k) / 2, 128 * k, 192 * k, 0, 0, 128, 192);
    lab.upload(t, 128, 192, true);
    lab.draw({ film: FILMS.find((f) => f.id === p.settings.film), ...toLook(p.settings), width: 128, height: 192, mirror });
    c.getContext('2d').drawImage(lab.canvas, 0, 0);
  } else drawRoll(c, FILMS.find((f) => f.id === p.settings.film));
  return c;
}

let coverFor = null;
$('coverFile').onchange = async (e) => {
  const file = e.target.files[0], target = coverFor;
  e.target.value = '';
  if (!file || !target) return;
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas'); c.width = 240; c.height = 360;
    const k = Math.min(img.naturalWidth / 240, img.naturalHeight / 360), ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 240, 360);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - 240 * k) / 2, (img.naturalHeight - 360 * k) / 2, 240 * k, 360 * k, 0, 0, 240, 360);
    const cover = c.toDataURL('image/jpeg', 0.85);
    presets = presets.map((p) => (p === target ? { ...p, cover } : p));
    const ok = savePresets(presets);
    const top = $('sheet').scrollTop;
    renderPresets();
    $('sheet').scrollTop = top;
    if (!ok) toast('저장 공간이 부족해 앱을 닫으면 그림이 사라져요');
  } catch {
    toast('이 그림은 열 수 없어요. JPG나 PNG로 시도해 주세요');
  } finally { URL.revokeObjectURL(url); }
};

function renderPresets() {
  $('presetNow').textContent = summary(s);
  $('presetList').replaceChildren(...presets.map((p) => {
    const li = document.createElement('li');
    li.classList.toggle('active', sameSettings(p.settings, s));
    const pick = document.createElement('button'); pick.className = 'pick';
    const b = document.createElement('b'); b.textContent = p.name;
    const small = document.createElement('small'); small.textContent = summary(p.settings);
    const text = document.createElement('span');
    text.append(b, small);
    pick.append(coverOf(p), text);
    pick.onclick = () => {
      Object.assign(s, p.settings); forgetKept();
      if (mode === 'edit') editRatio = s.ratio;
      changed(); closeSheet();
      subtitle(p.name, film().name);
    };
    const del = document.createElement('button'); del.className = 'tool'; del.append(icon('trash')); del.title = '삭제';
    del.setAttribute('aria-label', `${p.name} 프리셋 삭제`);
    del.onclick = () => {
      const at = presets.indexOf(p);
      presets = presets.filter((x) => x !== p);
      savePresets(presets); renderPresets(); refresh();
      // 시트가 화면을 덮으므로 닫은 뒤 되돌리기를 보여 준다.
      closeSheet();
      toast(`‘${p.name}’ 프리셋을 삭제했어요`, '되돌리기', () => { presets = [...presets.slice(0, at), p, ...presets.slice(at)]; savePresets(presets); refresh(); });
    };
    const pic = document.createElement('button'); pic.className = 'tool'; pic.append(icon('image')); pic.title = '그림 바꾸기';
    pic.setAttribute('aria-label', `${p.name} 그림 바꾸기`);
    pic.onclick = () => { coverFor = p; $('coverFile').click(); };
    const side = document.createElement('div'); side.className = 'side';
    side.append(pic, del);
    li.append(pick, side);
    return li;
  }));
}
$('presetOpen').onclick = () => { cancelCountdown(); renderPresets(); openSheet(); };
$('sheetClose').onclick = () => closeSheet();
$('sheet').onclick = (e) => { if (e.target === $('sheet')) closeSheet(); };
$('sheet').oncancel = (e) => { if (e.target === $('sheet')) { e.preventDefault(); closeSheet(); } };

// 프리셋 창: 아래에서 올라오고, 머리 부분을 끌어 내리면 같은 길로 닫힌다.
const sheetY = new Spring(0, (y) => {
  $('sheet').style.transform = y ? `translateY(${y}px)` : '';
  $('sheet').style.setProperty('--dim', Math.max(0, Math.min(1, 1 - y / ($('sheet').offsetHeight || 1))));
});
function openSheet() {
  const el = $('sheet');
  el.showModal(); el.focus(); el.scrollTop = 0;
  sheetY.set(el.offsetHeight);
  sheetY.to(0, { response: 0.35 });
}
function closeSheet(velocity) {
  const el = $('sheet');
  if (el.open) sheetY.to(el.offsetHeight + 8, { response: 0.3, velocity, rest: 6, done: () => el.close() });
}
let drag = null;
const head = document.querySelector('.sheet-head');
head.onpointerdown = (e) => {
  if (!e.isPrimary || e.button !== 0 || e.target.closest('button')) return;
  head.setPointerCapture(e.pointerId);
  sheetY.stop(); // 움직이는 중에도 그 자리에서 잡힌다
  drag = { from: e.clientY - sheetY.value, moves: [[e.timeStamp, e.clientY]] };
};
head.onpointermove = (e) => {
  if (!drag) return;
  drag.moves = [...drag.moves.filter(([t]) => e.timeStamp - t < 100), [e.timeStamp, e.clientY]];
  const y = e.clientY - drag.from;
  sheetY.set(y < 0 ? rubber(y, $('sheet').offsetHeight) : y);
};
head.onpointerup = head.onpointercancel = (e) => {
  if (!drag) return;
  const recent = drag.moves.filter(([t]) => e.timeStamp - t < 100), [t0, y0] = recent[0] || [0, 0], [t1, y1] = recent.at(-1) || [0, 0];
  const v = t1 > t0 ? (y1 - y0) / (t1 - t0) * 1000 : 0;
  drag = null;
  if (e.type === 'pointerup' && sheetY.value + project(v) > $('sheet').offsetHeight / 3) closeSheet(v);
  else sheetY.to(0, { velocity: v, damping: 0.8, response: 0.3 });
};
$('presetForm').onsubmit = (e) => {
  e.preventDefault();
  const name = $('presetInput').value.trim();
  if (!name) return;
  const item = { name, settings: cleanSettings(s) };
  const i = presets.findIndex((p) => p.name === name);
  if (presets[i]?.cover) item.cover = presets[i].cover;
  presets = i < 0 ? [item, ...presets] : presets.map((p, j) => (j === i ? item : p));
  const ok = savePresets(presets);
  navigator.storage?.persist?.().catch(() => {}); // 브라우저가 임의로 지우지 않도록 요청
  $('presetInput').value = '';
  refresh();
  closeSheet();
  toast(ok ? `‘${name}’ 프리셋을 ${i < 0 ? '저장했어요' : '바꿨어요'}` : '저장 공간이 막혀 있어 앱을 닫으면 사라져요');
};

// ---------- 촬영 ----------
function cancelCountdown() {
  clearInterval(countdown);
  countdown = 0;
  $('count').textContent = '';
  $('shutter').classList.remove('counting');
}

$('shutter').onclick = () => {
  if (countdown) { cancelCountdown(); return; }
  if (!s.timer) { capture(); return; }
  let left = s.timer;
  $('count').textContent = left;
  $('shutter').classList.add('counting');
  countdown = setInterval(() => {
    left -= 1;
    if (left > 0) { $('count').textContent = left; return; }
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
  const canvas = toCanvas(video, video.videoWidth, video.videoHeight);
  navigator.vibrate?.(12);
  $('shade').classList.remove('snap'); void $('shade').offsetWidth; $('shade').classList.add('snap');
  openEdit({ canvas, mirror: facing === 'user', date: new Date(), saved: false, imported: false }, s.ratio);
}

// 사진 앞부분에 적힌 촬영 시각(EXIF). 여러 개면 가장 이른 것, 없으면 파일 날짜를 쓴다.
async function takenAt(file) {
  const text = new TextDecoder('latin1').decode(await file.slice(0, 262144).arrayBuffer());
  const times = [...text.matchAll(/((?:19|20)\d\d):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/g)]
    .map(([, y, mo, d, h, mi, sec]) => new Date(y, mo - 1, d, h, mi, sec).getTime()).filter((t) => t <= Date.now());
  return new Date(times.length ? Math.min(...times) : file.lastModified);
}

$('file').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || !main) return;
  cancelCountdown();
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    openEdit({ canvas: toCanvas(img, img.naturalWidth, img.naturalHeight), mirror: false, date: await takenAt(file), saved: false, imported: true }, 'full');
  } catch {
    toast('이 사진 형식은 열 수 없어요. JPG나 PNG로 시도해 주세요');
  } finally { URL.revokeObjectURL(url); }
};

// ---------- 편집·저장 ----------
function openEdit(photo, ratio) {
  $('toast').hidden = true; // 이전 사진의 되돌리기가 새 사진을 덮지 않게
  still = photo;
  still.pan ??= { x: 0.5, y: 0.5 };
  editRatio = ratio;
  mode = 'edit';
  document.body.dataset.mode = 'edit';
  showNotice();
  history.pushState({ edit: true }, '');
  uploadStill();
  refresh();
  layout();
  drawThumbs();
  try { // 처음 한 번만 알려 준다
    if (!localStorage.getItem('film.holdHint')) { localStorage.setItem('film.holdHint', '1'); toast('사진을 길게 누르면 원본이 보여요'); }
  } catch { /* 저장소가 막힌 경우 안내 생략 */ }
}

function closeEdit() {
  const photo = still, ratio = editRatio;
  mode = 'live';
  document.body.dataset.mode = 'live';
  endHold();
  still = null; cache = null; lastSize = ''; lastTime = -1;
  showNotice();
  refresh();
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
frame.onpointermove = (e) => {
  if (!grip || !e.isPrimary) return;
  const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
  if (!panning) {
    if (Math.hypot(dx, dy) < (comparing ? 14 : 6) || !canPan()) return;
    endHold();
    captionRun?.cancel();
    panning = true; frame.classList.add('panning');
  }
  grip = { x: e.clientX, y: e.clientY };
  panBy(dx / frame.offsetWidth, dy / frame.offsetHeight);
};
frame.onpointerup = frame.onpointercancel = frame.onlostpointercapture = () => {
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
  const photo = still, { width: w, height: h } = photo.canvas, crop = cropFor(w, h, editRatio, photo.pan);
  const W = Math.round(w * crop[2]), H = Math.round(h * crop[3]);
  if (lab.lost) throw new Error('context lost');
  lab.upload(photo.canvas, w, h, true);
  lab.draw({ ...look(), width: W, height: H, crop, mirror: photo.mirror });
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  ctx.drawImage(lab.canvas, 0, 0);
  if (s.stamp) drawStamp(ctx, W, H, photo.date);
  lab.canvas.width = lab.canvas.height = 1; // 큰 버퍼 반환
  const blob = await new Promise((r) => out.toBlob(r, 'image/jpeg', 0.94));
  out.width = out.height = 1;
  if (!blob) throw new Error('encode');
  const d = photo.date, z = (n) => String(n).padStart(2, '0');
  const name = `layover_${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}_${film().slug}.jpg`;
  const file = new File([blob], name, { type: 'image/jpeg' });
  cache = { key, still: photo, file };
  return file;
}

const canShare = (() => {
  try { return !!navigator.canShare?.({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] }); } catch { return false; }
})();
$('share').hidden = isIOS || !canShare; // iPhone은 저장 버튼이 곧 공유 창이다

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
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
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
  if (document.hidden) { cancelCountdown(); stopCamera(); } else if (mode === 'live') { retries = 0; startCamera(); }
});
new ResizeObserver(() => layout()).observe(stage);

if (history.state?.edit) history.replaceState(null, '');
refresh();
drawRolls();
document.fonts?.load('500 20px "Pretendard Variable"', FILMS.map((f) => f.code).join('')).then(() => { if (rolls) drawRolls(); }).catch(() => {});
requestAnimationFrame(tick);
// 설정에서 카메라를 허용하는 순간 바로 라이브 필터 화면으로 넘어간다.
(async () => {
  try {
    cameraPermission = await navigator.permissions.query({ name: 'camera' });
    cameraPermission.onchange = () => {
      if (cameraPermission.state !== 'granted' || stream) return;
      notice('');
      if (mode === 'live') startCamera(); // 편집 중이면 돌아올 때 켜진다
    };
  } catch { /* 권한 조회를 지원하지 않는 브라우저 */ }
  startCamera();
})();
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
      if (mode === 'live' && $('toast').hidden) toast('새 버전이 준비됐어요', '새로고침', () => location.reload());
    }, { once: true });
  }
  navigator.serviceWorker.register('sw.js').catch(console.warn);
}
