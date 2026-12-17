import { parseApprovedApiUrl, parseApprovedOauthOrigin } from '@/lib/beta-api/origin';

// 로그인·동의 주소를 빌드 env에서 읽는 경로(RPL-519). 값은 저장소에 쓰지 않는다.
// 비었거나 승인 호스트가 아니면 null(fail-closed). 값 존재만으로 로그인이 켜지지 않는다(VITE_LOGIN_ENABLED 별도).
export const LOGIN_CONSENT_ENV_KEYS = {
  loginUrl: 'VITE_LOGIN_URL',
  consentTokenUrl: 'VITE_CONSENT_TOKEN_URL',
  consentConfirmUrl: 'VITE_CONSENT_CONFIRM_URL',
  loginEnabled: 'VITE_LOGIN_ENABLED',
  oauthOrigin: 'VITE_OAUTH_ISSUER_ORIGIN',
} as const;

export type LoginConsentEnv = Partial<
  Record<(typeof LOGIN_CONSENT_ENV_KEYS)[keyof typeof LOGIN_CONSENT_ENV_KEYS], string>
>;

export interface ResolvedLoginConsentConfig {
  loginUrl: string | null;
  consentTokenUrl: string | null;
  consentConfirmUrl: string | null;
  oauthOrigin: string | null;
  loginEnabled: boolean;
}

export function resolveLoginConsentConfig(env: LoginConsentEnv): ResolvedLoginConsentConfig {
  const loginUrl = parseApprovedApiUrl(env[LOGIN_CONSENT_ENV_KEYS.loginUrl]);
  const token = parseApprovedApiUrl(env[LOGIN_CONSENT_ENV_KEYS.consentTokenUrl]);
  const confirm = parseApprovedApiUrl(env[LOGIN_CONSENT_ENV_KEYS.consentConfirmUrl]);
  // 동의 두 주소는 짝으로만 쓴다. 하나라도 실패하면 둘 다 null.
  const consentOk = token !== null && confirm !== null;
  return {
    loginUrl,
    consentTokenUrl: consentOk ? token : null,
    consentConfirmUrl: consentOk ? confirm : null,
    oauthOrigin: parseApprovedOauthOrigin(env[LOGIN_CONSENT_ENV_KEYS.oauthOrigin]),
    // 정확히 'true'이고 로그인 주소가 핀을 통과할 때만 ON.
    loginEnabled: env[LOGIN_CONSENT_ENV_KEYS.loginEnabled] === 'true' && loginUrl !== null,
  };
}
