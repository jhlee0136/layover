// 영화 프리셋의 기본 그림. 실제 포스터가 아니라 분위기만 담아 직접 그린 것이다.
// 사용자가 갤러리에서 고른 포스터는 그 기기에만 저장된다(presets.js의 cover).
const svg = (defs, body) => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 180"><defs><linearGradient id="g" x2="0" y2="1">${defs}</linearGradient></defs><rect width="120" height="180" fill="url(#g)"/>${body}</svg>`)}`;
const stops = (...c) => c.map((x, i) => `<stop offset="${i / (c.length - 1)}" stop-color="${x}"/>`).join('');
const dots = (list, fill, r) => list.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`).join('');

export const COVERS = {
  // 얼어붙은 호수와 주황빛 해
  '이터널 선샤인': svg(stops('#d8cdb4', '#e9dfc9', '#b9c3bd'),
    '<circle cx="60" cy="74" r="25" fill="#dd6b2c"/><path d="M0 104h120v76H0z" fill="#dfe5e0"/><path d="M0 104h120" stroke="#8c9a92" stroke-width="1.5"/><path d="M58 104l-8 20 14 12-10 20 6 24M50 124l-26 10-24 2M64 136l28 6 28-4M54 156l-30 14" fill="none" stroke="#91a19c" stroke-width="1.4" stroke-linejoin="round"/><path d="M46 146h11M63 146h11" stroke="#33473f" stroke-width="5" stroke-linecap="round"/><circle cx="42" cy="146" r="3.5" fill="#4b3327"/><circle cx="78" cy="146" r="3.5" fill="#3f62a8"/>'),
  // 보랏빛 저녁 언덕과 가로등
  '라라랜드': svg(stops('#1d2466', '#5a4aa0', '#e58aa0'),
    `${dots([[14, 20], [36, 42], [58, 16], [104, 30], [94, 62], [22, 70]], '#fff', 1)}<path d="M0 122q34-16 66-6t54-8v72H0z" fill="#1b1d4a"/>${dots([[10, 132], [22, 128], [34, 134], [46, 127], [58, 133], [72, 129], [100, 131], [112, 126]], '#ffd36b', 1.3)}<path d="M0 150q60-14 120 0v30H0z" fill="#101233"/><path d="M86 152V66q0-9-10-9" fill="none" stroke="#0b0d26" stroke-width="3.5"/><circle cx="73" cy="62" r="15" fill="#ffe08a" opacity=".3"/><circle cx="73" cy="62" r="6" fill="#ffe08a"/><path d="M38 154l8-22 8 22z" fill="#f7cf3c"/><circle cx="46" cy="128" r="3.5" fill="#f3c7a5"/>`),
  // 여름 하늘, 호수, 복숭아
  '콜 미 바이 유어 네임': svg(stops('#a9c8f2', '#dbe3fa', '#f3e6ee'),
    '<path d="M0 104q30-14 58-4t62-6v20H0z" fill="#8ea6cf"/><path d="M0 112h120v68H0z" fill="#9fbbe6"/><path d="M8 126h40M66 132h46M20 146h34M74 154h30M10 168h52" stroke="#dce8fb" stroke-width="2" stroke-linecap="round"/><circle cx="60" cy="70" r="27" fill="#f5a37c"/><path d="M61 43q-15 26 1 54" fill="none" stroke="#d9785a" stroke-width="2.5" stroke-linecap="round"/><path d="M61 44q8-18 26-15-5 17-26 15z" fill="#6f9a5b"/>'),
  // 숲속 텐트와 노란 달
  '문라이즈 킹덤': svg(stops('#a9b38a', '#d8c66a', '#b99a35'),
    '<circle cx="84" cy="44" r="19" fill="#f7e48a"/><path d="M0 112l12-40 12 40zM18 116l14-52 14 52zM94 116l13-46 13 46z" fill="#5f6d2c"/><path d="M0 112q60-10 120 2v66H0z" fill="#7d7a2e"/><path d="M30 152l32-50 32 50z" fill="#e9b83a"/><path d="M62 102l-11 50h22z" fill="#8c3b22"/><path d="M62 102V90l12 4-12 4" fill="#c9402c" stroke="#5a4a1c" stroke-width="1.5"/><path d="M0 158q60-9 120 0v22H0z" fill="#56581f"/>'),
  // 붉은 노을과 고층 빌딩, 혼자 선 사람
  '그녀 (Her)': svg(stops('#d9402f', '#ee7a55', '#f7c19a'),
    '<circle cx="60" cy="84" r="34" fill="#fbd9b4" opacity=".55"/><path d="M0 180V112h14V92h14v28h10V78h15v44h12V98h13v26h10V70h14v40h18v70z" fill="#a8352c" opacity=".75"/><path d="M0 160h120v20H0z" fill="#5a1f1f"/><path d="M52 164v-22q0-8 8-8t8 8v22z" fill="#c9281f"/><circle cx="60" cy="127" r="5.5" fill="#4a2620"/>'),
};
