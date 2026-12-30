// 필름 색감 정의와 3D LUT 생성.
// 각 필름은 "화이트밸런스 → 색상별 보정(OKLCh) → 톤 커브 → 명부/암부 색조" 순서로 계산된다.
// name은 색감에서 떠올린 도시 이름, slug는 저장 파일 이름에 쓴다.
// code는 목록의 전광판에 적는 공항 코드(교토는 공항이 없어 가까운 간사이 KIX), color는 그 바탕색.
// retired는 다른 필터와 겹쳐 목록에서 뺀 것. 저장된 프리셋이 같은 색으로 열리도록 남겨 두고, 쓰는 동안에만 목록에 보인다.
// soft는 흐림의 세기(0..1). 잔결을 뭉개 해상도가 낮은 사진처럼 만든다. 필름 강도를 낮추면 함께 약해진다.
// fine은 밝은 곳의 입자를 줄이는 정도(0..1). 어두운 곳은 그대로 거칠다.
// look은 그 필터를 처음 고를 때의 옵션(없으면 기본값).
// id는 저장된 프리셋과 이어져 있으므로 바꾸지 않는다.
// 값은 실제 필름의 인상을 참고해 눈으로 맞춘 것이며 제조사 공식 데이터가 아니다.

export const LUT_SIZE = 33;

// 색상별 보정: [색상 회전(도), 채도 배율, 밝기 가감]
// 회전 +방향: 빨강→노랑→초록→파랑→보라
const HUE = { red: 27, orange: 58, yellow: 108, green: 143, cyan: 197, blue: 260, magenta: 330 };

export const FILMS = [
  {
    id: 'none', name: '원본', slug: 'original', code: 'RAW', color: '#a8a8a4', desc: '보정 없음',
  },
  {
    id: 'paris', name: '파리', slug: 'paris', code: 'CDG', color: '#e6bd9f',
    desc: '부드러운 대비, 따뜻한 피부톤',
    wb: [1.035, 1.0, 0.94], sat: 0.93,
    hue: { red: [4, 0.92, 0.01], orange: [2, 0.96, 0.02], yellow: [-4, 0.9, 0.01], green: [-9, 0.74, 0.01], cyan: [4, 0.78, 0.01], blue: [-7, 0.8, 0.015], magenta: [4, 0.88, 0] },
    curve: [[0, 0.035], [0.25, 0.272], [0.5, 0.54], [0.75, 0.785], [1, 0.98]],
    shadow: [0, 0.004, 0.006], high: [0.012, 0.004, -0.014],
  },
  {
    id: 'rio', name: '리우', slug: 'rio', code: 'GIG', color: '#3f7d5a',
    desc: '진한 채도, 깊은 대비. 풍경용',
    wb: [1.01, 0.995, 1.01], sat: 1.22,
    hue: { red: [-2, 1.12, -0.015], orange: [-3, 1.04, -0.005], yellow: [0, 1.1, 0], green: [4, 1.2, -0.03], cyan: [6, 1.14, -0.03], blue: [5, 1.18, -0.045], magenta: [0, 1.12, -0.01] },
    curve: [[0, 0], [0.25, 0.19], [0.5, 0.495], [0.75, 0.805], [1, 1]],
    shadow: [0.004, -0.003, 0.008], high: [0.004, -0.002, 0.002],
  },
  {
    id: 'seoul', name: '서울', slug: 'seoul', code: 'ICN', color: '#5b83b0',
    desc: '푸른 그림자, 따뜻한 피부톤',
    look: { dr: '200', clarity: 1 },
    wb: [0.965, 1.0, 1.045], sat: 0.92,
    hue: { red: [4, 0.95, 0.005], orange: [2, 1.06, 0.015], yellow: [-4, 0.9, 0], green: [8, 0.7, -0.015], cyan: [6, 0.86, -0.02], blue: [-6, 0.88, -0.015] },
    curve: [[0, 0.02], [0.25, 0.225], [0.5, 0.5], [0.75, 0.775], [1, 0.97]],
    shadow: [-0.024, -0.002, 0.05], high: [0.008, 0.002, -0.004],
  },
  {
    id: 'jeju', name: '샌프란시스코', slug: 'sanfrancisco', code: 'SFO', color: '#b3ab92', // 잠깐 제주였다. 저장된 설정이 이어지도록 id는 그대로다.
    desc: '2010년대 폰카처럼 거칠고 살짝 뿌연 색', soft: 0.12, fine: 0.65,
    look: { grain: 'medium', noise: -3, clarity: -1 },
    wb: [1.02, 1.0, 0.968], sat: 0.8,
    hue: { red: [-5, 1.08, -0.005], orange: [-2, 0.96, -0.005], yellow: [-2, 0.92, -0.005], green: [-9, 0.78, -0.02], cyan: [6, 0.9, -0.01], blue: [3, 1.02, -0.015], magenta: [0, 0.88, 0] },
    curve: [[0, 0.05], [0.25, 0.235], [0.5, 0.485], [0.75, 0.755], [1, 0.972]],
    shadow: [0.015, 0.001, 0.002], high: [0.004, 0.003, -0.009],
  },
  {
    id: 'seattle', name: '시애틀', slug: 'seattle', code: 'SEA', color: '#2f6470',
    desc: '깊은 그림자, 청록 하늘과 주황빛',
    look: { vignette: 10 },
    wb: [1.025, 1.0, 0.95], sat: 0.92,
    hue: { red: [3, 1.12, -0.01], orange: [-2, 1.08, 0], yellow: [-8, 0.88, -0.015], green: [-6, 0.62, -0.05], cyan: [4, 0.95, -0.09], blue: [-36, 0.88, -0.11], magenta: [6, 0.7, -0.02] },
    curve: [[0, 0.022], [0.25, 0.125], [0.5, 0.35], [0.75, 0.635], [1, 0.93]],
    shadow: [-0.014, 0.004, 0.008], high: [0.022, 0.003, -0.026],
  },
  {
    id: 'tokyo', name: '도쿄', slug: 'tokyo', code: 'HND', color: '#b5604d',
    desc: '푸른 암부와 붉은 명부, 추억의 일회용 카메라',
    wb: [1.02, 1.0, 0.97], sat: 0.9,
    hue: { red: [-6, 1.06, -0.02], orange: [2, 0.95, 0], yellow: [-3, 0.92, 0], green: [10, 0.78, -0.025], cyan: [-2, 0.88, -0.015], blue: [-8, 0.86, -0.01], magenta: [-4, 0.95, 0] },
    curve: [[0, 0.018], [0.25, 0.202], [0.5, 0.505], [0.75, 0.82], [1, 0.985]],
    shadow: [-0.026, 0.012, 0.022], high: [0.026, 0.002, -0.016],
  },
  {
    id: 'lisbon', retired: true, name: '리스본', slug: 'lisbon', code: 'LIS', color: '#e2a94e',
    desc: '조금 더 따뜻하고 또렷한 인물용',
    wb: [1.05, 1.0, 0.91], sat: 1.0,
    hue: { red: [4, 0.96, 0], orange: [2, 1.0, 0.015], yellow: [-5, 0.96, 0], green: [-11, 0.78, 0], cyan: [2, 0.8, 0], blue: [-9, 0.82, 0], magenta: [4, 0.9, 0] },
    curve: [[0, 0.03], [0.25, 0.25], [0.5, 0.535], [0.75, 0.8], [1, 0.985]],
    shadow: [-0.002, 0.005, 0.004], high: [0.014, 0.005, -0.016],
  },
  {
    id: 'kyoto', retired: true, name: '교토', slug: 'kyoto', code: 'KIX', color: '#d897a6',
    desc: '선명한 색에 부드러운 피부톤',
    wb: [1.012, 0.998, 1.0], sat: 1.07,
    hue: { red: [0, 1.0, 0.01], orange: [-2, 0.93, 0.025], green: [2, 1.06, 0], cyan: [0, 1.06, 0], blue: [0, 1.08, -0.01], magenta: [0, 1.05, 0.005] },
    curve: [[0, 0.018], [0.25, 0.258], [0.5, 0.53], [0.75, 0.79], [1, 0.99]],
    shadow: [0.003, 0, 0.004], high: [0.004, 0, 0.001],
  },
  {
    id: 'newyork', retired: true, name: '뉴욕', slug: 'newyork', code: 'JFK', color: '#8c8571',
    desc: '차분한 채도, 다큐멘터리 톤',
    wb: [1.01, 1.0, 0.97], sat: 0.8,
    hue: { red: [3, 0.92, -0.02], orange: [3, 0.92, -0.005], yellow: [-4, 0.88, -0.01], green: [-6, 0.78, -0.02], cyan: [-2, 0.85, -0.015], blue: [-10, 0.82, -0.02], magenta: [0, 0.8, -0.01] },
    curve: [[0, 0.008], [0.25, 0.215], [0.5, 0.485], [0.75, 0.765], [1, 0.985]],
    shadow: [-0.002, 0.002, 0.006], high: [0.006, 0.003, -0.008],
  },
  {
    id: 'helsinki', name: '헬싱키', slug: 'helsinki', code: 'HEL', color: '#9fcabb',
    desc: '밝고 맑은 파스텔, 민트빛 초록',
    wb: [0.985, 1.005, 1.01], sat: 0.88,
    hue: { red: [2, 0.92, 0.015], orange: [-3, 0.9, 0.03], yellow: [2, 0.86, 0.02], green: [11, 0.8, 0.03], cyan: [-3, 0.92, 0.025], blue: [-9, 0.85, 0.03], magenta: [0, 0.9, 0.015] },
    curve: [[0, 0.04], [0.25, 0.3], [0.5, 0.585], [0.75, 0.825], [1, 0.992]],
    shadow: [-0.008, 0.008, 0.008], high: [0.003, 0.002, 0],
  },
  {
    id: 'london', retired: true, name: '런던', slug: 'london', code: 'LHR', color: '#6c808b',
    desc: '낮은 대비와 채도, 영화 톤',
    wb: [1.0, 1.0, 0.985], sat: 0.74,
    hue: { orange: [1, 1.04, 0], green: [4, 0.88, -0.01], blue: [-7, 0.9, -0.01] },
    curve: [[0, 0.045], [0.25, 0.262], [0.5, 0.495], [0.75, 0.73], [1, 0.95]],
    shadow: [-0.006, 0.003, 0.007], high: [0.004, 0.003, -0.005],
  },
  {
    id: 'berlin-color', name: '베를린', slug: 'berlin', code: 'BER', color: '#7f8f63',
    desc: '바랜 초록과 크림빛 명부',
    wb: [1.025, 1.0, 0.945], sat: 0.74,
    hue: { red: [4, 0.86, 0], orange: [4, 0.92, 0.01], yellow: [-2, 0.78, 0], green: [14, 0.52, -0.02], cyan: [0, 0.6, -0.01], blue: [-12, 0.55, 0], magenta: [0, 0.72, 0] },
    curve: [[0, 0.03], [0.25, 0.24], [0.5, 0.505], [0.75, 0.76], [1, 0.935]],
    shadow: [-0.006, 0.008, -0.01], high: [0.018, 0.005, -0.026],
  },
  {
    id: 'berlin', name: '로마', slug: 'rome', code: 'FCO', color: '#5a5a58', // 전에 베를린이던 흑백. 저장된 설정이 흑백으로 열리도록 id는 그대로다.
    desc: '은은한 회색빛, 고전 흑백영화', mono: [0.22, 0.6, 0.18],
    look: { clarity: -1, vignette: 15 },
    curve: [[0, 0.022], [0.25, 0.2], [0.5, 0.44], [0.75, 0.67], [1, 0.93]],
    shadow: [0, 0, 0], high: [0, 0, 0],
  },
];

// 영화의 색 인상으로 만든 도시: 바탕 필름(base)에 처음 고를 때의 옵션(look)을 더한 것.
const city = (base, x) => ({ ...FILMS.find((f) => f.id === base), base, retired: false, ...x });
FILMS.splice(-1, 0, // 흑백은 맨 끝에 둔다
  city('rio', { id: 'losangeles', name: '로스앤젤레스', slug: 'losangeles', code: 'LAX', color: '#8772b5', desc: '보랏빛이 도는 진한 색',
    look: { strength: 85, chrome: 'on', wbR: 2, wbB: 4, dr: '200', color: 1 } }),
  city('lisbon', { id: 'boston', name: '보스턴', slug: 'boston', code: 'BOS', color: '#c8b24a', desc: '노랗게 바랜 빈티지',
    look: { grain: 'medium', wbR: 1, wbB: -9, dr: '400', color: 1, vignette: 20 } }),
  city('london', { id: 'shanghai', name: '상하이', slug: 'shanghai', code: 'PVG', color: '#e07f6c', desc: '붉은 기가 도는 따뜻한 색',
    look: { chrome: 'on', wbR: 5, wbB: -8, dr: '200', color: 5, sharp: -1, exposure: -3, vignette: 15 } }));

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function rgbToLab(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function labToRgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

// 단조 3차 보간(Fritsch–Carlson): 톤 커브가 뒤집히거나 출렁이지 않는다.
export function monotoneCurve(pts) {
  const n = pts.length;
  const d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    x = clamp01(x);
    let i = 0;
    while (i < n - 2 && x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i]
      + (-2 * t3 + 3 * t2) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

const BANDS = Object.entries(HUE);

// 이웃한 두 기준 색상 사이를 부드럽게 섞어 경계가 드러나지 않게 한다.
function hueAdjust(film, h) {
  const n = BANDS.length;
  for (let i = 0; i < n; i++) {
    const [k0, h0] = BANDS[i], [k1, h1raw] = BANDS[(i + 1) % n];
    const h1 = h1raw <= h0 ? h1raw + 360 : h1raw;
    const x = h < h0 ? h + 360 : h;
    if (x >= h0 && x <= h1) {
      let t = (x - h0) / (h1 - h0);
      t = t * t * (3 - 2 * t);
      const a = film.hue?.[k0] ?? [0, 1, 0], b = film.hue?.[k1] ?? [0, 1, 0];
      return [0, 1, 2].map((j) => a[j] + (b[j] - a[j]) * t);
    }
  }
  return [0, 1, 0];
}

const inGamut = (c) => c.every((v) => v >= -1e-4 && v <= 1.0001);

export function applyFilm(film, r, g, b) {
  if (film.id === 'none') return [r, g, b];
  let lin = [toLinear(r), toLinear(g), toLinear(b)];

  if (film.mono) {
    const y = film.mono[0] * lin[0] + film.mono[1] * lin[1] + film.mono[2] * lin[2];
    lin = [y, y, y];
  } else {
    // 흰색이 회색으로 어두워지지 않도록 밝기는 유지한다.
    const wb = film.wb, k = 0.2126 * wb[0] + 0.7152 * wb[1] + 0.0722 * wb[2];
    const [L0, A, B] = rgbToLab(...lin.map((v, i) => (v * wb[i]) / k));
    const C0 = Math.hypot(A, B);
    const h0 = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
    const [dh, cs, dl] = hueAdjust(film, h0);
    const w = Math.min(C0 / 0.12, 1); // 무채색에는 색상별 보정을 약하게
    const L = Math.min(1, Math.max(0, L0 + dl * w));
    const h = ((h0 + dh * w) * Math.PI) / 180;
    // 채도를 올릴 때 이미 진한 색은 덜 올려 뭉개짐을 막는다.
    const s = film.sat * (1 + (cs - 1) * w);
    let C = C0 * (s > 1 ? 1 + (s - 1) * (1 - 0.55 * Math.min(C0 / 0.28, 1)) : s);
    lin = labToRgb(L, C * Math.cos(h), C * Math.sin(h));
    if (!inGamut(lin)) {
      let lo = 0, hi = C;
      for (let i = 0; i < 10; i++) {
        C = (lo + hi) / 2;
        if (inGamut(labToRgb(L, C * Math.cos(h), C * Math.sin(h)))) lo = C; else hi = C;
      }
      lin = labToRgb(L, lo * Math.cos(h), lo * Math.sin(h));
    }
  }

  film._curve ??= monotoneCurve(film.curve);
  const v = lin.map((x) => film._curve(toSrgb(clamp01(x))));
  const y = 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2];
  // 순백과 순흑은 물들지 않고 중간 암부·명부에만 색조가 들어간다.
  const sw = (1 - y) ** 2 * Math.min(1, y * 8), hw = y * y * Math.min(1, (1 - y) * 8);
  return v.map((x, i) => clamp01(x + film.shadow[i] * sw * 1.6 + film.high[i] * hw * 1.6));
}

const cache = new Map();

export function buildLut(film) {
  if (cache.has(film.id)) return cache.get(film.id);
  const n = LUT_SIZE, out = new Uint8Array(n * n * n * 4);
  let p = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    const c = applyFilm(film, r / (n - 1), g / (n - 1), b / (n - 1));
    out[p++] = Math.round(c[0] * 255);
    out[p++] = Math.round(c[1] * 255);
    out[p++] = Math.round(c[2] * 255);
    out[p++] = 255;
  }
  cache.set(film.id, out);
  return out;
}
