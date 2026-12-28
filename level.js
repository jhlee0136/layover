// 수평계: 폰이 조금 기울었을 때만 가는 선을 보여 주고, 수평이 되면 색을 바꾼 뒤 사라진다.
const KEY = 'film.level';
const SHOW = 1.5, LEVEL = 0.7; // 이만큼 기울면 보이고, 이 안에 들면 수평(도)
const WIDE = 25;               // 더 기울면 일부러 기울인 것으로 본다
const Sensor = window.DeviceOrientationEvent;
const canAsk = typeof Sensor?.requestPermission === 'function';
// iPhone은 눌렀을 때만 허용을 물을 수 있어 꺼 둔 채 시작한다. Android는 묻지 않고도 쓸 수 있다.
const mustAsk = canAsk && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const hasLevel = !!Sensor && matchMedia('(any-pointer: coarse)').matches;

/** 폰의 기울기. line은 화면에서 실제 수평선의 각도, off는 가장 가까운 수평·수직에서 벗어난 정도. 눕힌 폰은 null. */
export function tilt(beta, gamma, screenAngle = 0) {
  const r = Math.PI / 180, b = beta * r, g = gamma * r;
  return fromUp(-Math.cos(b) * Math.sin(g), Math.sin(b), screenAngle);
}
function fromUp(x, y, screenAngle) {
  if (Math.hypot(x, y) < 0.4) return null; // 바닥이나 하늘을 향하면 좌우 기울기를 알 수 없다
  const a = Math.atan2(x, y) * 180 / Math.PI, near = Math.round(a / 90) * 90;
  return { base: near - screenAngle, off: a - near };
}

export function createLevel(el, onLevel) {
  const line = el.querySelector('i');
  let on = false, listening = false, up = null, state = '', timer = 0;
  try { on = (localStorage.getItem(KEY) ?? (mustAsk ? '0' : '1')) === '1'; } catch { on = !mustAsk; }

  const show = (next) => {
    if (next === state) return;
    const was = state;
    state = next;
    clearTimeout(timer);
    el.classList.toggle('level-ok', next === 'ok');
    el.classList.toggle('on', next === 'off' || next === 'ok');
    if (next === 'ok') {
      if (was === 'off') onLevel();
      timer = setTimeout(() => el.classList.remove('on'), 700);
    }
  };
  const read = (e) => {
    if (e.beta == null || e.gamma == null) return; // 센서가 없는 기기
    const r = Math.PI / 180, x = -Math.cos(e.beta * r) * Math.sin(e.gamma * r), y = Math.sin(e.beta * r);
    up = up ? [up[0] + (x - up[0]) * 0.25, up[1] + (y - up[1]) * 0.25] : [x, y]; // 손떨림을 고르게
    const t = fromUp(...up, screen.orientation?.angle ?? window.orientation ?? 0), d = t && Math.abs(t.off);
    if (!t || d > WIDE) { show(''); return; }
    if (d < LEVEL) show(state === 'off' || state === 'ok' ? 'ok' : '');
    else if (d > SHOW) show('off');
    el.style.rotate = `${t.base}deg`;
    line.style.rotate = `${state === 'ok' ? 0 : t.off.toFixed(2)}deg`;
  };
  // 촬영 화면에서만 센서를 듣는다.
  let live = false;
  const sync = () => {
    const want = on && live;
    if (want === listening) return;
    listening = want;
    up = null;
    if (want) window.addEventListener('deviceorientation', read);
    else { window.removeEventListener('deviceorientation', read); show(''); }
  };
  const save = () => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 저장소가 막힌 경우 이번만 */ } };
  // 켜 둔 iPhone은 앱을 새로 열 때마다 첫 터치에서 허용을 이어받는다.
  if (on && mustAsk) window.addEventListener('click', () => {
    if (!on) return;
    Sensor.requestPermission().then(() => { const was = live; live = false; sync(); live = was; sync(); }).catch(() => {});
  }, { once: true, capture: true });

  return {
    get on() { return on; },
    live(v) { live = v; sync(); },
    /** 켜고 끈다. 센서를 허용하지 않으면 false. */
    async toggle() {
      if (!on && canAsk) {
        const answer = await Sensor.requestPermission().catch(() => 'denied');
        if (answer !== 'granted') return false;
      }
      on = !on; save(); sync();
      return true;
    },
  };
}
