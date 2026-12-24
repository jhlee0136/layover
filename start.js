// 화면을 그리기 전에 첫 화면(전광판)을 보여 줄지 정한다.
// 브라우저로 열면 보여 주고, 홈 화면 아이콘으로 열면 건너뛰어 바로 카메라를 켠다. 같은 탭에서 새로고침해도 다시 나오지 않는다.
(() => {
  const installed = navigator.standalone === true || !matchMedia('(display-mode: browser)').matches;
  let entered = false;
  try { entered = sessionStorage.getItem('film.entered') === '1'; } catch { /* 저장소가 막히면 매번 보인다 */ }
  if (installed || entered) return;
  document.documentElement.classList.add('landing');
  for (const m of document.querySelectorAll('meta[name=theme-color]')) { m.dataset.app = m.content; m.content = '#2a302d'; }
})();
