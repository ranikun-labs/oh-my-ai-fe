// 연결 해제 흐름(Identity 확정값, Foundation §10.2.b). 세 단계다.
//  ① POST {OAUTH_HOST}/disconnect/start  → interactionUid·bindingHash (호스트·경로 미정 → null)
//  ② POST /api/v1/auth/dev-ai/disconnect/handoff (Bearer, JSON) → nonce·expiresAt (호스트 미정 → null)
//  ③ POST {OAUTH_HOST}/disconnect/consume → status==='completed'일 때만 완료 (경로 미정 → null)
// 완료는 ③의 status==='completed'로만 판정한다. ② 200이나 HTTP 200만으로는 완료가 아니다.
// 실행 경계(runDisconnect)는 기능 플래그와 네 개 설정값이 모두 확정되지 않으면 어떤 단계도 호출하지 않고 미완료로 끝낸다.
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

// 기능 플래그. 켜기 전까지 false다.
export const DISCONNECT_FLOW_ENABLED = false;

// ①③ 미정 값. 확정 전까지 null을 유지한다.
export const OAUTH_HOST: string | null = null;
export const DISCONNECT_START_PATH: string | null = null;
export const DISCONNECT_CONSUME_PATH: string | null = null;

// ② 경로는 확정이다. 호스트는 확정되지 않았다. Beta API 승인 Origin과 같다는 근거가 없으므로 별도 값으로 두고 null을 유지한다.
export const DISCONNECT_HANDOFF_PATH = '/api/v1/auth/dev-ai/disconnect/handoff';
export const DISCONNECT_HANDOFF_ORIGIN: string | null = null;

export interface DisconnectConfig {
  enabled: boolean;
  oauthHost: string | null;
  startPath: string | null;
  consumePath: string | null;
  handoffOrigin: string | null;
}

export const DISCONNECT_CONFIG: DisconnectConfig = {
  enabled: DISCONNECT_FLOW_ENABLED,
  oauthHost: OAUTH_HOST,
  startPath: DISCONNECT_START_PATH,
  consumePath: DISCONNECT_CONSUME_PATH,
  handoffOrigin: DISCONNECT_HANDOFF_ORIGIN,
};

// 플래그가 켜지고 네 값이 모두 확정된 경우에만 true다. 하나라도 빠지면 ①②③ 어느 것도 호출하지 않는다.
const isSet = (value: string | null): value is string =>
  typeof value === 'string' && value.length > 0;

// 플래그가 켜지고, 네 값이 모두 비어 있지 않으며, ② 승인 Origin이 정규형일 때만 true다. 하나라도 빠지면 ①②③ 어느 것도 호출하지 않는다.
export function isDisconnectReady(config: DisconnectConfig): boolean {
  return (
    config.enabled === true &&
    isSet(config.oauthHost) &&
    isSet(config.startPath) &&
    isSet(config.consumePath) &&
    parseHandoffOrigin(config.handoffOrigin) !== null
  );
}

// 인쇄 가능 ASCII, 공백 없음, 1~128자. disconnectKey·interactionUid·clientId·nonce에 쓴다.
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

// ② 전용 승인 Origin 검사. URL 파싱 결과의 origin 문자열이 입력과 정확히 같을 때만 통과한다.
// 그래서 경로·쿼리·fragment·userinfo·기본 포트 명시(:443)·대문자 호스트·끝 슬래시는 모두 거부된다.
// Beta API 승인 Origin과 같은 값도 거부한다(같은 Origin으로 Bearer를 보내지 않는다).
export function parseHandoffOrigin(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.origin !== value) return null;
  if (url.origin === APPROVED_BETA_API_ORIGIN) return null;
  return url.origin;
}

// approvedHandoffOrigin은 ② 전용 승인 Origin이다. 기본값은 확정 전까지 null이므로 요청을 만들지 않는다.
export function buildHandoffRequest(
  input: HandoffInput,
  approvedHandoffOrigin: string | null = DISCONNECT_HANDOFF_ORIGIN,
): BuiltRequest | null {
  const origin = parseHandoffOrigin(approvedHandoffOrigin);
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

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

// ② 전송 경계. 빌더 → fetch → 응답 분류를 한 곳에서 잇는다. 빌더가 null이면 fetch를 호출하지 않는다.
// origin은 이 전송기가 쓰는 승인 Origin이다. runDisconnect가 실행 설정의 handoffOrigin과 같은지 확인한다.
export type HandoffFn = (input: Omit<HandoffInput, 'accessToken'>) => Promise<HandoffResult>;
export type HandoffTransport = HandoffFn & { readonly origin: string | null };

export function createHandoffTransport(opts: {
  fetch: FetchLike;
  accessToken: string;
  approvedHandoffOrigin: string | null;
  nowSeconds?: () => number;
}): HandoffTransport {
  const send: HandoffFn = async (input) => {
    const built = buildHandoffRequest(
      { ...input, accessToken: opts.accessToken },
      opts.approvedHandoffOrigin,
    );
    if (built === null) return { kind: 'failed' };
    // 동기 throw와 네트워크 예외는 모두 응답 없음(null)으로 바꿔 실패로 분류한다.
    const res = await Promise.resolve()
      .then(() => opts.fetch(built.url, built.init))
      .catch(() => null);
    return classifyHandoffResponse(res, opts.nowSeconds?.() ?? Math.floor(Date.now() / 1000));
  };
  return Object.assign(send, { origin: opts.approvedHandoffOrigin });
}

// ---- 흐름 실행기 ----

export interface DisconnectDeps {
  start: (input: {
    disconnectKey: string;
    clientId: string;
  }) => Promise<{ interactionUid: string; bindingHash: string } | null>;
  handoff: HandoffTransport;
  consume: (nonce: string, interactionUid: string) => Promise<{ status: string } | null>;
}

export interface DisconnectRun {
  state: DisconnectState;
}

export interface RunOptions {
  clientId: string;
  timeoutMs?: number;
  config?: DisconnectConfig;
  nowSeconds?: () => number;
  // 같은 해제 세션 안에서 이미 쓴 interactionUid 집합. 재사용을 막는다.
  seenUids?: Set<string>;
}

// 단계 하나를 시간 제한과 함께 실행한다. 동기 예외·비동기 거절·타임아웃은 모두 null(실패)이다.
async function withTimeout<T>(task: () => Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  const guarded = (async () => task())().catch(() => null);
  try {
    return await Promise.race([guarded, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// 한 번의 시도를 ①부터 실행한다. nonce·interactionUid·bindingHash는 시도마다 새로 받고 재사용하지 않는다.
export async function runDisconnect(
  disconnectKey: string,
  deps: DisconnectDeps,
  options: RunOptions,
): Promise<DisconnectRun> {
  const timeoutMs = options.timeoutMs ?? DISCONNECT_TIMEOUT_MS;
  const config = options.config ?? DISCONNECT_CONFIG;
  const now = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
  const seenUids = options.seenUids ?? new Set<string>();
  let state: DisconnectState = INITIAL_DISCONNECT_STATE;
  const apply = (event: DisconnectEvent) => {
    state = nextDisconnectState(state, event);
  };
  const fail = (reason: string): DisconnectRun => {
    apply({ type: 'FAILED', reason });
    return { state };
  };

  // 기능 플래그나 설정값이 미확정이면 어떤 단계도 호출하지 않는다.
  if (!isDisconnectReady(config)) {
    apply({ type: 'START' });
    return fail('unavailable');
  }
  // 전송기의 승인 Origin과 실행 설정의 handoffOrigin은 같은 승인 설정에서 와야 한다. 다르면 차단한다.
  if (deps.handoff.origin !== config.handoffOrigin) {
    apply({ type: 'START' });
    return fail('config_mismatch');
  }
  if (!isValidDisconnectValue(disconnectKey)) {
    apply({ type: 'START' });
    return fail('invalid_key');
  }

  apply({ type: 'START' });
  const started = await withTimeout(
    () => deps.start({ disconnectKey, clientId: options.clientId }),
    timeoutMs,
  );
  if (
    started === null ||
    !isValidDisconnectValue(started.interactionUid) ||
    !isValidBindingHash(started.bindingHash) ||
    seenUids.has(started.interactionUid)
  ) {
    return fail('start_failed');
  }
  seenUids.add(started.interactionUid);
  apply({ type: 'START_OK' });

  // ②는 이번 시도의 bindingHash·interactionUid만 쓴다. 이전 시도 값은 재사용하지 않는다.
  const handoff = await withTimeout(
    () =>
      deps.handoff({
        clientId: options.clientId,
        disconnectKey,
        bindingHash: started.bindingHash,
        interactionUid: started.interactionUid,
      }),
    timeoutMs,
  );
  if (handoff === null || handoff.kind !== 'ok') return fail('handoff_failed');
  apply({ type: 'HANDOFF_OK' });

  // ③ 전달 직전에 nonce 만료와 형식을 다시 확인한다. nonce는 지역 변수로만 쓰고 저장하지 않는다.
  if (handoff.expiresAt - now() <= 0) return fail('nonce_expired');
  if (!isValidDisconnectValue(handoff.nonce)) return fail('nonce_invalid');

  const consumed = await withTimeout(
    () => deps.consume(handoff.nonce, started.interactionUid),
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

// 해제 한 건의 수명. disconnectKey는 여기서 한 번 만들고, 재시도 동안 같은 값을 쓴다.
export interface DisconnectSession {
  readonly key: string;
  run(): Promise<DisconnectRun>;
}

export function createDisconnectSession(
  deps: DisconnectDeps,
  options: RunOptions & { disconnectKey?: string },
): DisconnectSession {
  let key = options.disconnectKey ?? '';
  if (options.disconnectKey === undefined) {
    try {
      key = newDisconnectKey();
    } catch {
      key = ''; // 난수 생성 실패는 invalid_key 미완료로 처리된다.
    }
  }
  const seenUids = new Set<string>();
  return {
    key,
    run: () => runDisconnect(key, deps, { ...options, seenUids }),
  };
}
