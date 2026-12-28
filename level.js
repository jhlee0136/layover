// 그리드: 촬영 화면의 구도 안내선(3분할, 십자선, 대각선). 좌우 수평이 맞으면 가로선이, 앞뒤로도 똑바로 서면 세로선까지 색이 변한다. 대각선은 좌우 수평만 본다.
const KEY = 'film.grid';
const MODES = ['', 'thirds', 'cross', 'diagonal']; // 저장은 순서 번호로 한다
const ROLL = [1, 1.6], PITCH = [2, 3]; // 이 안에 들면 맞은 것(도), 이만큼 벗어나야 풀린다. 경계에서 깜빡이지 않게 한다.
const Sensor = window.DeviceOrientationEvent;
const mustAsk = typeof Sensor?.requestPermission === 'function'; // iPhone은 눌렀을 때만 허용을 물을 수 있다

export function createGrid(el) {
  let mode = 0, live = false, listening = false, up = null, rollOk = false, pitchOk = false;
  try { mode = Number(localStorage.getItem(KEY)); if (!MODES[mode]) mode = 0; } catch { /* 저장소가 막힌 경우 꺼진 채 시작 */ }

  const paint = (rows, cols) => { el.classList.toggle('rows', rows); el.classList.toggle('cols', cols); };
  const within = (was, value, [enter, leave]) => Math.abs(value) < (was ? leave : enter);
  const read = (e) => {
    if (e.beta == null || e.gamma == null) return; // 센서가 없는 기기
    // 폰에서 본 하늘 방향(x 오른쪽, y 위, z 화면 앞)
    const r = Math.PI / 180, b = e.beta * r, g = e.gamma * r;
    const now = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
    up = up ? up.map((v, i) => v + (now[i] - v) * 0.25) : now; // 손떨림을 고르게
    const [x, y, z] = up, side = Math.hypot(x, y), deg = 180 / Math.PI;
    if (side < 0.4) { // 바닥을 내려다볼 때는 폰이 완전히 누웠는지만 본다
      rollOk = false;
      pitchOk = within(pitchOk, Math.atan2(side, Math.abs(z)) * deg, PITCH);
      paint(pitchOk, pitchOk);
      return;
    }
    const roll = Math.atan2(x, y) * deg, near = Math.round(roll / 90) * 90;
    rollOk = within(rollOk, roll - near, ROLL);
    pitchOk = within(pitchOk, Math.atan2(z, side) * deg, PITCH);
    // 화면이 함께 돌지 않은 채 폰만 눕혔으면 가로선과 세로선이 뒤바뀐다
    const turned = Math.abs(near - (screen.orientation?.angle ?? window.orientation ?? 0)) % 180 === 90;
    const level = rollOk, plumb = rollOk && pitchOk;
    paint(turned ? plumb : level, turned ? level : plumb);
  };
  // 촬영 화면에서 그리드를 켰을 때만 센서를 듣는다.
  const sync = () => {
    const want = mode > 0 && live;
    el.classList.toggle('on', want);
    for (const m of MODES.slice(1)) el.classList.toggle(m, want && MODES[mode] === m); // 편집 화면은 늘 3분할
    if (want === listening) return;
    listening = want;
    up = null; rollOk = pitchOk = false;
    paint(false, false);
    if (want) window.addEventListener('deviceorientation', read);
    else window.removeEventListener('deviceorientation', read);
  };
  const ask = async () => {
    if (!mustAsk) return true;
    const ok = await Sensor.requestPermission().catch(() => '') === 'granted';
    if (ok && listening) { window.removeEventListener('deviceorientation', read); window.addEventListener('deviceorientation', read); }
    return ok;
  };
  // 켜 둔 iPhone은 앱을 새로 열 때마다 첫 터치에서 허용을 이어받는다.
  if (mode && mustAsk) window.addEventListener('click', () => { if (mode) ask(); }, { once: true, capture: true });

  return {
    /** '' 꺼짐, 'thirds', 'cross', 'diagonal' */
    get mode() { return MODES[mode]; },
    live(v) { live = v; sync(); },
    /** 다음 안내선으로, 마지막 다음은 끈다. 그리드는 켰지만 센서를 허용하지 않아 색이 변하지 않으면 false. */
    async next() {
      mode = (mode + 1) % MODES.length; sync();
      try { localStorage.setItem(KEY, mode); } catch { /* 저장소가 막힌 경우 이번만 */ }
      return mode !== 1 || ask(); // 막 켰을 때만 묻는다
    },
  };
}
