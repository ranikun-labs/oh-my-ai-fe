import { DEVAI_AUTH_ENABLED, DEVAI_AUTH_PATHS, DEVAI_CONSENT_PATHS } from '@/constants/devai-auth';
import { DEVAI_GOOGLE_LOGIN_ENABLED } from '@/constants/devai-google-flag';
import { PASSWORD_RESET_OPEN } from '@/constants/password-reset-open';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import type { ConsentTargets } from '@/lib/beta-api/consent';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';

// 단일 연결 지점. 스위치가 꺼져 있으면 fetch를 부르지 않는다. 값은 빌드 시 주입(env)만 출처로 쓰고 승인 Origin과 정확히 같을 때만 통과한다.
// 로그인 화면·동의 화면이 켜짐 경로에서 이 인스턴스를 쓴다. 계약 발효·Owner 확인 전 활성화 금지.
export const devAiAuth = createDevAiAuthClient({
  origin: import.meta.env.VITE_BETA_API_ORIGIN ?? null,
  enabled: DEVAI_AUTH_ENABLED,
  signupOpen: SIGNUP_OPEN,
  passwordResetOpen: PASSWORD_RESET_OPEN,
  googleOpen: DEVAI_GOOGLE_LOGIN_ENABLED,
  paths: DEVAI_AUTH_PATHS,
});

// 켜짐 경로의 동의 API 주소(G4 발급·G2 확정). 클라이언트가 호출 가능할 때(켜짐 + 승인 Origin)만 값이 있다. 아니면 null이라 호출하지 않는다.
export const devAiConsentTargets: ConsentTargets = devAiAuth.isAvailable()
  ? {
      confirmUrl: `${APPROVED_BETA_API_ORIGIN}${DEVAI_CONSENT_PATHS.confirm}`,
      tokenUrl: `${APPROVED_BETA_API_ORIGIN}${DEVAI_CONSENT_PATHS.token}`,
      codeRequestUrl: `${APPROVED_BETA_API_ORIGIN}${DEVAI_CONSENT_PATHS.codeRequest}`,
      codeConfirmUrl: `${APPROVED_BETA_API_ORIGIN}${DEVAI_CONSENT_PATHS.codeConfirm}`,
    }
  : { confirmUrl: null, tokenUrl: null };
