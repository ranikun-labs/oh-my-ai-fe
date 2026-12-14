// 초대 토큰과 상태. 화면은 유효·무효 두 가지만 다룬다(만료·사용됨·재발급을 구분하지 않는다).
// 만료 시간은 FE에서 계산하지 않는다. 판정은 서버 응답만 따른다.
//
// 보관 규칙(FE 계약 v1)
// - 저장소는 sessionStorage 하나만 쓴다. localStorage, 쿠키, IndexedDB는 쓰지 않는다.
// - 링크 형식은 `/invite#t=<token>`이다. 토큰이 해시에 있으면 서버로 전송되지 않는다.
// - 화면에 들어오면 즉시 주소창에서 토큰을 지우고 sessionStorage에 옮긴다. 새로고침해도 여기서 다시 읽는다.
// - 탭끼리 동기화하지 않는다(BroadcastChannel, storage 이벤트를 쓰지 않는다). 탭마다 독립이다.
// - 토큰 원문은 활성 중에만 sessionStorage에 둔다. 종결 기록과 요청 횟수 기록에는 SHA-256 식별값만 남긴다.
//
// 종결 규칙
// - 확인 무효, 수락 성공, 수락 4xx(403 포함)는 즉시 토큰을 지우고 종결 기록(해시)을 남긴다.
// - 네트워크 오류·5xx·응답 없음은 토큰을 유지하고 재시도를 1회 허용한다.
// - 재시도 뒤 무효 또는 4xx는 "이미 수락됐을 수 있습니다" 복구 안내로 보낸다.
// - 종결된 토큰은 같은 토큰을 다시 저장해도 되살아나지 않는다.
//
// 요청 횟수 규칙(M-02)
// - 확인과 수락 각각 최초 1회 + 재시도 1회까지만 요청을 만든다. 횟수는 요청을 만드는 순간 기록한다.
// - 이 횟수는 FE 재시도 제한일 뿐이다. 서버의 일회용 소비(수락 1회)와 다른 장치다.

import { sha256Hex } from '@/lib/sha256';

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

export type InviteOp = 'confirm' | 'accept';

export type InviteView =
  'valid' | 'invalid' | 'accepted' | 'retry' | 'retry_exhausted' | 'already_accepted';

export interface InviteSettlement {
  // delete: 토큰을 지우고 종결 기록을 남긴다. keep: 토큰을 유지한다.
  action: 'delete' | 'keep';
  view: InviteView;
  // 재시도 버튼을 보여줄 수 있는지(1회 허용)
  canRetry: boolean;
}

export const MAX_INVITE_RECORDS = 20;
export const MAX_REQUESTS_PER_OP = 2; // 최초 1회 + 재시도 1회

const STORAGE_KEY = 'omai.beta.inviteToken';
const SETTLED_KEY = 'omai.beta.inviteSettled';
const BUDGET_KEY = 'omai.beta.inviteBudget';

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
      // 4xx는 일반 무효다. 단, 재시도 뒤에 오면 "이미 수락됐을 수 있음"으로 복구 처리한다(applyInviteSettlement).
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

// 재시도 뒤 무효 응답(확인 무효, 4xx)은 같은 복구 안내로 바꾸고 토큰을 지운다.
// 실제 수락 여부를 알 수 없으므로 성공이나 실패로 단정하지 않는 문구를 쓴다.
// 계정이 있는지 없는지는 드러내지 않는다.
export function applyInviteSettlement(
  response: InviteResponse,
  attempt: InviteAttempt,
): InviteSettlement {
  const retryAfterInvalid =
    attempt === 2 && (response.kind === 'confirm_invalid' || response.kind === 'client_error');
  const decided: InviteSettlement = retryAfterInvalid
    ? { action: 'delete', view: 'already_accepted', canRetry: false }
    : decideInviteSettlement(response, attempt);
  if (decided.action === 'delete') {
    const token = readInviteToken();
    if (token !== null) markInviteSettled(token);
    clearInviteToken();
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

function readRaw(key: string): string | null | undefined {
  const store = storage();
  if (!store) return undefined;
  try {
    return store.getItem(key);
  } catch {
    return undefined;
  }
}

function writeRaw(key: string, value: string | null): boolean {
  const store = storage();
  if (!store) return false;
  try {
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

// 접근 실패는 undefined로 돌려준다. 호출하는 쪽은 실패하면 요청을 만들지 않는다(fail closed).
function readList(key: string): string[] | undefined {
  const raw = readRaw(key);
  if (raw === undefined) return undefined;
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((x) => typeof x === 'string') ? parsed : [];
  } catch {
    return [];
  }
}

// 종결 기록(해시) 목록. 최근 MAX_INVITE_RECORDS개만 남긴다.
function isSettledDigest(digest: string): boolean | undefined {
  const list = readList(SETTLED_KEY);
  if (list === undefined) return undefined;
  return list.includes(digest);
}

function markInviteSettled(token: string): void {
  const digest = sha256Hex(token);
  const list = readList(SETTLED_KEY) ?? [];
  const next = [...list.filter((x) => x !== digest), digest].slice(-MAX_INVITE_RECORDS);
  writeRaw(SETTLED_KEY, JSON.stringify(next));
}

// 이 토큰을 저장해도 되는지. 종결된 토큰이거나 저장소를 쓸 수 없으면 false다.
export function canStoreInviteToken(token: string): boolean {
  const settled = isSettledDigest(sha256Hex(token));
  return settled === false;
}

export function storeInviteToken(token: string): boolean {
  if (!canStoreInviteToken(token)) return false;
  return writeRaw(STORAGE_KEY, token);
}

export function readInviteToken(): string | null {
  const raw = readRaw(STORAGE_KEY);
  return raw === undefined ? null : raw;
}

export function clearInviteToken(): void {
  writeRaw(STORAGE_KEY, null);
}

// 보낼 수 있는 조건: 저장된 토큰이 있고, 종결되지 않았고, 저장소를 읽을 수 있다.
export function canSendInviteToken(): boolean {
  const token = readInviteToken();
  if (token === null) return false;
  return isSettledDigest(sha256Hex(token)) === false;
}

// 요청 횟수 기록. 토큰 해시와 작업(확인/수락)별로 센다. 새로고침·재저장으로 초기화되지 않는다.
// 기록을 쓸 수 없으면 false다(요청을 만들지 않는다).
export function consumeInviteRequestBudget(token: string, op: InviteOp): boolean {
  const raw = readRaw(BUDGET_KEY);
  if (raw === undefined) return false;
  let records: Record<string, Partial<Record<InviteOp, number>>> = {};
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        records = parsed as typeof records;
      }
    } catch {
      return false;
    }
  }
  const digest = sha256Hex(token);
  const entry = records[digest] ?? {};
  const used = entry[op] ?? 0;
  if (used >= MAX_REQUESTS_PER_OP) return false;
  const next = { ...records, [digest]: { ...entry, [op]: used + 1 } };
  const keys = Object.keys(next);
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_INVITE_RECORDS))) {
    delete next[key];
  }
  return writeRaw(BUDGET_KEY, JSON.stringify(next));
}
