import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';

import { DEVAI_AUTH_ENABLED } from './devai-auth-flag';

// 비밀번호 재설정을 여는 빌드인지 여부(RPL-631). 정확히 'true'이고 승인된 API 주소가 있을 때만 열린다.
// 닫힌 빌드는 로그인 화면에 링크를 두지 않고, 재설정 화면에는 입력칸 없이 준비 중만 보인다. 가입 스위치와는 관계없다.
export const PASSWORD_RESET_OPEN: boolean =
  import.meta.env.VITE_DEVAI_PASSWORD_RESET_ENABLED === 'true' &&
  DEVAI_AUTH_ENABLED &&
  parseApprovedApiOrigin(import.meta.env.VITE_BETA_API_ORIGIN ?? null) !== null;
