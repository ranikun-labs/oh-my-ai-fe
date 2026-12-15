export const PRERENDER_MARKER_ATTRIBUTE = 'data-render-mode';
export const PRERENDER_MARKER_VALUE = 'prerender';
// 정적 출력이 어떤 경로를 그렸는지 기록하는 속성. 같은 HTML 파일이 SPA 폴백으로도 쓰이므로 필요하다.
export const PRERENDER_PATH_ATTRIBUTE = 'data-render-path';

// 경로 정규화: 쿼리·해시 제거, 끝 슬래시 제거(루트는 '/'), 대소문자 무시(라우터가 대소문자를 구분하지 않는다).
export function normalizeRenderPath(pathname: string): string {
  const bare = pathname.split(/[?#]/)[0] ?? '';
  const trimmed = bare.replace(/\/+$/, '');
  return (trimmed === '' ? '/' : trimmed).toLowerCase();
}

// 정적 HTML이 현재 주소와 같은 경로를 그렸을 때만 hydrate한다. 아니면 클라이언트가 새로 그린다(#418 방지).
export function shouldHydrate(rootElement: Element, pathname: string): boolean {
  if (rootElement.getAttribute(PRERENDER_MARKER_ATTRIBUTE) !== PRERENDER_MARKER_VALUE) return false;
  const rendered = rootElement.getAttribute(PRERENDER_PATH_ATTRIBUTE);
  return rendered !== null && normalizeRenderPath(rendered) === normalizeRenderPath(pathname);
}
