// Google로 계속하기(RPL-557)의 시작 주소 조립. 로그인·가입 화면이 같은 함수를 쓴다.
// 시작은 최상위 전체 페이지 이동이라 fetch를 쓰지 않는다. 서버가 Google 인증을 마치고 FE 완료 페이지로 되돌려 보낸다.
// 동의 진입값(G3)이 있으면 같은 쿼리를 그대로 붙여 완료 뒤 동의 화면으로 이어지게 한다. 없으면 웹 로그인이다.
import { SERVICE_OPEN } from '@/constants/service-open';
import {
  parseConsentEntry,
  type ConsentEntry,
  type ConsentEntryParse,
} from '@/lib/beta-api/consent-entry';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

// 서버 계약 경로(platform-services 구현 중). 승인 Beta API Origin 아래에만 붙는다.
export const DEVAI_GOOGLE_START_PATH = '/api/v1/auth/dev-ai/google/start';

// Google은 기본 기능이라 따로 켜는 변수가 없다(RPL-673). 버튼, 완료·가입 확인 화면, 연결 해제가 같은 값을 쓴다.
// 승인된 API 주소가 없는 빌드는 Google 화면이 모두 준비 중이고 시작 주소도 만들지 않는다.
export const googleLoginAvailable = (): boolean => SERVICE_OPEN;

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
