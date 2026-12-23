// Google로 계속하기(RPL-557)의 시작 주소 조립. 로그인·가입 화면이 같은 함수를 쓴다.
// 시작은 최상위 전체 페이지 이동이라 fetch를 쓰지 않는다. 서버가 Google 인증을 마치고 FE 완료 페이지로 되돌려 보낸다.
// 동의 진입값(G3)이 있으면 같은 쿼리를 그대로 붙여 완료 뒤 동의 화면으로 이어지게 한다. 없으면 웹 로그인이다.
import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';
import {
  DEVAI_GOOGLE_BUTTON_ENABLED,
  DEVAI_GOOGLE_LOGIN_ENABLED,
} from '@/constants/devai-google-flag';
import {
  parseConsentEntry,
  type ConsentEntry,
  type ConsentEntryParse,
} from '@/lib/beta-api/consent-entry';
import { APPROVED_BETA_API_ORIGIN, parseApprovedApiOrigin } from '@/lib/beta-api/origin';

// 서버 계약 경로(platform-services 구현 중). 승인 Beta API Origin 아래에만 붙는다.
export const DEVAI_GOOGLE_START_PATH = '/api/v1/auth/dev-ai/google/start';

// 켜짐 조건 셋 모두: 인증 연결 스위치 ON, Google 스위치 'true', 빌드 Origin이 승인 값과 정확히 같음.
// 하나라도 아니면 Google 화면이 모두 준비 중이고 시작 주소도 만들지 않는다.
export function googleLoginAvailable(): boolean {
  return (
    DEVAI_AUTH_ENABLED &&
    DEVAI_GOOGLE_LOGIN_ENABLED &&
    parseApprovedApiOrigin(import.meta.env.VITE_BETA_API_ORIGIN ?? null) !== null
  );
}

// 'Google로 계속하기' 버튼과 Google 가입 안내의 표시 조건. Google 화면이 켜져 있고 버튼 스위치도 켜져 있어야 한다.
export function googleButtonVisible(): boolean {
  return googleLoginAvailable() && DEVAI_GOOGLE_BUTTON_ENABLED;
}

function buildEntryQuery(entry: ConsentEntry): string {
  const params = new URLSearchParams({
    clientId: entry.clientId,
    interactionUid: entry.interactionUid,
    bindingHash: entry.bindingHash,
  });
  if (entry.scope !== undefined) params.set('scope', entry.scope);
  return params.toString();
}

// 진입값이 잘못됐으면 null(시작 안 함). 웹 로그인(kind none)은 쿼리 없이 시작한다.
export function buildGoogleStartHref(parsed: ConsentEntryParse): string | null {
  if (!googleLoginAvailable() || parsed.kind === 'invalid') return null;
  const query = parsed.kind === 'ok' ? buildEntryQuery(parsed.entry) : '';
  // 쿼리를 만든 뒤 같은 파서로 다시 검사한다. 통과하지 못하면 시작하지 않는다.
  if (query !== '' && parseConsentEntry(`?${query}`).kind !== 'ok') return null;
  return `${APPROVED_BETA_API_ORIGIN}${DEVAI_GOOGLE_START_PATH}${query === '' ? '' : `?${query}`}`;
}
