// 전광판: LAYOVER가 맞춰진 뒤 도시 이름이 세 번 바뀌고 멈춘다.
document.getElementById('font').media = 'all';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const half = (side, ch) => { const e = document.createElement('em'); e.className = side; e.dataset.c = ch; return e; };

function board(id) {
  const tiles = Array.from({ length: 8 }, () => {
    const el = document.createElement('i'), up = half('up', ' '), down = half('down', ' ');
    el.append(up, down);
    return { el, up, down, now: ' ' };
  });
  document.getElementById(id).append(...tiles.map((t) => t.el));
  return (word) => Promise.all([...word.padEnd(8)].map((ch, i) => flip(tiles[i], ch, i)));
}
async function flip(t, ch, i) {
  if (calm) { t.up.dataset.c = t.down.dataset.c = t.now = ch; return; }
  if (ch === t.now) return;
  for (let left = 3 + i; left >= 0; left--) { // 뒤쪽 글자일수록 늦게 멈춘다
    const next = left ? String.fromCharCode(65 + Math.floor(Math.random() * 26)) : ch;
    const front = half('up', t.now), back = half('down', next), ms = left ? 45 : 90;
    t.up.dataset.c = next;
    t.el.append(front);
    await front.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-90deg)' }], { duration: ms, easing: 'ease-in' }).finished;
    front.replaceWith(back);
    await back.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0)' }], { duration: ms, easing: 'ease-out' }).finished;
    t.down.dataset.c = t.now = next;
    back.remove();
  }
}

const name = board('name'), city = board('city');
await document.fonts.load('700 40px "Layover Board"', 'A').catch(() => {});
if (calm) { name('LAYOVER'); city('SEOUL'); }
else {
  await name('LAYOVER');
  for (const c of ['PARIS', 'HELSINKI', 'SEOUL']) { await city(c); await wait(700); }
}
document.body.dataset.done = '';
