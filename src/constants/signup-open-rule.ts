// 가입이 열렸는지 정하는 유일한 규칙(RPL-446). 화면(signup-open.ts)과 빌드 검사(scripts/legal-fields-gate.ts)가 함께 쓴다.
// 스위치가 정확히 'true'이고, 인증 연결이 켜져 있고, 승인된 API 주소가 있을 때만 열린다. 그 밖에는 모두 닫힘이다.
import { parseApprovedApiOrigin } from '../lib/beta-api/origin';
import { DEVAI_AUTH_ENABLED } from './devai-auth-flag';

export function isSignupRequested(signupFlag: unknown): boolean {
  return signupFlag === 'true';
}

// 법률 고지 검사를 적용할 빌드인지 여부. Google 로그인도 새 가입으로 이어질 수 있어 함께 본다.
export function needsLegalNotice(input: {
  signupFlag: unknown;
  googleFlag: unknown;
  apiOrigin: string | null;
}): boolean {
  return input.googleFlag === 'true' || resolveSignupOpen(input.signupFlag, input.apiOrigin);
}

export function resolveSignupOpen(signupFlag: unknown, apiOrigin: string | null): boolean {
  return (
    isSignupRequested(signupFlag) &&
    DEVAI_AUTH_ENABLED &&
    parseApprovedApiOrigin(apiOrigin) !== null
  );
}
