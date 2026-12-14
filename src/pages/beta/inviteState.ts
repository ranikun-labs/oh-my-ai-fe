// 초대 토큰과 상태. 화면은 유효·무효 두 가지만 다룬다(만료·사용됨·재발급을 구분하지 않는다).
// 만료 시간은 FE에서 계산하지 않는다. 판정은 서버 응답만 따른다.
//
// 보관 규칙(FE 계약 v1)
// - 저장소는 sessionStorage 하나만 쓴다. localStorage, 쿠키, IndexedDB는 쓰지 않는다.
// - 링크 형식은 `/invite#t=<token>`이다. 토큰이 해시에 있으면 서버로 전송되지 않는다.
// - 화면에 들어오면 즉시 주소창에서 토큰을 지우고 sessionStorage에 옮긴다. 새로고침해도 여기서 다시 읽는다.
// - 탭끼리 동기화하지 않는다(BroadcastChannel, storage 이벤트를 쓰지 않는다). 탭마다 독립이다.
// - 토큰은 로그·DOM·URL에 쓰지 않는다.
//
// 종결 규칙
// - 확인 결과가 무효이거나, 수락이 성공했거나, 수락이 4xx(403 포함)로 끝나면 즉시 삭제하고 종결 표시를 남긴다.
// - 네트워크 오류·5xx·응답 없음이면 토큰을 유지하고 재시도를 1회 허용한다.
// - 재시도 응답이 무효이면 "이미 수락됐을 수 있습니다"를 보여준다(가짜 성공도 가짜 실패도 아니다).

export type InviteState = 'valid' | 'invalid';

// 서버 응답을 FE가 구분하는 종류. 응답 본문의 내용은 여기 담지 않는다.
export type InviteResponse =
  | { kind: 'confirm_valid' }
  | { kind: 'confirm_invalid' }
  | { kind: 'accepted' }
  | { kind: 'client_error'; status: number }
  | { kind: 'retryable'; reason: 'network' | 'server' | 'no_response' };

// 1 = 첫 요청, 2 = 재시도 요청
export type InviteAttempt = 1 | 2;

export type InviteView =
  'valid' | 'invalid' | 'accepted' | 'retry' | 'retry_exhausted' | 'already_accepted';

export interface InviteSettlement {
  // delete: 토큰을 지우고 종결 표시를 남긴다. keep: 토큰을 유지한다.
  action: 'delete' | 'keep';
  view: InviteView;
  // 재시도 버튼을 보여줄 수 있는지(1회 허용)
  canRetry: boolean;
}

const STORAGE_KEY = 'omai.beta.inviteToken';
const TERMINAL_KEY = 'omai.beta.inviteTerminal';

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

// 서버 응답 하나를 화면 결과와 토큰 처리로 바꾼다. 순수 함수라 단위 테스트로 모든 경우를 확인한다.
export function decideInviteSettlement(
  response: InviteResponse,
  attempt: InviteAttempt,
): InviteSettlement {
  switch (response.kind) {
    case 'confirm_valid':
      return { action: 'keep', view: 'valid', canRetry: false };
    case 'confirm_invalid':
      return { action: 'delete', view: 'invalid', canRetry: false };
    case 'accepted':
      return { action: 'delete', view: 'accepted', canRetry: false };
    case 'client_error':
      // 4xx(400·403·404 등)는 모두 일반 무효로 처리한다. 사유를 구분해 보여주지 않는다.
      return { action: 'delete', view: 'invalid', canRetry: false };
    case 'retryable':
      if (attempt === 1) return { action: 'keep', view: 'retry', canRetry: true };
      return { action: 'keep', view: 'retry_exhausted', canRetry: false };
    default: {
      const exhausted: never = response;
      return exhausted;
    }
  }
}

// 재시도 후 무효 응답은 "이미 수락됐을 수 있음"으로 바꾼다. 첫 요청의 무효와 구분한다.
// 계정이 있는지 없는지는 드러내지 않는다.
export function applyInviteSettlement(
  response: InviteResponse,
  attempt: InviteAttempt,
): InviteSettlement {
  const decided =
    response.kind === 'confirm_invalid' && attempt === 2
      ? { action: 'delete' as const, view: 'already_accepted' as const, canRetry: false }
      : decideInviteSettlement(response, attempt);
  if (decided.action === 'delete') {
    clearInviteToken();
    markInviteTerminal();
  }
  return decided;
}

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function storeInviteToken(token: string): void {
  const store = storage();
  store?.removeItem(TERMINAL_KEY); // 새 링크는 새 토큰이므로 종결 표시를 지운다.
  store?.setItem(STORAGE_KEY, token);
}

export function readInviteToken(): string | null {
  return storage()?.getItem(STORAGE_KEY) ?? null;
}

export function clearInviteToken(): void {
  storage()?.removeItem(STORAGE_KEY);
}

function markInviteTerminal(): void {
  storage()?.setItem(TERMINAL_KEY, '1');
}

// 한 번 종결된 토큰은 다시 보내지 않는다. 보낼 수 있는 조건은 "토큰이 있고 종결되지 않음"뿐이다.
export function canSendInviteToken(): boolean {
  const store = storage();
  if (!store) return false;
  return store.getItem(STORAGE_KEY) !== null && store.getItem(TERMINAL_KEY) === null;
}
