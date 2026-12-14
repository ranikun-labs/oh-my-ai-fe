import { BETA_API_ENDPOINTS } from '@/constants/beta-api';
import { canSendInviteToken, readInviteToken } from '@/pages/beta/inviteState';

// 초대 요청 빌더. 확인과 수락 모두 POST이고, 토큰은 요청 본문 {token}으로만 보낸다.
// 토큰은 URL 경로나 쿼리에 넣지 않는다(INVITE_TOKEN_TRANSPORT = 'body').
export interface InviteRequest {
  method: 'POST';
  url: string;
  headers: Record<string, string>;
  body: string;
}

// 공통 빌더. 요청을 만들 수 없으면 null이다.
// - 경로가 아직 정해지지 않았다(null, 현재 상태).
// - 토큰이 비었거나, 저장된 토큰과 다르다.
// - 이미 종결된 토큰이다(재사용 방지).
// - 경로에 토큰이 들어가는 요청은 만들지 않는다.
function buildTokenBodyRequest(token: string, path: string | null): InviteRequest | null {
  if (!path || !token) return null;
  if (path.includes(token)) return null;
  if (readInviteToken() !== token) return null;
  if (!canSendInviteToken()) return null;
  return {
    method: 'POST',
    url: path,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  };
}

// 초대 확인 요청. 상태를 바꾸지 않는다(확인만 한다). 경로는 확인 경로 상수를 쓴다.
export function buildInviteConfirmRequest(
  token: string,
  path: string | null = BETA_API_ENDPOINTS.inviteCheckPath,
): InviteRequest | null {
  return buildTokenBodyRequest(token, path);
}

// 초대 수락 요청. 수락은 1회만 소비된다. 경로는 수락 경로 상수를 쓴다.
export function buildInviteAcceptRequest(
  token: string,
  path: string | null = BETA_API_ENDPOINTS.inviteAcceptPath,
): InviteRequest | null {
  return buildTokenBodyRequest(token, path);
}
