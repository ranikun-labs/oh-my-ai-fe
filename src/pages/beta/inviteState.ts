// 초대 상태 결정. 화면은 유효·무효 두 가지만 다룬다(만료·사용됨·재발급을 구분하지 않는다).
// 토큰이 없으면 무효다. 토큰이 있으면 확인 API(BETA_API_ENDPOINTS.inviteCheckPath) 연결 전이라 확인 불가(null)다.
export type InviteState = 'valid' | 'invalid';

export function resolveInviteState(token: string | undefined): InviteState | null {
  if (!token) return 'invalid';
  return null;
}
