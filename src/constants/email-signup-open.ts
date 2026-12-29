import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';

import { DEVAI_AUTH_ENABLED } from './devai-auth-flag';
import { SIGNUP_OPEN } from './signup-open';

// 이메일로 가입하는 화면을 여는 빌드인지 여부(RPL-673). 이메일 가입은 기본 기능이라 따로 켜는 변수가 없다.
// 가입이 열려 있고 Dev AI 인증과 승인된 API 주소가 있으면 언제나 연다.
export const EMAIL_SIGNUP_OPEN: boolean =
  SIGNUP_OPEN &&
  DEVAI_AUTH_ENABLED &&
  parseApprovedApiOrigin(import.meta.env.VITE_BETA_API_ORIGIN ?? null) !== null;
