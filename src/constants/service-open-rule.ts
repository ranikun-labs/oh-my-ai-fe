// 기본 기능(이메일·Google 가입과 로그인, 비밀번호 재설정, 연결 해제)을 제공하는 빌드인지 정하는 유일한 규칙(RPL-673).
// 화면(service-open.ts)과 빌드 검사(scripts/legal-fields-gate.ts)가 함께 쓴다. 기능마다 따로 켜는 변수는 없다.
// 인증 연결이 켜져 있고 승인된 API 주소가 있으면 모두 열리고, 아니면 모두 준비 중이다.
import { parseApprovedApiOrigin } from '../lib/beta-api/origin';
import { DEVAI_AUTH_ENABLED } from './devai-auth-flag';

export function resolveServiceOpen(apiOrigin: string | null): boolean {
  return DEVAI_AUTH_ENABLED && parseApprovedApiOrigin(apiOrigin) !== null;
}
