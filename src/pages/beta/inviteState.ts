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
// - 종결 기록을 남기지 못했거나 원문을 지우지 못하면 정상 종결로 보지 않는다. 이 페이지 실행 동안 요청을 막는다(blocked).
//
// 상한 정책(M-01, M-02)
// - 종결 기록과 요청 횟수 기록은 최대 MAX_INVITE_RECORDS개다. 상한에 도달하면 오래된 기록을 지우지 않는다.
// - 상한에 도달하면 새 토큰은 저장하지 않는다(fail closed). 사용자에게는 "새 탭에서 다시 열어 주세요"를 보여준다.
// - 기록을 밀어내면 이미 종결된 토큰이 다시 살아나거나 재시도 횟수가 초기화되므로 밀어내지 않는다.
//
// 요청 횟수 규칙(M-02)
// - 확인은 최초 1회 + 재시도 1회까지 요청을 만든다. 수락의 두 번째 요청은 첫 요청 결과가 재시도 가능한 실패로 기록됐을 때만 만든다.
// - 횟수는 요청을 만드는 순간 기록한다.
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
  'valid' | 'invalid' | 'accepted' | 'retry' | 'retry_exhausted' | 'already_accepted' | 'blocked';

export interface InviteSettlement {
  // delete: 토큰을 지우고 종결 기록을 남긴다. keep: 토큰을 유지한다.
  action: 'delete' | 'keep';
  view: InviteView;
  // 재시도 버튼을 보여줄 수 있는지(1회 허용)
  canRetry: boolean;
}

// 저장 기록을 남길 수 없는 경우 이 페이지 실행 동안 차단할 토큰 해시 목록.
const blockedDigests = new Set<string>();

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
// 종결 기록이나 원문 삭제에 실패하면 정상 종결이 아니라 blocked로 돌린다.
export function applyInviteSettlement(
  response: InviteResponse,
  attempt: InviteAttempt,
): InviteSettlement {
  const retryAfterInvalid =
    attempt === 2 && (response.kind === 'confirm_invalid' || response.kind === 'client_error');
  const decided: InviteSettlement = retryAfterInvalid
    ? { action: 'delete', view: 'already_accepted', canRetry: false }
    : decideInviteSettlement(response, attempt);
  if (decided.action !== 'delete') return decided;

  const token = readInviteToken();
  if (token === null) {
    clearInviteToken();
    return decided;
  }
  const digest = sha256Hex(token);
  const recorded = markInviteSettled(token);
  const cleared = clearInviteToken();
  if (!recorded || !cleared) {
    blockedDigests.add(digest);
    return { action: 'keep', view: 'blocked', canRetry: false };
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

// 종결 기록(해시) 목록. 상한에 도달하면 지우지 않고 새 기록을 거부한다.
function isSettledDigest(digest: string): boolean | undefined {
  const list = readList(SETTLED_KEY);
  if (list === undefined) return undefined;
  return list.includes(digest);
}

// 종결 기록을 남긴다. 성공했을 때만 true다.
function markInviteSettled(token: string): boolean {
  const digest = sha256Hex(token);
  const list = readList(SETTLED_KEY);
  if (list === undefined) return false;
  if (list.includes(digest)) return true;
  if (list.length >= MAX_INVITE_RECORDS) return false;
  return writeRaw(SETTLED_KEY, JSON.stringify([...list, digest]));
}

// 토큰을 저장하지 못하는 이유. null이면 저장할 수 있다.
// settled: 이미 종결된 토큰, unavailable: 기록 상한·저장소 실패·이 실행 중 차단됨.
export type InviteStoreBlock = 'settled' | 'unavailable' | null;

export function inviteStoreBlock(token: string): InviteStoreBlock {
  const digest = sha256Hex(token);
  if (blockedDigests.has(digest)) return 'unavailable';
  const list = readList(SETTLED_KEY);
  if (list === undefined) return 'unavailable';
  if (list.includes(digest)) return 'settled';
  if (list.length >= MAX_INVITE_RECORDS) return 'unavailable';
  return null;
}

export function canStoreInviteToken(token: string): boolean {
  return inviteStoreBlock(token) === null;
}

export function storeInviteToken(token: string): boolean {
  if (!canStoreInviteToken(token)) return false;
  return writeRaw(STORAGE_KEY, token);
}

export function readInviteToken(): string | null {
  const raw = readRaw(STORAGE_KEY);
  return raw === undefined ? null : raw;
}

export function clearInviteToken(): boolean {
  return writeRaw(STORAGE_KEY, null);
}

// 보낼 수 있는 조건: 저장된 토큰이 있고, 종결되지 않았고, 차단되지 않았고, 저장소를 읽을 수 있다.
export function canSendInviteToken(): boolean {
  const token = readInviteToken();
  if (token === null) return false;
  const digest = sha256Hex(token);
  if (blockedDigests.has(digest)) return false;
  return isSettledDigest(digest) === false;
}

// 요청 횟수 기록. 토큰 해시와 작업(확인/수락)별로 센다. 새로고침·재저장으로 초기화되지 않는다.
// 기록 상한에 도달했는데 새 토큰이면 거부한다(오래된 기록을 지우지 않는다). 기록을 쓸 수 없어도 false다.
export function consumeInviteRequestBudget(token: string, op: InviteOp): boolean {
  const raw = readRaw(BUDGET_KEY);
  if (raw === undefined) return false;
  let records: Record<string, Partial<Record<InviteOp, number>> & { acceptRetryable?: boolean }> =
    {};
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
  const known = Object.prototype.hasOwnProperty.call(records, digest);
  if (!known && Object.keys(records).length >= MAX_INVITE_RECORDS) return false;
  const entry = known ? records[digest] : {};
  const used = entry[op] ?? 0;
  if (used >= MAX_REQUESTS_PER_OP) return false;
  // 수락의 두 번째 요청은 첫 요청이 재시도 가능한 실패로 기록된 경우에만 만든다.
  if (op === 'accept' && used >= 1 && entry.acceptRetryable !== true) return false;
  const next = {
    ...records,
    [digest]: {
      ...entry,
      [op]: used + 1,
      acceptRetryable: op === 'accept' ? false : entry.acceptRetryable,
    },
  };
  return writeRaw(BUDGET_KEY, JSON.stringify(next));
}

// 요청 결과를 횟수 기록에 남긴다. 수락 결과가 재시도 가능한 실패일 때만 두 번째 수락을 허용한다.
// 실제 전송 루프는 아직 없다. 응답을 처리하는 Slice가 이 함수를 호출한다.
export function recordInviteOutcome(
  token: string,
  op: InviteOp,
  response: InviteResponse,
): boolean {
  if (op !== 'accept') return true;
  const raw = readRaw(BUDGET_KEY);
  if (raw === undefined || raw === null) return false;
  let records: Record<string, Partial<Record<InviteOp, number>> & { acceptRetryable?: boolean }>;
  try {
    records = JSON.parse(raw) as typeof records;
  } catch {
    return false;
  }
  const digest = sha256Hex(token);
  const entry = records[digest];
  if (!entry) return false;
  const next = {
    ...records,
    [digest]: { ...entry, acceptRetryable: response.kind === 'retryable' },
  };
  return writeRaw(BUDGET_KEY, JSON.stringify(next));
}
