// 초대 토큰과 상태. 화면은 유효·무효 두 가지만 다룬다(만료·사용됨·재발급을 구분하지 않는다).
//
// 토큰 보관 규칙
// - 링크 형식은 `/invite#t=<token>`이다. 토큰이 해시에 있으면 서버로 전송되지 않는다.
// - 화면에 들어오면 즉시 주소창에서 토큰을 지우고 sessionStorage에 옮긴다. 새로고침해도 여기서 다시 읽는다.
// - 수락 성공, 무효, 만료 응답을 받으면 바로 sessionStorage에서 지운다.
// - 토큰은 로그·DOM·외부 요청에 쓰지 않는다.

export type InviteState = 'valid' | 'invalid';

export type InviteSettleOutcome = 'accepted' | 'invalid' | 'expired';

const STORAGE_KEY = 'omai.beta.inviteToken';

// 토큰이 없으면 무효다. 토큰이 있을 때 확인 API(BETA_API_ENDPOINTS.inviteCheckPath)가 연결 전이면 확인 불가(null)다.
// `tokenPresent`가 null이면 아직 확인 중이다.
export function resolveInviteState(tokenPresent: boolean | null): InviteState | null {
  if (tokenPresent === null) return null;
  return tokenPresent ? null : 'invalid';
}

// 수락 버튼과 "유효" 문구를 같은 조건으로 묶는다. 둘 중 하나만 켜지는 일을 막는다.
export function isAcceptReady(state: InviteState | null, apiEnabled: boolean): boolean {
  return state === 'valid' && apiEnabled;
}

// `#t=<token>` 해시에서 토큰을 꺼낸다. 없으면 null.
export function parseInviteHash(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const token = new URLSearchParams(raw).get('t');
  return token && token.length > 0 ? token : null;
}

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function storeInviteToken(token: string): void {
  storage()?.setItem(STORAGE_KEY, token);
}

export function readInviteToken(): string | null {
  return storage()?.getItem(STORAGE_KEY) ?? null;
}

export function clearInviteToken(): void {
  storage()?.removeItem(STORAGE_KEY);
}

// 응답 결과를 받으면 토큰을 지운다. 성공·무효·만료 모두 같은 규칙이다.
export function settleInviteResponse(outcome: InviteSettleOutcome): void {
  switch (outcome) {
    case 'accepted':
    case 'invalid':
    case 'expired':
      clearInviteToken();
      return;
    default: {
      const exhausted: never = outcome;
      return exhausted;
    }
  }
}
