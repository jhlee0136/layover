// 필름 카메라의 주황색 날짜 스탬프. 폰트 없이 7세그먼트로 직접 그린다.
const SEG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
const LINES = { a: [0, 0, 1, 0], b: [1, 0, 1, 1], c: [1, 1, 1, 2], d: [0, 2, 1, 2], e: [0, 1, 0, 2], f: [0, 0, 0, 1], g: [0, 1, 1, 1] };

export function drawStamp(ctx, w, h, date) {
  const z = (n) => String(n).padStart(2, '0');
  const text = `'${z(date.getFullYear() % 100)} ${z(date.getMonth() + 1)} ${z(date.getDate())}`;
  const u = Math.min(w, h) * 0.0165, step = u * 1.75; // u = 세그먼트 길이
  const adv = (c) => (c === ' ' ? u * 1.1 : c === "'" ? u * 0.7 : step);
  const width = [...text].reduce((a, c) => a + adv(c), 0);
  const x0 = w - width - Math.min(w, h) * 0.055, y0 = h - u * 2 - Math.min(w, h) * 0.06;
  const path = new Path2D(), gap = u * 0.1;
  let x = x0;
  for (const c of text) {
    if (c === "'") { path.moveTo(x, y0); path.lineTo(x - u * 0.12, y0 + u * 0.45); }
    else if (c !== ' ') for (const k of SEG[c]) {
      const [ax, ay, bx, by] = LINES[k], gx = ay === by ? gap : 0, gy = ax === bx ? gap : 0;
      const slant = (y) => (2 - y) * u * 0.1;
      path.moveTo(x + ax * u + gx + slant(ay), y0 + ay * u + gy);
      path.lineTo(x + bx * u - gx + slant(by), y0 + by * u - gy);
    }
    x += adv(c);
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 70, 10, .9)';
  ctx.shadowBlur = u * 0.9;
  ctx.strokeStyle = 'rgba(255, 112, 32, .92)';
  ctx.lineWidth = u * 0.24;
  ctx.stroke(path);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 190, 110, .8)';
  ctx.lineWidth = u * 0.09;
  ctx.stroke(path);
  ctx.restore();
}
