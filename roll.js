// 사진이 없을 때 필터 자리에 보여 주는 35mm 필름 롤.
// 광택과 그림자 없이 평평한 색면으로만 그리고, 라벨에 도시의 공항 코드를 적는다.
const CAP = '#26262a', PAPER = '#fbfaf6';

// 원 안에 200x176 기준으로 그린다.
export function drawRoll(canvas, film) {
  const c = canvas.getContext('2d'), k = Math.min(canvas.width / 176, canvas.height / 176);
  const [body, stripe] = film.colors;
  const box = (x, y, w, h, r, fill) => { c.fillStyle = fill; c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); c.fill(); };
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height);
  c.globalAlpha = 0.24; c.fillStyle = body; c.fillRect(0, 0, canvas.width, canvas.height); c.globalAlpha = 1;
  c.setTransform(k, 0, 0, k, canvas.width / 2 - 100 * k, canvas.height / 2 - 88 * k);
  box(89, 18, 22, 20, 3, CAP);          // 심
  box(51, 36, 98, 110, 0, body);        // 몸통
  box(51, 66, 98, 48, 0, PAPER);        // 라벨
  box(51, 114, 98, 8, 0, stripe);       // 띠
  box(47, 31, 106, 10, 3, CAP);         // 위아래 뚜껑
  box(47, 142, 106, 10, 3, CAP);
  c.fillStyle = '#17171a'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.font = '500 38px "Pretendard Variable", Pretendard, "Malgun Gothic", sans-serif';
  c.fillText(film.code, 100, 104.5, 88);
  c.setTransform(1, 0, 0, 1, 0, 0);
}
