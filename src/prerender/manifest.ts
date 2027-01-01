import type { Locale } from '@/constants/routes';

export interface PrerenderManifestEntry {
  path: string;
  outFile: string;
  locale: Locale;
}

// 정적 출력은 승인된 공개 페이지만 한다. 토큰·OAuth 상태·개인정보에 기대는 화면은 여기 넣지 않는다.
// 제외(SPA fallback으로만 열림): /beta(가입 화면으로 redirect), /invite(초대 링크 토큰), /beta/result(처리 결과), /oauth/consent(OAuth 상태),
// /status(/connect#availability로 redirect), /oauth/disconnect(redirect가 아니라 연결 해제 복귀 화면을 SPA로 렌더링),
// 그 밖의 모든 주소.
// 이 목록을 바꾸면 scripts/verify-prerender-output.mjs의 APPROVED_PAGES도 같이 바꾼다(두 곳이 한 계약이다).
export const PRERENDER_PAGES: ReadonlyArray<{ path: string; outFile: string }> = [
  { path: '/', outFile: 'index.html' },
  { path: '/connect', outFile: 'connect/index.html' },
  { path: '/guide', outFile: 'guide/index.html' },
  { path: '/features', outFile: 'features/index.html' },
  { path: '/login', outFile: 'login/index.html' },
];

export const PRERENDER_MANIFEST: PrerenderManifestEntry[] = PRERENDER_PAGES.map((page) => ({
  ...page,
  locale: 'ko',
}));
