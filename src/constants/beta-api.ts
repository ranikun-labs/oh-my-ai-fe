import { resolveLoginConsentConfig } from '@/lib/beta-api/login-consent-config';
import {
  parseApprovedApiOrigin,
  parseApprovedOauthOrigin,
  parseMcpServerUrl,
} from '@/lib/beta-api/origin';

// 무료 Beta API 경로·도메인의 단일 원본. 값이 정해지기 전까지 모두 null(미정)이다.
// 주소·경로가 생기면 이 파일의 값만 바꾼다. 화면 컴포넌트에는 주소나 경로를 쓰지 않는다.

// Beta 공개 API(신청·초대·연결)가 열렸는지 여부. 지금은 Draft 상태라 꺼져 있다.
export const BETA_PUBLIC_API_ENABLED = false;

export interface BetaApiEndpoints {
  baseUrl: string | null;
  applyPath: string | null;
  inviteCheckPath: string | null;
  inviteAcceptPath: string | null;
  sharedIdentityAuthUrl: string | null;
  mcpServerUrl: string | null;
  oauthConsentPath: string | null;
  oauthDisconnectPath: string | null;
}

// 고정 경로의 단일 출처. 요청 빌더와 API 클라이언트가 모두 이 값을 쓴다(두 계층 경로 중복 제거).
export const BETA_API_FIXED_PATHS = {
  inviteConfirm: '/beta/invite',
  inviteAccept: '/beta/invite/accept',
} as const;

export const BETA_API_ENDPOINTS: BetaApiEndpoints = {
  baseUrl: null,
  applyPath: null,
  inviteCheckPath: BETA_API_FIXED_PATHS.inviteConfirm,
  inviteAcceptPath: BETA_API_FIXED_PATHS.inviteAccept,
  sharedIdentityAuthUrl: null,
  mcpServerUrl: null,
  oauthConsentPath: null,
  oauthDisconnectPath: null,
};

// 초대 토큰 전송 방식(FE 계약 v1). 토큰은 URL 경로나 쿼리에 넣지 않고 요청 본문으로만 보낸다.
// 이유: URL은 서버 접근 로그·브라우저 기록·Referer에 남을 수 있다.
export const INVITE_TOKEN_TRANSPORT = 'body' as const;

// 빌드 시 주입되는 Origin 변수 이름(확정, RPL-519). 값은 저장소에 쓰지 않고 `.env.example`에는 이름만 둔다.
export const BETA_ORIGIN_ENV_KEYS = {
  app: 'VITE_APP_ORIGIN',
  betaApi: 'VITE_BETA_API_ORIGIN',
  oauthIssuer: 'VITE_OAUTH_ISSUER_ORIGIN',
  mcpServer: 'VITE_MCP_SERVER_URL',
} as const;

export type BetaOriginEnv = Partial<
  Record<(typeof BETA_ORIGIN_ENV_KEYS)[keyof typeof BETA_ORIGIN_ENV_KEYS], string>
>;

export interface ResolvedBetaOrigins {
  appOrigin: string | null;
  betaApiOrigin: string | null;
  oauthIssuerOrigin: string | null;
  mcpServerUrl: string | null;
}

// 값을 https 절대 URL로만 받는다. 비었거나 형식이 틀리면 null(fail-closed). 기본값으로 가짜 도메인을 넣지 않는다.
function readHttpsUrl(value: string | undefined): string | null {
  // 공백을 잘라 내지 않는다(R-02). 앞뒤 공백이 붙은 원문은 형식이 맞아도 거부한다.
  const raw = value ?? '';
  if (raw.trim() === '' || raw !== raw.trim()) return null;
  const trimmed = raw;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

// Beta API 호출 대상은 기능 스위치가 ON일 때만 살아 있다. 스위치가 OFF면 값이 있어도 null이라 호출 빌더가 요청을 만들지 못한다.
export function resolveBetaOrigins(
  env: BetaOriginEnv,
  apiEnabled: boolean = BETA_PUBLIC_API_ENABLED,
): ResolvedBetaOrigins {
  return {
    appOrigin: readHttpsUrl(env[BETA_ORIGIN_ENV_KEYS.app]),
    betaApiOrigin: apiEnabled
      ? parseApprovedApiOrigin(readHttpsUrl(env[BETA_ORIGIN_ENV_KEYS.betaApi]))
      : null,
    oauthIssuerOrigin: parseApprovedOauthOrigin(
      readHttpsUrl(env[BETA_ORIGIN_ENV_KEYS.oauthIssuer]),
    ),
    mcpServerUrl: parseMcpServerUrl(readHttpsUrl(env[BETA_ORIGIN_ENV_KEYS.mcpServer])),
  };
}

export const BETA_ORIGINS = resolveBetaOrigins(import.meta.env);
const LOGIN_CONSENT = resolveLoginConsentConfig(import.meta.env);

// 요청 빌더가 쓰는 Origin. 환경 입력을 정책 상수(APPROVED_BETA_API_ORIGIN)와 대조한 값이고, 스위치가 OFF면 null이다.
// 허용 목적지는 이 Origin과 위 inviteCheckPath·inviteAcceptPath 두 경로뿐이다.
export const BETA_API_ORIGIN: string | null = BETA_ORIGINS.betaApiOrigin;

// 연결 해제 경로 두 개(m1). 시작 경로(최상위 이동)와 해제 요청 경로(OAuth Lambda)를 나눈다.
// 실제 값은 Foundation 계약 PR 확정 전까지 null이다. null이면 해제 호출을 하지 않는다.
export const DISCONNECT_START_PATH: string | null = null;
export const DISCONNECT_COMPLETE_PATH: string | null = null;

// 가입 화면 제출 경로(미정). Identity 가입 연결이 확정되기 전까지 null이며, null이면 제출 요청을 만들지 않는다(§5.2).
export const SIGNUP_SUBMIT_TARGET: string | null = null;

// 로그인 화면 제출 대상은 SHARED_IDENTITY_AUTH_URL(lib/beta-api)을 그대로 쓴다. 별도 값을 두지 않는다.
// 허용·거부 제출 경로(OAuth 동의, 미정). 동의 화면은 OAuth 서버 소유라 연결 PR에서 정한다(§6).
export const CONSENT_SUBMIT_TARGET: string | null = null;

// 동의 확인·토큰 발급 API의 전체 주소(미정). 호스트·경로가 확정되기 전까지 null이며, null이면 호출하지 않는다.
// 토큰 발급 경로는 발効 계약 문서에 없고 #101 Draft(미병합)에만 있어 경로 문자열을 여기에 굳히지 않는다.
export const CONSENT_CONFIRM_URL: string | null = LOGIN_CONSENT.consentConfirmUrl;
export const CONSENT_TOKEN_URL: string | null = LOGIN_CONSENT.consentTokenUrl;

// 동의 후 이동할 OAuth Origin. 승인 Origin과 정확히 같을 때만 값이 있고, 아니면 null(이동 안 함).
export const CONSENT_REDIRECT_ORIGIN: string | null = LOGIN_CONSENT.oauthOrigin;

// Identity 로그인 API의 전체 주소(미정). 계약상 경로는 승인 Origin 아래 `/api/v1/auth/login`(platform-services dev 717cd68)이지만
// 운영 활성화 전까지 값을 굳히지 않는다. null이면 호출하지 않고 로그인은 '준비 중'이다. 값은 승인 Origin과 정확히 같은 https 주소만 통과한다.
export const LOGIN_URL: string | null = LOGIN_CONSENT.loginUrl;

// 로그인 스위치. VITE_LOGIN_ENABLED가 'true'이고 LOGIN_URL이 핀을 통과할 때만 true.
export const LOGIN_ENABLED: boolean = LOGIN_CONSENT.loginEnabled;
