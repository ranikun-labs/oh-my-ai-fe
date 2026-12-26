import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 공개 화면별 브라우저 탭 제목. 키는 라우트 상수(BETA_ROUTE_PATHS)다.
// 첫 HTML(prerender 결과)의 <title>은 index.html 템플릿 하나라서 이 값을 쓰지 않는다. 클라이언트가 화면을 그린 뒤 바꾼다.
export const BASE_DOCUMENT_TITLE = 'Dev AI | 무료 Open Beta';

const PAGE_TITLES: Partial<Record<string, string>> = {
  [BETA_ROUTE_PATHS.connect]: 'Claude 연결 · Dev AI',
  [BETA_ROUTE_PATHS.guide]: '사용 가이드 · Dev AI',
  [BETA_ROUTE_PATHS.login]: '로그인 · Dev AI',
  [BETA_ROUTE_PATHS.signup]: '가입 · Dev AI',
  [BETA_ROUTE_PATHS.emailVerification]: '이메일 인증 · Dev AI',
  [BETA_ROUTE_PATHS.passwordReset]: '비밀번호 재설정 · Dev AI',
  [BETA_ROUTE_PATHS.privacy]: '개인정보 처리방침 · Dev AI',
  [BETA_ROUTE_PATHS.terms]: '이용약관 · Dev AI',
};

export function documentTitleFor(pathname: string): string {
  return PAGE_TITLES[pathname] ?? BASE_DOCUMENT_TITLE;
}
