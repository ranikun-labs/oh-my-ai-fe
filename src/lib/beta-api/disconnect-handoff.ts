// 연결 해제 흐름(Identity 정본, Foundation §10.2.b). FE는 두 번 최상위 이동하고, 그 사이에 ②만 fetch로 보낸다.
//  ① 최상위 이동: {OAUTH_HOST}/disconnect/start?clientId=..&disconnectKey=..  (GET, 응답은 OAuth 호스트 화면)
//     복귀: 서버가 303으로 FE 해제 화면에 돌려보내며 #interactionUid=..&bindingHash=.. 만 fragment로 준다.
//  ② fetch POST /api/v1/auth/dev-ai/disconnect/handoff (Bearer, credentials omit) → nonce
//  ④ 최상위 이동: {OAUTH_HOST}/disconnect/consume#nonce=..&interactionUid=..  (POST가 아님. 결과 화면은 OAuth 호스트가 맡는다)
// FE는 "완료"를 표시하지 않는다. 결과를 받지도 않는다. nonce는 ④ 이동 직전 fragment에만 들어가며 어디에도 저장하지 않는다.
// 운영 상수가 null이거나 기능 플래그가 꺼져 있으면 어떤 이동도 하지 않는다.
import { readRetryAfter } from '@/lib/beta-api/rate-limit';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { DEFAULT_CLIENT_ID, isAllowedClientId } from '@/lib/beta-api/client-apps';

// 기능 플래그. 서버의 해제 기능이 열린 빌드에서만 'true'를 넣는다. 정확히 'true'가 아니면 꺼짐이고 어떤 이동이나 요청도 하지 않는다.
export const DISCONNECT_FLOW_ENABLED: boolean =
  import.meta.env.VITE_DEVAI_DISCONNECT_ENABLED === 'true';

// 운영 상수(DEV). 근거는 각 줄 옆에 적는다.
// OAuth 호스트 origin. 서버 배포 기본값 OAUTH_ISSUER(server/deploy/oauth-lambda-deploy.sh:70)와 같다.
export const OAUTH_HOST: string | null = 'https://oauth.devai.ranikunlabs.com';
// server/oauth/lambda-entry.mjs:25 (DISCONNECT_START_PATH)
export const DISCONNECT_START_PATH: string | null = '/disconnect/start';
// server/oauth/lambda-entry.mjs:24 (DISCONNECT_CONSUME_PATH)
export const DISCONNECT_CONSUME_PATH: string | null = '/disconnect/consume';

// ② 경로: Identity DisconnectHandoffController.java:35.
export const DISCONNECT_HANDOFF_PATH = '/api/v1/auth/dev-ai/disconnect/handoff';
// ② 호스트는 Beta API 승인 Origin이다(Identity 호스트 = api.devai.ranikunlabs.com, 계약 f3e470c §10.2.b:1101).
export const DISCONNECT_HANDOFF_ORIGIN: string | null = APPROVED_BETA_API_ORIGIN;

// ② 요청 본문의 clientId. DEV 배포 env OAUTH_CLIENT_ID = devai-claude (Main이 DEV Lambda dev-platform-oauth에서 직접 확인, 2026-12-19).
// 서버는 /disconnect/start에서 이 값과 다른 clientId를 400으로 거부한다(disconnect-flow.mjs).
// 허용 목록은 client-apps.ts 한 곳에만 있다. 여기 값은 기본 앱일 뿐이다.
export const DISCONNECT_CLIENT_ID: string | null = DEFAULT_CLIENT_ID;

// ①에서 시작한 interaction의 수명(초). 서버 TTL과 같다.
export const DISCONNECT_INTERACTION_TTL_S = 600;
// disconnectKey와 ① 시작 시각만 저장하는 세션 키. nonce는 여기에 들어가지 않는다.
export const DISCONNECT_SESSION_STORAGE_KEY = 'omai.disconnect.session';

export interface DisconnectConfig {
  enabled: boolean;
  clientId: string | null;
  oauthHost: string | null;
  startPath: string | null;
  consumePath: string | null;
  handoffOrigin: string | null;
}

export const DISCONNECT_CONFIG: DisconnectConfig = {
  enabled: DISCONNECT_FLOW_ENABLED,
  clientId: DISCONNECT_CLIENT_ID,
  oauthHost: OAUTH_HOST,
  startPath: DISCONNECT_START_PATH,
  consumePath: DISCONNECT_CONSUME_PATH,
  handoffOrigin: DISCONNECT_HANDOFF_ORIGIN,
};

// 인쇄 가능 ASCII, 공백 없음, 1~128자. disconnectKey·interactionUid·clientId·nonce에 쓴다.
const TOKEN_FORMAT = /^[\x21-\x7e]{1,128}$/;
const BINDING_HASH_FORMAT = /^[0-9a-f]{64}$/;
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

// ② 전용 승인 Origin 검사. URL 파싱 결과의 origin 문자열이 입력과 정확히 같을 때만 통과한다.
// 그래서 경로·쿼리·fragment·userinfo·기본 포트 명시(:443)·대문자 호스트·끝 슬래시는 모두 거부된다.
// Beta API 승인 Origin과 같은 값도 거부한다(같은 Origin으로 Bearer를 보내지 않는다).
// ②·로그인 Origin은 Beta API Origin(APPROVED_BETA_API_ORIGIN)과 문자열이 정확히 같을 때만 허용한다.
// 계약 근거: Identity 계약 f3e470c §10.2.b:1101의 Core 호스트 = api.devai.ranikunlabs.com = APPROVED_BETA_API_ORIGIN.
// 다른 호스트·http·포트·경로·trailing slash 변형은 모두 거부한다. 새 호스트는 추가하지 않는다.
export function parseHandoffOrigin(value: unknown): string | null {
  return typeof value === 'string' && value === APPROVED_BETA_API_ORIGIN ? value : null;
}

// 운영 URL 조립에 쓰는 https 호스트다. 경로·쿼리·fragment가 있으면 거부한다.
function parseOauthHost(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.origin !== value.replace(/\/$/, '')) return null;
  return url;
}

const isSet = (value: string | null): value is string =>
  typeof value === 'string' && value.length > 0;

// 플래그가 켜지고, 네 값이 모두 비어 있지 않으며, 호스트와 ② Origin이 정규형일 때만 true다.
export function isDisconnectReady(config: DisconnectConfig): boolean {
  return (
    config.enabled === true &&
    isSet(config.clientId) &&
    isSet(config.oauthHost) &&
    isSet(config.startPath) &&
    isSet(config.consumePath) &&
    parseOauthHost(config.oauthHost) !== null &&
    parseHandoffOrigin(config.handoffOrigin) !== null
  );
}

// ①·④ URL은 운영 호스트와 같은 origin일 때만 만든다. 절대 URL이나 //host 경로처럼 다른 origin을 가리키면 거부한다.
function sameOriginUrl(host: URL, path: string): URL | null {
  let url: URL;
  try {
    url = new URL(path, host.origin);
  } catch {
    return null;
  }
  return url.origin === host.origin ? url : null;
}

// ① URL: 쿼리에 clientId·disconnectKey만 싣는다.
export function buildStartUrl(
  config: DisconnectConfig,
  clientId: string,
  disconnectKey: string,
): string | null {
  if (!isDisconnectReady(config)) return null;
  if (!isAllowedClientId(clientId) || !isValidDisconnectValue(disconnectKey)) return null;
  const host = parseOauthHost(config.oauthHost);
  if (host === null || config.startPath === null) return null;
  const url = sameOriginUrl(host, config.startPath);
  if (url === null) return null;
  url.search = new URLSearchParams({ clientId, disconnectKey }).toString();
  return url.toString();
}

// ④ URL: nonce와 interactionUid는 fragment에만 싣는다. 쿼리에는 아무것도 싣지 않는다(nonce를 query에 넣는 것은 금지).
export function buildConsumeUrl(
  config: DisconnectConfig,
  nonce: string,
  interactionUid: string,
): string | null {
  if (!isDisconnectReady(config)) return null;
  if (!isValidDisconnectValue(nonce) || !isValidDisconnectValue(interactionUid)) return null;
  const host = parseOauthHost(config.oauthHost);
  if (host === null || config.consumePath === null) return null;
  const url = sameOriginUrl(host, config.consumePath);
  if (url === null) return null;
  url.search = '';
  url.hash = new URLSearchParams({ nonce, interactionUid }).toString();
  return url.toString();
}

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

// approvedHandoffOrigin은 ② 전용 승인 Origin이다. 기본값은 확정 전까지 null이므로 요청을 만들지 않는다.
export function buildHandoffRequest(
  input: HandoffInput,
  approvedHandoffOrigin: string | null = DISCONNECT_HANDOFF_ORIGIN,
): BuiltRequest | null {
  const origin = parseHandoffOrigin(approvedHandoffOrigin);
  if (origin === null) return null;
  if (typeof input.accessToken !== 'string' || input.accessToken.length === 0) return null;
  if (!isAllowedClientId(input.clientId)) return null;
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
  | { kind: 'ok'; nonce: string; expiresAt: number | null }
  | {
      kind: 'error';
      code:
        | 'unauthorized'
        | 'forbidden'
        // Google 로그인이 600초를 넘었거나 확인할 수 없다(M.7.6). 토큰을 갱신하지 않고 다시 로그인하게 한다.
        | 'recent_login_required'
        | 'invalid_request'
        | 'not_found'
        | 'unavailable'
        | 'unknown';
    }
  | { kind: 'failed' };

const ERROR_CODE_BY_STATUS: Record<number, Extract<HandoffResult, { kind: 'error' }>['code']> = {
  401: 'unauthorized',
  403: 'forbidden',
  400: 'invalid_request',
  404: 'not_found',
  503: 'unavailable',
};

// 상태 코드로 분류한다. 오류 본문은 403의 고정 코드 하나를 비교할 때만 읽고, 내용은 결과에 담지 않는다.
export async function classifyHandoffResponse(res: Response | null): Promise<HandoffResult> {
  if (res === null) return { kind: 'failed' };
  if (res.status === 403) {
    const denied = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (denied?.error === 'RECENT_LOGIN_REQUIRED')
      return { kind: 'error', code: 'recent_login_required' };
  }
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
  // expiresAt은 선택 항목이다. 있으면 숫자 형식만 본다. 단위는 epoch 초다(Identity 확인). 시계 차이로는 실패시키지 않는다.
  if (record.expiresAt === undefined) return { kind: 'ok', nonce: record.nonce, expiresAt: null };
  if (typeof record.expiresAt !== 'number' || !Number.isFinite(record.expiresAt)) {
    return { kind: 'failed' };
  }
  return { kind: 'ok', nonce: record.nonce, expiresAt: record.expiresAt };
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

// ② 전송 경계. 승인 Origin·토큰·fetch는 생성할 때 고정한다. 응답이 timeoutMs 안에 없으면 요청을 중단하고 실패로 본다.
export type HandoffFn = (input: Omit<HandoffInput, 'accessToken'>) => Promise<HandoffResult>;
export type HandoffTransport = HandoffFn & { readonly origin: string | null };

export function createHandoffTransport(opts: {
  fetch: FetchLike;
  accessToken: string;
  approvedHandoffOrigin: string | null;
  timeoutMs?: number;
  // 서버 준비 확인(ready=true) 뒤 첫 호출에 한해 true로 둔다. 5xx·네트워크 오류면 1회만 다시 보낸다.
  // ②(handoff)만 재시도한다. ④(consume)는 이 transport를 쓰지 않는 이동이라 재시도 대상이 아니다.
  retryTransient?: boolean;
}): HandoffTransport {
  const origin = opts.approvedHandoffOrigin;
  const accessToken = opts.accessToken;
  const doFetch = opts.fetch;
  const timeoutMs = opts.timeoutMs ?? DISCONNECT_TIMEOUT_MS;

  // 한 번의 요청. 시간 초과·예외는 응답 없음(null)으로 바꾼다.
  const sendOnce = async (built: BuiltRequest): Promise<Response | null> => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(null);
      }, timeoutMs);
    });
    const sent = Promise.resolve()
      .then(() => doFetch(built.url, { ...built.init, signal: controller.signal }))
      .catch(() => null);
    try {
      return await Promise.race([sent, timedOut]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };

  const send: HandoffFn = async (input) => {
    const built = buildHandoffRequest({ ...input, accessToken }, origin);
    if (built === null) return { kind: 'failed' };
    let res = await sendOnce(built);
    // DB가 아직 깨어나는 중일 수 있어 5xx·네트워크 오류는 한 번만 더 보낸다. 응답이 왔으면(4xx 포함) 다시 보내지 않는다.
    if (opts.retryTransient === true && (res === null || (res.status >= 500 && res.status < 600))) {
      res = await sendOnce(built);
    }
    return classifyHandoffResponse(res);
  };
  return Object.assign(send, { origin });
}

// ---- 이동 흐름 ----

// 세션 저장소. disconnectKey와 ① 시작 시각만 저장한다. 구현체는 sessionStorage를 기본으로 쓴다.
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FlowDeps {
  store: KeyValueStore;
  // 최상위 이동. fetch·iframe·팝업은 쓰지 않는다.
  assign: (url: string) => void;
  // 복귀 뒤 민감한 fragment를 지운다(pathname만 남긴다).
  replaceUrl: (url: string) => void;
  // 현재 시각(초).
  now: () => number;
  newKey?: () => string;
}

interface StoredSession {
  disconnectKey: string;
  startedAt: number;
  // ①을 시작한 앱. 복귀(②)와 재시도는 이 앱과 같은 앱으로만 진행한다.
  clientId: string;
}

function readStoredSession(store: KeyValueStore): StoredSession | null {
  const raw = store.getItem(DISCONNECT_SESSION_STORAGE_KEY);
  if (raw === null) return null;
  let parsed: { disconnectKey?: unknown; startedAt?: unknown; clientId?: unknown } | null;
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    parsed = null;
  }
  // clientId가 없는 저장값은 기존 기본 앱(devai-claude) 흐름이 남긴 것이다. 있으면 허용 목록에 있어야 한다.
  const clientId = parsed?.clientId === undefined ? DEFAULT_CLIENT_ID : parsed.clientId;
  if (
    parsed !== null &&
    isValidDisconnectValue(parsed.disconnectKey) &&
    typeof parsed.startedAt === 'number' &&
    Number.isFinite(parsed.startedAt) &&
    isAllowedClientId(clientId)
  ) {
    return { disconnectKey: parsed.disconnectKey, startedAt: parsed.startedAt, clientId };
  }
  // 저장값 자체가 깨졌을 때만 지운다. 복귀 값의 형식 오류로는 지우지 않는다.
  store.removeItem(DISCONNECT_SESSION_STORAGE_KEY);
  return null;
}

// 복귀·재시도 화면이 쓸 앱. 해제를 시작할 때 저장한 앱이며, 세션이 없으면 null이다.
export const startedClientId = (store: KeyValueStore): string | null =>
  readStoredSession(store)?.clientId ?? null;

export type StartResult = { kind: 'navigating' } | { kind: 'unavailable' };

// ①을 한 번 시작한다. 키와 시작 시각을 새로 적고 최상위 이동한다.
function beginInteraction(
  deps: FlowDeps,
  config: DisconnectConfig,
  clientId: string,
  disconnectKey: string,
): StartResult {
  const url = buildStartUrl(config, clientId, disconnectKey);
  if (url === null) return { kind: 'unavailable' };
  deps.store.setItem(
    DISCONNECT_SESSION_STORAGE_KEY,
    JSON.stringify({ disconnectKey, clientId, startedAt: deps.now() }),
  );
  deps.assign(url);
  return { kind: 'navigating' };
}

// 사용자가 해제를 새로 시작한다. 항상 새 disconnectKey를 만들어 저장된 키를 덮어쓴다.
export function startDisconnect(
  deps: FlowDeps,
  config: DisconnectConfig,
  clientId: string,
): StartResult {
  if (!isDisconnectReady(config)) return { kind: 'unavailable' };
  return beginInteraction(deps, config, clientId, (deps.newKey ?? newDisconnectKey)());
}

// /oauth/disconnect#retry 처리. 자동으로 이동하지 않는다. 저장된 키가 없으면 새 키를 만들지 않는다.
// 로그인 폼을 보이기 전 로컬 확인. 세션 기록의 존재와 시작 시각만 본다.
// 주의: 이것은 서버 검증을 대체하지 않는다. 서버 판정은 ②와 ④에서 한다. 여기서는 위조된 복귀 값으로 로그인 요청이 나가는 것만 막는다.
export function checkReturnSession(
  store: KeyValueStore,
  nowSeconds: number,
): 'ok' | 'no_session' | 'expired' {
  const stored = readStoredSession(store);
  if (stored === null) return 'no_session';
  // 경과 시간이 음수(시계 역행)면 만료로 처리한다(fail closed). 600초 경계는 기존대로 600까지 ok다.
  const elapsed = nowSeconds - stored.startedAt;
  return elapsed < 0 || elapsed > DISCONNECT_INTERACTION_TTL_S ? 'expired' : 'ok';
}

export type RetryCheck = { kind: 'unavailable' } | { kind: 'no_session' } | { kind: 'confirm' };

export function inspectRetry(deps: FlowDeps, config: DisconnectConfig): RetryCheck {
  if (!isDisconnectReady(config)) return { kind: 'unavailable' };
  return readStoredSession(deps.store) === null ? { kind: 'no_session' } : { kind: 'confirm' };
}

// 사용자가 '다시 시도'를 누른 뒤에만 호출한다. 저장된 키로 ①부터 다시 시작한다. 새 키는 만들지 않는다.
export function confirmRetry(
  deps: FlowDeps,
  config: DisconnectConfig,
  clientId: string,
): StartResult | { kind: 'no_session' } {
  if (!isDisconnectReady(config)) return { kind: 'unavailable' };
  const stored = readStoredSession(deps.store);
  if (stored === null) return { kind: 'no_session' };
  // 앱을 바꿔 재시도하지 않는다. 저장된 앱과 다르면 아무것도 하지 않는다.
  if (stored.clientId !== clientId) return { kind: 'unavailable' };
  return beginInteraction(deps, config, clientId, stored.disconnectKey);
}

export type ResumeResult =
  | { kind: 'consume_navigating' }
  | { kind: 'restart_required'; reason: string }
  | { kind: 'failed'; reason: string }
  | { kind: 'unavailable' };

export interface ReturnLocation {
  pathname: string;
  search: string;
  hash: string;
}

// 복귀 값의 형식 오류는 저장된 키를 지우지 않는다. 키는 사용자가 다시 시도할 때 쓴다.
function rejectFormat(reason: string): ResumeResult {
  return { kind: 'restart_required', reason };
}

// 복귀: 서버가 돌려준 fragment를 읽고 곧바로 지운다. 값은 ②와 ④에만 쓴다.
export async function resumeDisconnect(
  deps: FlowDeps,
  config: DisconnectConfig,
  clientId: string,
  transport: HandoffTransport,
  location: ReturnLocation,
): Promise<ResumeResult> {
  const fragment = location.hash;
  const search = location.search;
  // fragment를 먼저 지운다. 이후 실패해도 값이 주소창에 남지 않는다.
  deps.replaceUrl(location.pathname);

  if (!isDisconnectReady(config)) return { kind: 'unavailable' };
  if (transport.origin !== config.handoffOrigin)
    return { kind: 'failed', reason: 'config_mismatch' };

  // query에 값이 있으면 사용하지 않는다(무시·거부).
  if (/(^|[?&])(interactionUid|bindingHash|nonce)=/.test(search))
    return rejectFormat('query_values');

  const params = new URLSearchParams(fragment.replace(/^#/, ''));
  const keys = Array.from(params.keys()).sort();
  if (keys.length !== 2 || keys[0] !== 'bindingHash' || keys[1] !== 'interactionUid') {
    return rejectFormat('bad_fragment');
  }
  const interactionUid = params.get('interactionUid');
  const bindingHash = params.get('bindingHash');
  if (!isValidDisconnectValue(interactionUid) || !isValidBindingHash(bindingHash)) {
    return rejectFormat('bad_fragment');
  }

  const stored = readStoredSession(deps.store);
  if (stored === null) return { kind: 'restart_required', reason: 'no_session' };
  // 시작한 앱과 복귀 앱이 다르면 거부한다. 저장된 키는 지우지 않는다(같은 앱으로 다시 시도할 수 있게).
  if (stored.clientId !== clientId) return { kind: 'failed', reason: 'app_mismatch' };
  // 600초가 지나도 키는 지우지 않는다. 만료 판정은 checkReturnSession과 같은 기준(음수 경과 포함)을 쓴다.
  if (checkReturnSession(deps.store, deps.now()) !== 'ok') {
    return { kind: 'restart_required', reason: 'expired' };
  }

  const handoff = await transport({
    clientId,
    disconnectKey: stored.disconnectKey,
    bindingHash,
    interactionUid,
  });
  if (handoff.kind !== 'ok') {
    // ② 503(Wake 대기 등)은 실패 사유를 따로 둬 "진행 중"으로 안내한다. 성공으로 보지 않는다.
    const busy = handoff.kind === 'error' && handoff.code === 'unavailable';
    if (handoff.kind === 'error' && handoff.code === 'recent_login_required')
      return { kind: 'failed', reason: 'recent_login_required' };
    // 400은 서버가 이 앱의 해제를 받지 않는다는 뜻일 수 있다. 어떻게 안내할지는 화면이 정한다.
    if (handoff.kind === 'error' && handoff.code === 'invalid_request')
      return { kind: 'failed', reason: 'invalid_request' };
    return { kind: 'failed', reason: busy ? 'unavailable' : 'handoff_failed' };
  }

  // nonce는 이 함수 안의 지역 변수로만 쓰고, ④ 이동 직전 fragment에만 넣는다.
  const url = buildConsumeUrl(config, handoff.nonce, interactionUid);
  if (url === null) return { kind: 'unavailable' };
  deps.assign(url);
  return { kind: 'consume_navigating' };
}

// ---- 해제 화면 안 로그인 (accessToken은 화면 메모리에만 둔다) ----
// Dev AI 세션 로그인 경로. 제품 /api/v1/auth/login이 아니다(DevAiAuthController.java:41, 본문 {loginId, password}만 허용).
export const DISCONNECT_LOGIN_PATH = '/api/v1/auth/dev-ai/session/login';
const ACCESS_TOKEN_FORMAT = /^[\x21-\x7e]{1,4096}$/;

export type LoginResult =
  | { kind: 'ok'; accessToken: string }
  | { kind: 'invalid' } // 400·401, 예전 서버의 403 DEV_AI_NOT_GRANTED
  | { kind: 'forbidden' } // 그 밖의 403(CSRF·Origin 거부)
  | { kind: 'rate_limited'; retryAfter?: number } // 429
  | { kind: 'unavailable' }
  | { kind: 'failed' };

// 로그인 요청. 승인 Origin은 ② 전용 검사를 그대로 쓴다. credentials는 omit이다.
// 응답에서 accessToken만 꺼낸다. 오류 본문은 403의 고정 코드 비교에만 쓴다. 호출자는 토큰을 저장하거나 기록하지 않는다.
export async function loginForDisconnect(opts: {
  fetch: FetchLike;
  approvedHandoffOrigin: string | null;
  userId: string;
  password: string;
  timeoutMs?: number;
}): Promise<LoginResult> {
  const origin = parseHandoffOrigin(opts.approvedHandoffOrigin);
  if (origin === null) return { kind: 'failed' };
  if (opts.userId.trim() === '' || opts.password === '') return { kind: 'invalid' };
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, opts.timeoutMs ?? DISCONNECT_TIMEOUT_MS);
  });
  const sent = Promise.resolve()
    .then(() =>
      opts.fetch(origin + DISCONNECT_LOGIN_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // 서버 계약 키는 loginId다. 서버는 다른 키를 거부한다(strict).
        body: JSON.stringify({ loginId: opts.userId, password: opts.password }),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      }),
    )
    .catch(() => null);
  try {
    const res = await Promise.race([sent, timedOut]);
    if (res === null) return { kind: 'failed' };
    if (res.status === 400 || res.status === 401) return { kind: 'invalid' };
    if (res.status === 403) {
      const denied = (await res.json().catch(() => null)) as {
        code?: unknown;
        error?: unknown;
      } | null;
      const code = denied?.code ?? denied?.error;
      return { kind: code === 'DEV_AI_NOT_GRANTED' ? 'invalid' : 'forbidden' };
    }
    if (res.status === 429) return { kind: 'rate_limited', ...readRetryAfter(res) };
    if (res.status === 503) return { kind: 'unavailable' };
    if (res.status !== 200) return { kind: 'failed' };
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return { kind: 'failed' };
    }
    const token = (body as { accessToken?: unknown } | null)?.accessToken;
    if (typeof token !== 'string' || !ACCESS_TOKEN_FORMAT.test(token)) return { kind: 'failed' };
    return { kind: 'ok', accessToken: token };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

// ---- 화면 ----

// FE 화면은 세 상태만 쓴다. "완료"는 표시하지 않는다. 결과는 OAuth 호스트 화면이 맡는다.
export type DisconnectScreen = 'in_progress' | 'restart' | 'unavailable';

export const DISCONNECT_SCREEN_COPY: Record<DisconnectScreen, string> = {
  in_progress: '연결 해제 화면으로 이동하고 있어요. 결과는 인증 화면에서 확인해 주세요.',
  restart: '연결 해제를 처음부터 다시 시도해 주세요.',
  unavailable: '지금은 연결 해제를 시작할 수 없어요.',
};

export function disconnectScreenOf(result: StartResult | ResumeResult): DisconnectScreen {
  switch (result.kind) {
    case 'navigating':
    case 'consume_navigating':
      return 'in_progress';
    case 'restart_required':
    case 'failed':
      return 'restart';
    case 'unavailable':
      return 'unavailable';
  }
}
