import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 공개 화면별 브라우저 탭 제목. 키는 라우트 상수(BETA_ROUTE_PATHS)다.
// 첫 HTML(prerender 결과)의 <title>은 index.html 템플릿 하나라서 이 값을 쓰지 않는다. 클라이언트가 화면을 그린 뒤 바꾼다.
export const BASE_DOCUMENT_TITLE = 'Dev AI | 무료 Open Beta';

const PAGE_TITLES: Partial<Record<string, string>> = {
  [BETA_ROUTE_PATHS.features]: '기능 소개 · Dev AI',
  [BETA_ROUTE_PATHS.connect]: 'Claude 연결 · Dev AI',
  [BETA_ROUTE_PATHS.guide]: '사용 가이드 · Dev AI',
  [BETA_ROUTE_PATHS.settings]: '설정 · Dev AI',
  [BETA_ROUTE_PATHS.login]: '로그인 · Dev AI',
  [BETA_ROUTE_PATHS.signup]: '가입 · Dev AI',
  [BETA_ROUTE_PATHS.signupCode]: '인증번호 입력 · Dev AI',
  [BETA_ROUTE_PATHS.emailVerification]: '이메일 인증 · Dev AI',
  [BETA_ROUTE_PATHS.passwordReset]: '비밀번호 재설정 · Dev AI',
  [BETA_ROUTE_PATHS.privacy]: '개인정보 처리방침 · Dev AI',
  [BETA_ROUTE_PATHS.terms]: '이용약관 · Dev AI',
};

// 운영은 /connect/처럼 끝 슬래시 주소로도 열린다. 끝 슬래시는 같은 화면으로 본다(루트 '/'는 그대로).
export function documentTitleFor(pathname: string): string {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return PAGE_TITLES[normalized] ?? BASE_DOCUMENT_TITLE;
}
