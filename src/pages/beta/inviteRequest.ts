import { BETA_API_ENDPOINTS, BETA_API_ORIGIN } from '@/constants/beta-api';
import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';
import {
  beginInviteAttempt,
  canSendInviteToken,
  readInviteToken,
  type InviteOp,
} from '@/pages/beta/inviteState';

// 초대 요청 빌더. 확인과 수락 모두 POST이고, 토큰은 요청 본문 {token}으로만 보낸다.
// 토큰은 URL 경로나 쿼리에 넣지 않는다(INVITE_TOKEN_TRANSPORT = 'body').
export interface InviteRequest {
  method: 'POST';
  url: string;
  headers: Record<string, string>;
  body: string;
  // 응답을 되돌려 반영할 때 쓰는 식별자. 요청을 시작한 시점의 토큰 해시와 요청 ID다.
  tokenHash: string;
  id: string;
  attempt: 1 | 2;
}

// 허용 목적지 목록. 고정 Origin과 고정 경로 두 개만 허용한다. 범용 URL 검사기가 아니다.
export interface InviteDestinations {
  origin: string | null;
  paths: Record<InviteOp, string | null>;
}

export const APPROVED_INVITE_DESTINATIONS: InviteDestinations = {
  origin: BETA_API_ORIGIN,
  paths: {
    confirm: BETA_API_ENDPOINTS.inviteCheckPath,
    accept: BETA_API_ENDPOINTS.inviteAcceptPath,
  },
};

const ORIGIN_PATTERN = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*(:\d{2,5})?$/;
// 쿼리(?), 프래그먼트(#), 퍼센트 인코딩(%), 상대 경로 기호를 허용하지 않는다.
const PATH_PATTERN = /^\/[A-Za-z0-9_\-/]+$/;

// 내부 검증 함수. 요청한 목적지가 승인 목적지와 정확히 같고 형식도 맞을 때만 URL을 돌려준다.
// 운영 빌더는 세 번째 인자를 생략해 승인 상수만 쓴다. 테스트는 승인 값을 넘겨 거부 경우를 확인한다.
export function allowedInviteUrl(
  op: InviteOp,
  requested: InviteDestinations,
  approved: InviteDestinations = APPROVED_INVITE_DESTINATIONS,
): string | null {
  const origin = approved.origin;
  const path = approved.paths[op];
  if (!origin || !path) return null;
  // 승인 Origin 정책은 API 클라이언트와 같은 함수(parseApprovedApiOrigin)로 검사한다.
  if (parseApprovedApiOrigin(origin) !== origin) return null;
  if (requested.origin !== origin || requested.paths[op] !== path) return null;
  if (!ORIGIN_PATTERN.test(origin)) return null;
  if (!PATH_PATTERN.test(path)) return null;
  return origin + path;
}

// 공통 빌더. 목적지는 인자로 받지 않고 승인 상수만 쓴다. 아래 조건을 모두 통과해야 요청을 만든다.
// - 승인 목적지가 있고 형식이 맞다.
// - 저장된 토큰과 같고, 종결·차단되지 않았다.
// - 요청 상태 기록을 먼저 쓸 수 있고, 상태상 이 작업을 시작해도 된다(진행 중·재시도 조건은 inviteState.ts).
// 서버의 일회용 소비(수락 1회)와 이 상태 전이는 서로 다른 장치다.
function buildInviteRequest(op: InviteOp, token: string): InviteRequest | null {
  if (!token) return null;
  const url = allowedInviteUrl(op, APPROVED_INVITE_DESTINATIONS);
  if (!url) return null;
  if (url.includes(token)) return null;
  if (readInviteToken() !== token) return null;
  if (!canSendInviteToken()) return null;
  const begun = beginInviteAttempt(token, op);
  if (!begun) return null;
  return {
    method: 'POST',
    url,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
    tokenHash: begun.tokenHash,
    id: begun.id,
    attempt: begun.attempt,
  };
}

// 초대 확인 요청. 상태를 바꾸지 않는다(확인만 한다).
export function buildInviteConfirmRequest(token: string): InviteRequest | null {
  return buildInviteRequest('confirm', token);
}

// 초대 수락 요청. 서버에서 1회만 소비된다.
export function buildInviteAcceptRequest(token: string): InviteRequest | null {
  return buildInviteRequest('accept', token);
}
