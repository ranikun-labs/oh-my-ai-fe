// 미리 그린 HTML(#root에 정적 홈 마크업)이 현재 주소와 다르면 앱이 그릴 때까지 #root를 숨긴다(RPL-633).
// Cloudflare SPA 폴백은 파일이 없는 주소에도 index.html(홈 마크업)을 200으로 보내므로, 이 가드가 없으면 JS 전에 홈이 잠깐 보인다.
// head에서 먼저 실행해 #root가 파싱되는 순간(그리기 전)에 판정한다. 판정 규칙은 src/prerender/shouldHydrate.ts와 같다(끝 슬래시·쿼리·해시 무시, 대소문자 무시).
// 외부 파일로 둔 이유: CSP script-src 'self'를 느슨하게 하지 않으려고.
// 앱은 그리기를 시작하면 src/main.tsx의 revealRoot()로 숨김을 푼다. JS가 실패해도 빈 화면이 되지 않도록 REVEAL_TIMEOUT_MS 뒤에 푼다.
(function () {
  var REVEAL_TIMEOUT_MS = 3000;

  function normalize(path) {
    var bare = String(path || '').split(/[?#]/)[0] || '';
    var trimmed = bare.replace(/\/+$/, '');
    return (trimmed === '' ? '/' : trimmed).toLowerCase();
  }

  function guard(root) {
    if (root.getAttribute('data-render-mode') !== 'prerender') return;
    if (normalize(root.getAttribute('data-render-path')) === normalize(window.location.pathname))
      return;
    root.style.visibility = 'hidden';
    window.setTimeout(function () {
      root.style.removeProperty('visibility');
    }, REVEAL_TIMEOUT_MS);
  }

  var existing = document.getElementById('root');
  if (existing) {
    guard(existing);
    return;
  }
  // head 스크립트는 #root보다 먼저 실행된다. #root가 삽입되는 순간 MutationObserver 콜백은 다음 그리기 전에 실행된다.
  var observer = new MutationObserver(function () {
    var root = document.getElementById('root');
    if (!root) return;
    observer.disconnect();
    guard(root);
  });
  observer.observe(document, { childList: true, subtree: true });
})();
