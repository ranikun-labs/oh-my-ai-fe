export const SUPPORTED_LOCALES = ['ko', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ko';

export function isSupportedLocale(value: string): value is Locale {
  return SUPPORTED_LOCALES.includes(value as Locale);
}

// Starter 템플릿 경로. 제품 라우트가 아니다(라우터에서 렌더하지 않는다). 템플릿 파일 정리 전까지 상수만 남긴다.
export const PUBLIC_ROUTE_PATHS = {
  localeHome: '/:locale',
  features: '/:locale/features',
} as const;

// 무료 Beta 임시 홈페이지 경로(후보, 브랜드 미승인). 공개 웹 `/:locale` 규약과 별도로 둔다.
export const BETA_ROUTE_PATHS = {
  landing: '/',
  connect: '/connect',
  guide: '/guide',
  beta: '/beta',
  betaResult: '/beta/result',
  inviteHome: '/invite',
  login: '/login',
  // Google 로그인 완료 복귀 화면(서버가 302로 보낸다). 쿼리는 동의 진입값 또는 error 코드뿐이다.
  googleLoginComplete: '/login/google/complete',
  // Google 신규 가입 확인과 약관 재동의(서버가 302로 보낸다). 쿼리는 result 하나뿐이다.
  googleSignupConfirm: '/login/google/confirm',
  // 초대받은 사용자의 가입 화면. 초대 수락 뒤 이어지는 화면이라 Beta 경로(/beta/*) 아래에 둔다.
  signup: '/beta/signup',
  // 이메일 인증 코드 입력 화면. 가입 뒤와 미인증 안내에서 이어진다. 계정 식별값(loginId)은 라우터 state로만 받는다.
  emailVerification: '/beta/verify-email',
  // 비밀번호 재설정. 이메일·코드·비밀번호는 화면 메모리에만 두므로 단계마다 주소를 나누지 않는다.
  passwordReset: '/password-reset',
  oauthConsent: '/oauth/consent',
  // 개인정보 처리방침과 이용약관. 정적 출력(prerender) 대상이 아니다.
  privacy: '/privacy',
  terms: '/terms',
} as const;

// 문서 허브(RPL-633). 스위치(document-hub-open.ts)가 켜진 빌드에서만 라우터에 등록한다.
export const DOCUMENT_HUB_PATHS = {
  home: '/documents',
  create: '/documents/new',
  read: '/documents/:documentId',
  edit: '/documents/:documentId/edit',
} as const;

// 카테고리를 보던 중이면 새 문서도 그 카테고리로 시작한다.
export const buildDocumentCreatePath = (categoryId: string) =>
  categoryId
    ? `${DOCUMENT_HUB_PATHS.create}?category=${encodeURIComponent(categoryId)}`
    : DOCUMENT_HUB_PATHS.create;
export const buildDocumentPath = (id: string) =>
  `${DOCUMENT_HUB_PATHS.home}/${encodeURIComponent(id)}`;
export const buildDocumentEditPath = (id: string) => `${buildDocumentPath(id)}/edit`;

// 합쳐진 예전 경로. 이 주소로 들어오면 /connect의 해당 섹션으로 보낸다.
export const BETA_LEGACY_ROUTE_PATHS = {
  status: '/status',
  oauthDisconnect: '/oauth/disconnect',
} as const;

// /connect 안의 섹션 id. 예전 경로 리다이렉트와 내부 링크가 같은 값을 쓴다.
export const BETA_CONNECT_SECTIONS = {
  availability: 'availability',
  disconnect: 'disconnect',
} as const;

export const buildConnectSectionPath = (section: keyof typeof BETA_CONNECT_SECTIONS) =>
  `${BETA_ROUTE_PATHS.connect}#${BETA_CONNECT_SECTIONS[section]}`;

// /guide 안의 섹션 id. 홈·연결·신청 화면의 CTA가 같은 값을 쓴다(목차 앵커와 1:1).
export const BETA_GUIDE_SECTIONS = {
  start: 'start',
  general: 'general',
  developer: 'developer',
  features: 'features',
  connectAi: 'connect-ai',
  support: 'support',
  privacy: 'privacy',
} as const;

// 개인정보 안내 링크가 가는 곳. 옛 신청 화면(/beta)은 가입 화면으로 이동하므로 처리방침으로 보낸다.
export const buildBetaNoticePath = (): string => BETA_ROUTE_PATHS.privacy;

export const buildGuideSectionPath = (section: keyof typeof BETA_GUIDE_SECTIONS) =>
  `${BETA_ROUTE_PATHS.guide}#${BETA_GUIDE_SECTIONS[section]}`;

// Starter 템플릿 앱 경로. 제품 라우트가 아니다(라우터에서 렌더하지 않는다).
export const APP_BASE = '/app';
export const APP_ROUTE_PATHS = {
  home: APP_BASE,
  items: `${APP_BASE}/items`,
  itemDetail: `${APP_BASE}/items/:id`,
  settings: `${APP_BASE}/settings`,
} as const;

export const buildPublicHomePath = (locale: Locale) => `/${locale}`;
export const buildPublicFeaturesPath = (locale: Locale) => `/${locale}/features`;
export const buildAppHomePath = () => APP_ROUTE_PATHS.home;
export const buildAppItemsPath = () => APP_ROUTE_PATHS.items;
export const buildAppItemDetailPath = (id: string) =>
  `${APP_ROUTE_PATHS.items}/${encodeURIComponent(id)}`;
export const buildAppSettingsPath = () => APP_ROUTE_PATHS.settings;

export function toRelativeUnder(base: string, path: string): string {
  return path.slice(base.length).replace(/^\//, '');
}
