import { BETA_API_ENDPOINTS } from '@/constants/beta-api';
import { canSendInviteToken, readInviteToken } from '@/pages/beta/inviteState';

// 초대 수락 요청 빌더. 토큰은 요청 본문으로만 보내고 URL에는 넣지 않는다(INVITE_TOKEN_TRANSPORT = 'body').
export interface InviteAcceptRequest {
  method: 'POST';
  url: string;
  headers: Record<string, string>;
  body: string;
}

// 요청을 만들 수 없으면 null이다.
// - 수락 경로가 아직 정해지지 않았다(null, 현재 상태).
// - 저장된 토큰이 없거나, 이미 종결된 토큰이다(재사용 방지).
// - 전달한 토큰이 저장된 토큰과 다르다.
export function buildInviteAcceptRequest(
  token: string,
  path: string | null = BETA_API_ENDPOINTS.inviteAcceptPath,
): InviteAcceptRequest | null {
  if (!path || !token) return null;
  if (path.includes(token)) return null; // 경로에 토큰이 들어가는 요청은 만들지 않는다.
  if (readInviteToken() !== token) return null;
  if (!canSendInviteToken()) return null;
  return {
    method: 'POST',
    url: path,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  };
}
