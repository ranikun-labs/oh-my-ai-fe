// 초대 토큰과 상태. 화면은 유효·무효 두 가지만 다룬다(만료·사용됨·재발급을 구분하지 않는다).
// 만료 시간은 FE에서 계산하지 않는다. 판정은 서버 응답만 따른다.
//
// 보관 규칙(FE 계약 v1)
// - 저장소는 sessionStorage 하나만 쓴다. localStorage, 쿠키, IndexedDB는 쓰지 않는다.
// - 링크 형식은 `/invite#t=<token>`이다. 토큰이 해시에 있으면 서버로 전송되지 않는다.
// - 화면에 들어오면 즉시 주소창에서 토큰을 지우고 sessionStorage에 옮긴다. 새로고침해도 여기서 다시 읽는다.
// - 탭끼리 동기화하지 않는다(BroadcastChannel, storage 이벤트를 쓰지 않는다). 탭마다 독립이다.
// - 토큰 원문은 활성 중에만 sessionStorage에 둔다. 종결 기록과 요청 상태 기록에는 SHA-256 식별값만 남긴다.
//
// 종결 규칙
// - 확인 무효, 수락 성공, 수락 4xx(403 포함)는 즉시 토큰을 지우고 종결 기록(해시)을 남긴다.
// - 네트워크 오류·5xx·응답 없음은 토큰을 유지하고 재시도를 1회 허용한다.
// - 재시도 뒤 무효 또는 4xx는 "이미 수락됐을 수 있습니다" 복구 안내로 보낸다.
// - 종결된 토큰은 같은 토큰을 다시 저장해도 되살아나지 않는다.
// - 종결 기록을 남기지 못했거나 원문을 지우지 못하면 정상 종결로 보지 않는다. 이 페이지 실행 동안 요청을 막는다(blocked).
//
// 요청 상태 전이(작업별: 확인 confirm, 수락 accept. 토큰 해시마다 따로 둔다)
//   idle --begin--> inflight --settle(retryable)--> retryable --begin--> retry_inflight --settle(retryable)--> exhausted
//                      |                                  |                    |
//                      +--settle(그 밖의 응답)--> done      +                    +--settle(그 밖의 응답)--> done
// - idle은 기록이 없는 상태다. done과 exhausted는 끝 상태라 더 요청을 만들지 않는다.
// - begin은 요청을 만들기 전에 상태를 먼저 쓴다. 쓰기에 실패하면 요청을 만들지 않는다.
// - 토큰 하나에 inflight나 retry_inflight인 작업이 있으면 다른 작업도 시작하지 않는다(중복·동시 요청 차단).
// - 새로고침 뒤 inflight가 남아 있으면 자동 재시도도 자동 성공도 하지 않는다. 처리 상태를 확인할 수 없다고 보고 차단한다.
// - 확인이 성공(done)해도 수락이 끝난 것으로 보지 않는다. 수락은 자기 상태로만 판단한다.
// - 상태 기록이 깨졌으면(JSON 파싱 실패, 스키마 불일치) 초기화하지 않고 모든 요청을 막는다(fail closed).
//
// 상한 정책
// - 종결 기록과 상태 기록은 최대 MAX_INVITE_RECORDS개다. 상한에 도달하면 오래된 기록을 지우지 않는다.
// - 상한에 도달하면 새 토큰은 저장하지 않는다(fail closed). 사용자에게는 "새 탭에서 다시 열어 주세요"를 보여준다.
// - 이 횟수 제한은 FE 재시도 제한일 뿐이다. 서버의 일회용 소비(수락 1회)와 다른 장치다.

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

// 작업 하나의 요청 상태. idle(기록 없음)은 타입에 넣지 않는다.
export type OpPhase = 'inflight' | 'done' | 'retryable' | 'retry_inflight' | 'exhausted';

export interface OpRecord {
  phase: OpPhase;
  id: string;
  // 확인이 유효 판정(confirm_valid)으로 끝났을 때만 'valid'. 수락 시작의 전제 조건이다(R-04).
  outcome?: 'valid';
}

// 작업별로 서버 응답 종류를 제한한다(R-05). 다른 작업의 응답으로 상태를 바꾸지 못하게 한다.
function allowedKindForOp(op: InviteOp, response: InviteResponse): boolean {
  if (op === 'confirm') {
    return (
      response.kind === 'confirm_valid' ||
      response.kind === 'confirm_invalid' ||
      response.kind === 'client_error' ||
      response.kind === 'retryable'
    );
  }
  return (
    response.kind === 'accepted' ||
    response.kind === 'client_error' ||
    response.kind === 'retryable'
  );
}

export type RequestRecords = Record<string, Partial<Record<InviteOp, OpRecord>>>;

export type InviteView =
  | 'valid'
  | 'invalid'
  | 'accepted'
  | 'retry'
  | 'retry_exhausted'
  | 'already_accepted'
  | 'blocked'
  // 404: 기능이 열려 있지 않다. 초대가 무효라는 뜻이 아니다(토큰 유지, 재시도 버튼 없음).
  | 'unavailable'
  // 403·405·413·415 등 그 밖의 4xx: 일반 실패. 초대 무효로 표시하지 않는다(토큰 유지).
  | 'general_error';

export interface InviteSettlement {
  // delete: 토큰을 지우고 종결 기록을 남긴다. keep: 토큰을 유지한다.
  action: 'delete' | 'keep';
  view: InviteView;
  // 재시도 버튼을 보여줄 수 있는지(1회 허용)
  canRetry: boolean;
}

export const MAX_INVITE_RECORDS = 20;

const STORAGE_KEY = 'omai.beta.inviteToken';
const SETTLED_KEY = 'omai.beta.inviteSettled';
const REQUESTS_KEY = 'omai.beta.inviteRequests';

const OPS: readonly string[] = ['confirm', 'accept'];
const PHASES: readonly string[] = ['inflight', 'done', 'retryable', 'retry_inflight', 'exhausted'];
const DIGEST_PATTERN = /^[0-9a-f]{64}$/;
// newRequestId()가 만드는 형식과 같다.
const ID_PATTERN = /^[0-9a-z]+-[0-9a-z]+-[0-9a-z]+$/;

// 저장 기록을 남길 수 없는 경우 이 페이지 실행 동안 차단할 토큰 해시 목록.
const blockedDigests = new Set<string>();
// 저장된 토큰을 읽지 못한 경우 어떤 토큰인지 알 수 없다. 그래서 이 페이지 실행 전체를 차단한다(fail closed).
let pageBlocked = false;

const BLOCKED_SETTLEMENT: InviteSettlement = { action: 'keep', view: 'blocked', canRetry: false };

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
      // 400: 초대가 유효하지 않다(종결). 404: 기능이 열려 있지 않다. 그 밖의 4xx: 일반 실패. 404·일반 실패는 무효로 보지 않는다.
      if (response.status === 400) return { action: 'delete', view: 'invalid', canRetry: false };
      if (response.status === 404) return { action: 'keep', view: 'unavailable', canRetry: false };
      return { action: 'keep', view: 'general_error', canRetry: false };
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
    attempt === 2 &&
    (response.kind === 'confirm_invalid' ||
      (response.kind === 'client_error' && response.status === 400));
  const decided: InviteSettlement = retryAfterInvalid
    ? { action: 'delete', view: 'already_accepted', canRetry: false }
    : decideInviteSettlement(response, attempt);
  if (decided.action !== 'delete') return decided;

  // 읽기 실패와 "토큰 없음"을 구분한다. 읽기가 실패했는데 정상 종결을 돌려주지 않는다.
  const stored = readStoredToken();
  if (!stored.ok) {
    pageBlocked = true;
    return BLOCKED_SETTLEMENT;
  }
  if (stored.value === null) return decided;
  const token = stored.value;
  const digest = sha256Hex(token);
  const recorded = markInviteSettled(token);
  const cleared = clearInviteToken();
  if (!recorded || !cleared) {
    blockedDigests.add(digest);
    return BLOCKED_SETTLEMENT;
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
  if (pageBlocked) return 'unavailable';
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

// 토큰이 없는 것(ok, null)과 읽기에 실패한 것(not ok)을 구분한다.
function readStoredToken(): { ok: true; value: string | null } | { ok: false } {
  const raw = readRaw(STORAGE_KEY);
  if (raw === undefined) return { ok: false };
  return { ok: true, value: raw };
}

export function clearInviteToken(): boolean {
  return writeRaw(STORAGE_KEY, null);
}

// 보낼 수 있는 조건: 저장된 토큰이 있고, 종결되지 않았고, 차단되지 않았고, 저장소를 읽을 수 있다.
export function canSendInviteToken(): boolean {
  if (pageBlocked) return false;
  const token = readInviteToken();
  if (token === null) return false;
  const digest = sha256Hex(token);
  if (blockedDigests.has(digest)) return false;
  return isSettledDigest(digest) === false;
}

// ---- 요청 상태 기록 ----

type LoadedRecords = { ok: true; records: RequestRecords } | { ok: false };

// 이 코드가 만들 수 있는 레코드 형태만 허용한다(R-06). 그 밖의 조합은 깨진 기록으로 본다.
function isOpRecord(value: unknown, op: string): value is OpRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (!keys.every((key) => key === 'id' || key === 'phase' || key === 'outcome')) return false;
  if (typeof record.id !== 'string' || !ID_PATTERN.test(record.id)) return false;
  if (typeof record.phase !== 'string' || !PHASES.includes(record.phase)) return false;
  if (!('outcome' in record)) return true;
  // outcome은 확인(confirm)이 done이면서 유효 판정일 때만 있을 수 있다.
  return op === 'confirm' && record.phase === 'done' && record.outcome === 'valid';
}

// 상태 기록을 읽는다. 없으면 빈 기록, 읽을 수 없거나 깨졌으면 ok:false(요청 차단).
// 깨진 기록을 지우거나 고쳐 쓰지 않는다.
function loadRecords(): LoadedRecords {
  const raw = readRaw(REQUESTS_KEY);
  if (raw === undefined) return { ok: false };
  if (raw === null) return { ok: true, records: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false };
  for (const [digest, entry] of Object.entries(parsed as Record<string, unknown>)) {
    if (!DIGEST_PATTERN.test(digest)) return { ok: false };
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { ok: false };
    const ops = Object.entries(entry as Record<string, unknown>);
    // 작업 기록이 하나도 없는 항목은 이 코드가 만들지 않는다(R-06).
    if (ops.length === 0) return { ok: false };
    for (const [op, record] of ops) {
      if (!OPS.includes(op) || !isOpRecord(record, op)) return { ok: false };
    }
    // 수락 기록은 유효 확인이 끝난 뒤에만 생긴다. 그 밖의 조합은 깨진 기록이다(R-04, R-06).
    const confirm = (entry as Record<string, OpRecord | undefined>).confirm;
    const accept = (entry as Record<string, OpRecord | undefined>).accept;
    if (accept && confirm?.outcome !== 'valid') return { ok: false };
  }
  return { ok: true, records: parsed as RequestRecords };
}

function writeRecords(records: RequestRecords): boolean {
  return writeRaw(REQUESTS_KEY, JSON.stringify(records));
}

function isInFlight(phase: OpPhase): boolean {
  return phase === 'inflight' || phase === 'retry_inflight';
}

function hasOwn(records: RequestRecords, digest: string): boolean {
  return Object.prototype.hasOwnProperty.call(records, digest);
}

function newRequestId(): string {
  const random = new Uint32Array(2);
  globalThis.crypto.getRandomValues(random);
  return `${Date.now().toString(36)}-${random[0].toString(36)}-${random[1].toString(36)}`;
}

export interface BegunAttempt {
  id: string;
  tokenHash: string;
  attempt: InviteAttempt;
}

// 요청을 시작한다. 상태를 먼저 쓰고, 쓰기에 성공했을 때만 요청 ID를 돌려준다.
// 거부 조건: 기록을 읽을 수 없음, 같은 토큰에 진행 중인 작업이 있음, 이 작업이 done·exhausted임,
// 첫 요청 결과가 재시도 가능하지 않음(idle도 retryable도 아님), 기록 상한 초과, 쓰기 실패.
export function beginInviteAttempt(token: string, op: InviteOp): BegunAttempt | null {
  if (pageBlocked) return null;
  const loaded = loadRecords();
  if (!loaded.ok) return null;
  const digest = sha256Hex(token);
  const records = loaded.records;
  const known = hasOwn(records, digest);
  if (!known && Object.keys(records).length >= MAX_INVITE_RECORDS) return null;
  const entry = known ? records[digest] : {};
  const busy = Object.values(entry).some((record) => record && isInFlight(record.phase));
  if (busy) return null;
  // 수락은 같은 토큰의 유효 확인(confirm_valid)이 기록된 뒤에만 시작한다(R-04).
  if (op === 'accept' && entry.confirm?.outcome !== 'valid') return null;
  const current = entry[op];
  let phase: OpPhase;
  let attempt: InviteAttempt;
  if (current === undefined) {
    phase = 'inflight';
    attempt = 1;
  } else if (current.phase === 'retryable') {
    phase = 'retry_inflight';
    attempt = 2;
  } else {
    return null;
  }
  const id = newRequestId();
  const next: RequestRecords = { ...records, [digest]: { ...entry, [op]: { phase, id } } };
  if (!writeRecords(next)) return null;
  return { id, tokenHash: digest, attempt };
}

// 응답을 상태에 반영한다. 요청 ID와 phase가 맞을 때만 기록을 바꾼다.
export function settleInviteAttempt(
  token: string,
  op: InviteOp,
  requestId: string,
  response: InviteResponse,
): boolean {
  if (!allowedKindForOp(op, response)) return false;
  const loaded = loadRecords();
  if (!loaded.ok) return false;
  const digest = sha256Hex(token);
  const entry = loaded.records[digest];
  const current = entry?.[op];
  if (!entry || !current || current.id !== requestId || !isInFlight(current.phase)) return false;
  let phase: OpPhase = 'done';
  if (response.kind === 'retryable') {
    phase = current.phase === 'inflight' ? 'retryable' : 'exhausted';
  }
  const record: OpRecord =
    op === 'confirm' && response.kind === 'confirm_valid'
      ? { phase, id: requestId, outcome: 'valid' }
      : { phase, id: requestId };
  const next: RequestRecords = {
    ...loaded.records,
    [digest]: { ...entry, [op]: record },
  };
  return writeRecords(next);
}

// 이 토큰에 처리 상태를 확인할 수 없는 작업이 남아 있는지. 기록이 깨졌어도 확인할 수 없음이다.
// 새로고침으로 inflight가 남은 경우도 여기 걸린다. 자동으로 풀지 않는다.
// 확인이 유효로 끝난 기록이 있는지 읽는다(새로고침 뒤 확인 결과 복원용). 기록을 바꾸지 않는다.
export function inviteConfirmedValid(token: string): boolean {
  const loaded = loadRecords();
  if (!loaded.ok) return false;
  return loaded.records[sha256Hex(token)]?.confirm?.outcome === 'valid';
}

// 저장된 작업별 요청 단계를 읽는다(R-01: 새로고침 뒤 수락 가능 여부 판단용). 기록을 바꾸지 않는다.
export function inviteOpPhase(token: string, op: InviteOp): OpPhase | null {
  const loaded = loadRecords();
  if (!loaded.ok) return null;
  return loaded.records[sha256Hex(token)]?.[op]?.phase ?? null;
}

export function inviteRequestHold(token: string): 'unknown' | null {
  const loaded = loadRecords();
  if (!loaded.ok) return 'unknown';
  const entry = loaded.records[sha256Hex(token)] ?? {};
  return Object.values(entry).some((record) => record && isInFlight(record.phase))
    ? 'unknown'
    : null;
}

export type RequestSettlement =
  | { applied: true; settlement: InviteSettlement }
  | {
      applied: false;
      reason: 'kind_mismatch' | 'token_changed' | 'unknown_request' | 'record_failed';
    };

// 요청을 시작한 시점의 토큰 해시와 요청 ID가 지금 상태와 맞을 때만 응답을 반영한다.
// 저장된 토큰이 다르면 아무것도 지우거나 종결하지 않는다(다른 토큰 보존).
// 화면 연결은 API 연결 Slice에서 한다. 이 함수는 그때 쓸 계약이다.
export function applySettlementForRequest(
  requestHash: string,
  requestId: string,
  op: InviteOp,
  response: InviteResponse,
): RequestSettlement {
  // 작업과 응답 종류가 맞지 않으면 아무것도 읽거나 바꾸지 않고 거부한다(R-05).
  if (!allowedKindForOp(op, response)) return { applied: false, reason: 'kind_mismatch' };
  const token = readInviteToken();
  if (token === null || sha256Hex(token) !== requestHash) {
    return { applied: false, reason: 'token_changed' };
  }
  const loaded = loadRecords();
  if (!loaded.ok) return { applied: false, reason: 'unknown_request' };
  const current = loaded.records[requestHash]?.[op];
  if (!current || current.id !== requestId || !isInFlight(current.phase)) {
    return { applied: false, reason: 'unknown_request' };
  }
  const attempt: InviteAttempt = current.phase === 'retry_inflight' ? 2 : 1;
  if (!settleInviteAttempt(token, op, requestId, response)) {
    return { applied: false, reason: 'record_failed' };
  }
  return { applied: true, settlement: applyInviteSettlement(response, attempt) };
}
