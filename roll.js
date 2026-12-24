// 사진이 없을 때 필터 자리에 보여 주는 그림: 필터 색 바탕에 공항 전광판처럼 적은 공항 코드.
export const BOARD_FONT = '700 52px "Layover Board"';

export function drawRoll(canvas, film) {
  const c = canvas.getContext('2d'), k = Math.min(canvas.width, canvas.height) / 176;
  const W = 41.4, H = 64, GAP = 4;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = film.color; c.fillRect(0, 0, canvas.width, canvas.height);
  c.setTransform(k, 0, 0, k, canvas.width / 2, canvas.height / 2); // 가운데가 0, 0
  c.font = `${BOARD_FONT}, monospace`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  [...film.code].forEach((ch, i) => {
    const x = (i - 1.5) * (W + GAP) + GAP / 2;
    const g = c.createLinearGradient(0, -H / 2, 0, H / 2); // 위아래 두 장이 접히는 판
    for (const [at, color] of [[0, '#2b302d'], [0.5, '#1f2321'], [0.5, '#2c322e'], [1, '#262b28']]) g.addColorStop(at, color);
    c.fillStyle = g; c.beginPath();
    if (c.roundRect) c.roundRect(x, -H / 2, W, H, 4); else c.rect(x, -H / 2, W, H);
    c.fill();
    c.fillStyle = '#fff'; c.fillText(ch, x + W / 2, 18.7);
    c.fillStyle = 'rgba(0, 0, 0, .75)'; c.fillRect(x, -0.75, W, 1.5);
  });
  c.setTransform(1, 0, 0, 1, 0, 0);
}
