// 연결 해제 흐름(Identity 확정값, Foundation §10.2.b). 세 단계다.
//  ① POST {OAUTH_HOST}/disconnect/start  → interactionUid·bindingHash (전송 방식·경로·호스트 미정 → null)
//  ② POST /api/v1/auth/dev-ai/disconnect/handoff (Bearer, JSON) → nonce·expiresAt
//  ③ POST {OAUTH_HOST}/disconnect/consume → status==='completed'일 때만 완료 (미정 → null)
// 완료는 ③의 status==='completed'로만 판정한다. ② 200이나 HTTP 200만으로는 완료가 아니다.
// 호출 함수가 주입되지 않으면(null) 그 단계는 호출하지 않는다. 기능 플래그 OFF면 ②도 호출하지 않는다.
import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';

// ①③ 미정 값. 확정 전까지 null을 유지하고, 호출 코드는 활성화하지 않는다.
export const OAUTH_HOST: string | null = null;
export const DISCONNECT_START_PATH: string | null = null;
export const DISCONNECT_CONSUME_PATH: string | null = null;

// ② 경로는 확정이다. 호스트는 확정되지 않았다. api.devai와 같다는 근거가 없고 CORS(devai → api.devai의 /api/v1/auth/**)도 UNKNOWN이다.
// 그래서 null로 둔다. 값을 넣어도 기능 플래그 OFF면 요청이 나가지 않는다.
export const DISCONNECT_HANDOFF_PATH = '/api/v1/auth/dev-ai/disconnect/handoff';
export const DISCONNECT_HANDOFF_ORIGIN: string | null = null;

// 인쇄 가능 ASCII, 공백 없음, 1~128자. disconnectKey·interactionUid·clientId에 쓴다.
const TOKEN_FORMAT = /^[\x21-\x7e]{1,128}$/;
const BINDING_HASH_FORMAT = /^[0-9a-f]{64}$/;
// nonce 수명 상한(초). 서버 응답의 expiresAt이 이 범위를 넘으면 실패로 본다.
const NONCE_MAX_LIFETIME_S = 60;
export const DISCONNECT_TIMEOUT_MS = 15_000;

export function isValidDisconnectValue(value: unknown): value is string {
  return typeof value === 'string' && TOKEN_FORMAT.test(value);
}

export function isValidBindingHash(value: unknown): value is string {
  return typeof value === 'string' && BINDING_HASH_FORMAT.test(value);
}

// disconnectKey는 해제 세션마다 한 번만 만든다. 같은 해제의 재시도 동안 유지한다.
// 32바이트 난수를 16진수 64자로 바꾼다(인쇄 가능 ASCII, 공백 없음).
export function newDisconnectKey(
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (bytes) =>
    globalThis.crypto.getRandomValues(bytes),
): string {
  const bytes = random(new Uint8Array(new ArrayBuffer(32)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---- 상태 기계 (순수 함수, nonce는 상태에 넣지 않는다) ----

export type DisconnectPhase =
  'idle' | 'starting' | 'handing_off' | 'consuming' | 'completed' | 'incomplete';

export type DisconnectEvent =
  | { type: 'START' }
  | { type: 'START_OK' }
  | { type: 'HANDOFF_OK' }
  | { type: 'CONSUME_COMPLETED' }
  | { type: 'CONSUME_OTHER' }
  | { type: 'FAILED'; reason: string }
  | { type: 'TIMEOUT' };

export interface DisconnectState {
  phase: DisconnectPhase;
  // 미완료 사유(화면에 쓰지 않는 내부 기록). 종료 단계에서만 채운다.
  reason: string | null;
}

export const INITIAL_DISCONNECT_STATE: DisconnectState = { phase: 'idle', reason: null };

// 완료는 consuming 상태에서 CONSUME_COMPLETED일 때만 생긴다. 그 밖의 이벤트는 모두 미완료나 무시다.
export function nextDisconnectState(
  state: DisconnectState,
  event: DisconnectEvent,
): DisconnectState {
  if (state.phase === 'completed' || state.phase === 'incomplete') return state;
  switch (event.type) {
    case 'START':
      return state.phase === 'idle' ? { phase: 'starting', reason: null } : state;
    case 'START_OK':
      return state.phase === 'starting' ? { phase: 'handing_off', reason: null } : state;
    case 'HANDOFF_OK':
      return state.phase === 'handing_off' ? { phase: 'consuming', reason: null } : state;
    case 'CONSUME_COMPLETED':
      return state.phase === 'consuming' ? { phase: 'completed', reason: null } : state;
    case 'CONSUME_OTHER':
      return state.phase === 'consuming' ? { phase: 'incomplete', reason: 'not_completed' } : state;
    case 'TIMEOUT':
      return state.phase === 'idle' ? state : { phase: 'incomplete', reason: 'timeout' };
    case 'FAILED':
      return state.phase === 'idle' ? state : { phase: 'incomplete', reason: event.reason };
  }
}

// 화면은 3상태만 쓴다. 시작 전(idle)은 화면에 올리지 않는다.
export type DisconnectScreen = 'in_progress' | 'completed' | 'incomplete';

export function disconnectScreenOf(state: DisconnectState): DisconnectScreen | null {
  switch (state.phase) {
    case 'idle':
      return null;
    case 'starting':
    case 'handing_off':
    case 'consuming':
      return 'in_progress';
    case 'completed':
      return 'completed';
    case 'incomplete':
      return 'incomplete';
  }
}

export const DISCONNECT_SCREEN_COPY: Record<DisconnectScreen, string> = {
  in_progress: '연결 해제를 진행하고 있어요. 잠시만 기다려 주세요.',
  completed: '연결 해제가 완료됐어요.',
  incomplete: '지금은 연결 해제를 확인할 수 없어요. 잠시 후 처음부터 다시 시도해 주세요.',
};

// ---- ② handoff 요청 빌더와 응답 분류 ----

export interface HandoffInput {
  // 승인 Origin 정책 검사를 통과한 값만 쓴다. 호스트 미확정이면 null이라 요청을 만들지 않는다.
  origin: string | null;
  accessToken: string;
  clientId: string;
  disconnectKey: string;
  bindingHash: string;
  interactionUid: string;
}

export interface BuiltRequest {
  url: string;
  init: RequestInit;
}

export function buildHandoffRequest(input: HandoffInput): BuiltRequest | null {
  const origin = parseApprovedApiOrigin(input.origin);
  if (origin === null) return null;
  if (typeof input.accessToken !== 'string' || input.accessToken.length === 0) return null;
  if (!isValidDisconnectValue(input.clientId)) return null;
  if (!isValidDisconnectValue(input.disconnectKey)) return null;
  if (!isValidDisconnectValue(input.interactionUid)) return null;
  if (!isValidBindingHash(input.bindingHash)) return null;
  return {
    url: origin + DISCONNECT_HANDOFF_PATH,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // 인증은 Bearer 헤더만 쓴다. 쿠키는 보내지 않는다(credentials omit).
        // 근거: 쿠키 __Host-devai_bind는 OAuth 호스트 전용이고, ②는 CSRF 토큰도 필요 없다.
        Authorization: `Bearer ${input.accessToken}`,
      },
      body: JSON.stringify({
        clientId: input.clientId,
        disconnectKey: input.disconnectKey,
        bindingHash: input.bindingHash,
        interactionUid: input.interactionUid,
      }),
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    },
  };
}

export type HandoffResult =
  | { kind: 'ok'; nonce: string; expiresAt: number }
  | {
      kind: 'error';
      code:
        'unauthorized' | 'forbidden' | 'invalid_request' | 'not_found' | 'unavailable' | 'unknown';
    }
  | { kind: 'failed' };

const ERROR_CODE_BY_STATUS: Record<number, Extract<HandoffResult, { kind: 'error' }>['code']> = {
  401: 'unauthorized',
  403: 'forbidden',
  400: 'invalid_request',
  404: 'not_found',
  503: 'unavailable',
};

// 응답 본문의 error 문구는 읽지 않는다(상태 코드로만 분류한다). 본문 내용은 결과에 담지 않는다.
export async function classifyHandoffResponse(
  res: Response | null,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<HandoffResult> {
  if (res === null) return { kind: 'failed' };
  if (res.status !== 200) {
    return { kind: 'error', code: ERROR_CODE_BY_STATUS[res.status] ?? 'unknown' };
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { kind: 'failed' };
  }
  const record = body as { nonce?: unknown; expiresAt?: unknown } | null;
  if (!record || !isValidDisconnectValue(record.nonce)) return { kind: 'failed' };
  if (typeof record.expiresAt !== 'number' || !Number.isFinite(record.expiresAt)) {
    return { kind: 'failed' };
  }
  const remaining = record.expiresAt - nowSeconds;
  if (remaining <= 0 || remaining > NONCE_MAX_LIFETIME_S) return { kind: 'failed' };
  return { kind: 'ok', nonce: record.nonce, expiresAt: record.expiresAt };
}

// ---- 흐름 실행기 ----

export interface DisconnectDeps {
  // 주입되지 않은(undefined) 단계는 호출하지 않는다. 미정 값이 null인 동안 이 단계들이 없다.
  start?: (
    disconnectKey: string,
  ) => Promise<{ interactionUid: string; bindingHash: string } | null>;
  handoff?: (input: Omit<HandoffInput, 'origin' | 'accessToken'>) => Promise<HandoffResult>;
  consume?: (nonce: string, interactionUid: string) => Promise<{ status: string } | null>;
}

export interface DisconnectRun {
  state: DisconnectState;
}

// 한 단계를 시간 제한과 함께 실행한다. 타임아웃이나 예외는 null(실패)이다.
async function withTimeout<T>(task: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  try {
    return await Promise.race([task.catch(() => null), timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// 해제를 처음부터 한다. 재시도는 항상 ①부터이며, 이전 nonce·interactionUid·bindingHash는 재사용하지 않는다.
// disconnectKey는 호출자가 같은 해제 동안 유지한다.
export async function runDisconnect(
  disconnectKey: string,
  deps: DisconnectDeps,
  options: { timeoutMs?: number; clientId: string; accessToken: string },
): Promise<DisconnectRun> {
  const timeoutMs = options.timeoutMs ?? DISCONNECT_TIMEOUT_MS;
  let state: DisconnectState = INITIAL_DISCONNECT_STATE;
  const apply = (event: DisconnectEvent) => {
    state = nextDisconnectState(state, event);
  };

  if (!isValidDisconnectValue(disconnectKey)) {
    apply({ type: 'FAILED', reason: 'invalid_key' });
    return { state };
  }
  if (!deps.start || !deps.handoff || !deps.consume) {
    // 미정 단계가 있으면 아무 것도 호출하지 않고 미완료로 끝낸다.
    apply({ type: 'START' });
    apply({ type: 'FAILED', reason: 'unavailable' });
    return { state };
  }

  apply({ type: 'START' });
  const started = await withTimeout(deps.start(disconnectKey), timeoutMs);
  if (started === null) {
    apply({ type: 'FAILED', reason: 'start_failed' });
    return { state };
  }
  apply({ type: 'START_OK' });

  const handoff = await withTimeout(
    deps.handoff({
      clientId: options.clientId,
      disconnectKey,
      bindingHash: started.bindingHash,
      interactionUid: started.interactionUid,
    }),
    timeoutMs,
  );
  if (handoff === null || handoff.kind !== 'ok') {
    apply({ type: 'FAILED', reason: 'handoff_failed' });
    return { state };
  }
  apply({ type: 'HANDOFF_OK' });

  // nonce는 이 함수의 지역 변수로만 쓴다. 저장하지 않고, 상태에도 넣지 않는다.
  const consumed = await withTimeout(
    deps.consume(handoff.nonce, started.interactionUid),
    timeoutMs,
  );
  if (consumed === null) {
    apply({ type: 'TIMEOUT' });
    return { state };
  }
  apply(
    consumed.status === 'completed' ? { type: 'CONSUME_COMPLETED' } : { type: 'CONSUME_OTHER' },
  );
  return { state };
}
