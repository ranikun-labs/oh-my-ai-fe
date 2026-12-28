import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';

import { DEVAI_AUTH_ENABLED } from './devai-auth-flag';
import { SIGNUP_OPEN } from './signup-open';

// 이메일로 가입하는 화면을 여는 빌드인지 여부(RPL-673). 정확히 'true'이고 Dev AI 인증과 승인된 API 주소가 있을 때만 연다.
// 꺼진 빌드는 지금 가입 화면과 같다. 서버 이메일 가입이 준비되기 전에는 이 값을 켜지 않는다.
export const EMAIL_SIGNUP_OPEN: boolean =
  import.meta.env.VITE_DEVAI_EMAIL_SIGNUP_ENABLED === 'true' &&
  SIGNUP_OPEN &&
  DEVAI_AUTH_ENABLED &&
  parseApprovedApiOrigin(import.meta.env.VITE_BETA_API_ORIGIN ?? null) !== null;
