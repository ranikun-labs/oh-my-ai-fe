// Dev AI Open Beta 인증 API 클라이언트(Draft, 기본 꺼짐). 계약 부록 J는 미발효이므로 Owner 확인 전 활성화 금지.
//
// 규칙
// - Access 토큰은 이 클로저 변수(메모리)에만 둔다. localStorage·sessionStorage·쿠키·URL에 쓰지 않는다. 새로고침하면 사라진다.
// - refresh 토큰은 서버의 HttpOnly 쿠키가 들고 있고 FE는 읽지 못한다.
// - credentials: 'include'는 세션 쿠키가 오가는 login·refresh·logout 요청에만 쓴다. 가입·이메일 인증 요청은 'omit'이다.
//   (login은 응답으로 refresh 쿠키를 심어야 하므로 포함한다. 세션 경로 3개가 서버 CORS credentials 허용 대상이다.)
// - 보호된 요청이 401이면 refresh를 1회 하고 원 요청을 1회만 재시도한다. 동시에 여러 요청이 401이어도 refresh는 한 번만 보낸다.
// - 서버가 인증을 거부한 refresh만 Access를 버리고 로그아웃 상태로 돌린다. 요청 과다·서버 장애·응답 유실은 로그인 상태를 그대로 두고 저절로 다시 보내지 않는다. 성공하지 않은 가입·로그인을 성공으로 돌려주지 않는다.
// - 서버 message·본문 원문은 읽지 않는다. 비밀번호·토큰은 로그에 남기지 않는다.
// - 응답 본문 필드명(accessToken 위치, 가입·인증 요청 필드)은 계약에 확정되지 않았다(UNKNOWN). 아래 값은 작성자 가정이며 서버 확정 뒤 맞춘다.
import { isSameAccount, maskLoginId, readMaskedEmail } from '@/lib/devai-auth/account-label';
import { isSignupMarker } from '@/lib/devai-auth/signup-marker';
import {
  DEVAI_AUTH_LOGOUT_REFRESH_WAIT_MS,
  DEVAI_AUTH_REQUEST_TIMEOUT_MS,
} from '@/constants/devai-auth';
import { isConsentEntry, type ConsentEntry } from '@/lib/beta-api/consent-entry';
import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';
import { readRetryAfter } from '@/lib/beta-api/rate-limit';
import { parseLegalCurrent, type LegalCurrent } from '@/lib/legal-current';

export interface DevAiAuthPaths {
  signup: string;
  emailVerificationRequest: string;
  emailVerificationConfirm: string;
  login: string;
  refresh: string;
  logout: string;
  passwordResetRequest: string;
  passwordResetConfirm: string;
  googleSignup: string;
  googleSignupConfirm: string;
  googleDisconnectAccess: string;
  legalCurrent: string;
}

export interface DevAiAuthConfig {
  origin: string | null;
  enabled: boolean;
  // 새 가입을 받는 빌드인지 여부. 정확히 true가 아니면 가입 요청을 만들지 않는다. 로그인과 이메일 인증에는 영향이 없다.
  signupOpen?: boolean;
  // 비밀번호 재설정을 여는 빌드인지 여부. 정확히 true가 아니면 재설정 요청을 만들지 않는다.
  passwordResetOpen?: boolean;
  // Google 로그인을 여는 빌드인지 여부. 정확히 true가 아니면 Google 가입 확인 요청을 만들지 않는다.
  googleOpen?: boolean;
  paths: DevAiAuthPaths;
  // 테스트나 다른 실행 환경용 주입점. 없으면 호출 시점의 전역 fetch를 쓴다.
  fetchImpl?: typeof fetch;
  // 요청 1건의 상한(밀리초). 넘으면 요청을 끊고 네트워크 오류로 본다. 기본값은 constants/devai-auth.ts의 상수다.
  requestTimeoutMs?: number;
  // logout이 진행 중인 refresh를 기다리는 상한(밀리초). 넘으면 기다리지 않고 logout을 보낸다.
  logoutRefreshWaitMs?: number;
}

export type DevAiAuthFailure =
  | 'invalid_input' // 400
  | 'consent_required' // 400 + SIGNUP_CONSENT_REQUIRED (가입의 연령 확인·약관 동의 누락)
  | 'terms_changed' // 409 + TERMS_CHANGED (보여 준 약관이 현재 약관이 아님)
  | 'code_invalid' // 403 + CODE_INVALID (메일 코드. 틀림·만료·사용됨을 구분하지 않는다)
  | 'expired' // 410 (Google 가입 확인의 만료·이미 처리됨. 이유를 구분하지 않는다)
  | 'email_in_use' // 409 + email_in_use (다른 계정이 쓰는 이메일)
  | 'unauthenticated' // 401 (로그인 실패 등)
  | 'forbidden' // 403 (Origin 불일치·CSRF 등)
  | 'not_granted' // 403 + DEV_AI_NOT_GRANTED
  | 'rate_limited' // 429 (일반 요청 과다. 이메일 인증 시도 초과는 429가 아니다)
  | 'temporarily_unavailable' // 503
  | 'network' // 응답 유실
  | 'malformed' // 성공인데 본문이 계약과 다름
  | 'failed'; // 그 밖 모든 상태

export interface DevAiAuthError {
  kind: 'error';
  reason: DevAiAuthFailure;
  // rate_limited이고 서버가 알려 준 때만 있다(초).
  retryAfter?: number;
}

export type DevAiAuthResult = { kind: 'ok' } | { kind: 'unavailable' } | DevAiAuthError;

export type DevAiAuthStatus = 'signed_out' | 'signed_in';

export interface SignupInput {
  loginId: string;
  email: string;
  password: string;
  // 이용자가 직접 확인한 값과, 화면이 보여 준 약관의 버전. 서버가 다시 확인하고 기록한다.
  ageConfirmed: boolean;
  termsAgreed: boolean;
  termsVersion: string;
  // 화면이 보여 준 개인정보 처리방침 버전(RPL-673). 서버 현재 버전과 다르면 409 TERMS_CHANGED.
  privacyNoticeVersion: string;
}

// 이메일 가입(RPL-673). 아이디를 보내지 않는다. 서버가 내부 로그인 ID를 만들고 가입 표식 원문을 한 번 돌려준다.
export interface EmailSignupInput {
  email: string;
  password: string;
  ageConfirmed: boolean;
  termsAgreed: boolean;
  termsVersion: string;
  privacyNoticeVersion: string;
}

export type EmailSignupResult =
  { kind: 'ok'; signupMarker: string } | Exclude<DevAiAuthResult, { kind: 'ok' }>;

export interface LoginInput {
  loginId: string;
  password: string;
  // Claude 연결 요청에서 온 로그인일 때만 있다. 서버는 이 로그인을 그 연결 요청의 허용에만 인정한다.
  interactionUid?: string;
}

export interface PasswordResetConfirmInput {
  email: string;
  code: string;
  newPassword: string;
}

export type PasswordResetConfirmResult =
  // loginAvailableAfter: 새 비밀번호로 로그인할 수 있을 때까지의 초.
  { kind: 'ok'; loginAvailableAfter: number } | { kind: 'unavailable' } | DevAiAuthError;

// 확인을 기다리는 Google 가입 또는 약관 재동의. 이메일은 서버가 가린 값만 온다.
export interface GoogleSignupView {
  kind: 'signup' | 'terms';
  maskedEmail: string;
  termsVersion: string;
  ageRequired: boolean;
  expiresIn: number;
}

export type GoogleSignupViewResult =
  { kind: 'ok'; view: GoogleSignupView } | { kind: 'unavailable' } | DevAiAuthError;

export interface GoogleSignupConfirmInput {
  // 서버가 나이 확인을 요구할 때만 넣는다.
  ageConfirmed?: boolean;
  termsAgreed: boolean;
  termsVersion: string;
  // 신규 가입 확인에서만 넣는다. 약관 재동의 요청에는 넣지 않는다(RPL-673).
  privacyNoticeVersion?: string;
}

export type GoogleSignupConfirmResult =
  // entry는 Claude 연결 중이었을 때만 있다.
  | { kind: 'ok'; entry?: ConsentEntry }
  | { kind: 'unavailable' }
  | (DevAiAuthError & { entry?: ConsentEntry });

export type DisconnectAccessResult =
  // 연결 해제 요청에만 쓰는 토큰이다. 로그인 상태로 저장하지 않는다.
  { kind: 'ok'; accessToken: string } | { kind: 'unavailable' } | DevAiAuthError;

export interface EmailVerificationConfirmInput {
  // 서버 계약(§3.10.a·부록 J): 인증 요청·확인 본문은 loginId로 계정을 찾는다. email 필드는 보내지 않는다(서버가 모르는 필드는 400).
  loginId: string;
  // 6자리 숫자 인증 코드. 서버가 형식을 다시 검사한다. 로그·URL·저장소에 남기지 않는다.
  code: string;
}

// 이보다 긴 대기는 계약과 다른 응답으로 본다. 로그인 버튼이 오래 막히지 않게 한다.
const MAX_LOGIN_WAIT_SECONDS = 600;

// Authorization 헤더에 그대로 쓰이므로 공백·제어 문자가 없는 비어 있지 않은 문자열만 받는다.
function readAccessToken(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const record = body as { accessToken?: unknown; data?: unknown };
  let token: unknown = record.accessToken;
  if (token === undefined && typeof record.data === 'object' && record.data !== null) {
    token = (record.data as { accessToken?: unknown }).accessToken;
  }
  if (typeof token !== 'string' || token === '' || /\s/.test(token)) return null;
  for (let i = 0; i < token.length; i += 1) {
    const code = token.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return token;
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function errorCodeOf(body: unknown): unknown {
  const record = body as { error?: unknown; code?: unknown } | null;
  return record?.code ?? record?.error;
}

function readEntry(body: unknown): { entry?: ConsentEntry } {
  const entry = (body as { entry?: unknown } | null)?.entry;
  if (!isConsentEntry(entry)) return {};
  const { clientId, interactionUid, bindingHash, scope } = entry;
  return { entry: { clientId, interactionUid, bindingHash, scope } };
}

function readGoogleView(body: unknown): GoogleSignupView | null {
  const v = body as Partial<Record<keyof GoogleSignupView, unknown>> | null;
  if (
    (v?.kind !== 'signup' && v?.kind !== 'terms') ||
    typeof v.maskedEmail !== 'string' ||
    v.maskedEmail === '' ||
    typeof v.termsVersion !== 'string' ||
    typeof v.ageRequired !== 'boolean' ||
    typeof v.expiresIn !== 'number'
  )
    return null;
  return {
    kind: v.kind,
    maskedEmail: v.maskedEmail,
    termsVersion: v.termsVersion,
    ageRequired: v.ageRequired,
    expiresIn: v.expiresIn,
  };
}

function failureOf(status: number, body: unknown): DevAiAuthFailure {
  const code = errorCodeOf(body);
  if (status === 400)
    return code === 'SIGNUP_CONSENT_REQUIRED' ? 'consent_required' : 'invalid_input';
  if (status === 409) {
    if (code === 'TERMS_CHANGED') return 'terms_changed';
    return code === 'email_in_use' ? 'email_in_use' : 'failed';
  }
  if (status === 401) return 'unauthenticated';
  if (status === 403) {
    if (code === 'CODE_INVALID') return 'code_invalid';
    return code === 'DEV_AI_NOT_GRANTED' || code === 'not_granted' ? 'not_granted' : 'forbidden';
  }
  if (status === 410) return 'expired';
  if (status === 429) return 'rate_limited';
  if (status === 503) return 'temporarily_unavailable';
  return 'failed';
}

function errorFrom(res: Response, body: unknown): DevAiAuthError {
  const reason = failureOf(res.status, body);
  return { kind: 'error', reason, ...(reason === 'rate_limited' ? readRetryAfter(res) : {}) };
}

const errorOf = async (res: Response): Promise<DevAiAuthError> =>
  errorFrom(res, await readJson(res));

// 현재 약관·처리방침 조회 결과(RPL-393). not_found는 서버가 이 기능을 아직 내지 않았다는 뜻(404)이다.
export type LegalCurrentResult =
  | { kind: 'ok'; current: LegalCurrent }
  | { kind: 'not_found' }
  | { kind: 'unavailable' }
  | { kind: 'malformed' };

export function createDevAiAuthClient(config: DevAiAuthConfig) {
  // 승인 Origin과 정확히 같고 스위치가 ON일 때만 요청 주소가 생긴다.
  const base = config.enabled ? parseApprovedApiOrigin(config.origin) : null;

  // Access 토큰의 유일한 보관 위치.
  let accessToken: string | null = null;
  // accessToken이 가리키는 계정의 가린 표시. 토큰과 항상 함께 바뀐다. 로그인, 응답의 가린 이메일, 앞 토큰과 같은 계정 가운데 하나로 확인되지 않으면 null이다.
  let accountLabel: string | null = null;
  let refreshing: Promise<boolean> | null = null;
  // 마지막으로 성공한 refresh 응답의 가린 이메일(Google 로그인에만 있다). 같은 계정인지 견줄 때만 쓴다.
  let restoredEmail: unknown = null;
  // 마지막 refresh가 인증 거부가 아닌 이유로 끝났으면 그 이유. 화면이 '로그아웃됨'과 '잠시 안 됨'을 구분할 때만 쓴다.
  let refreshIssue: DevAiAuthError | null = null;
  // 세대 카운터. login 성공·logout 때마다 올린다. 늦게 도착한 refresh 결과가 그 뒤의 상태를 덮어쓰지 못하게 한다.
  let epoch = 0;
  const listeners = new Set<(status: DevAiAuthStatus) => void>();

  function status(): DevAiAuthStatus {
    return accessToken === null ? 'signed_out' : 'signed_in';
  }

  function setAccess(value: string | null, label: string | null = null): void {
    const before = status();
    accessToken = value;
    accountLabel = label;
    // 로그인·로그아웃이 정해졌으면 예전 갱신 실패를 남기지 않는다.
    refreshIssue = null;
    if (before !== status()) listeners.forEach((listener) => listener(status()));
  }

  // 네트워크 오류는 null이다.
  async function send(
    path: string,
    init: {
      method?: 'GET';
      body?: unknown;
      credentials: 'include' | 'omit';
      bearer?: string | null;
    },
  ): Promise<Response | null> {
    if (!base) return null;
    const doFetch = config.fetchImpl ?? globalThis.fetch;
    const headers: Record<string, string> = { Accept: 'application/json' };
    // 서버 consumes=application/json(415 방지). 본문이 없는 POST(refresh·logout)도 {}와 JSON 헤더를 보낸다.
    if (init.method !== 'GET') headers['Content-Type'] = 'application/json';
    if (init.bearer) headers.Authorization = `Bearer ${init.bearer}`;
    try {
      return await doFetch(`${base}${path}`, {
        method: init.method ?? 'POST',
        headers,
        ...(init.method === 'GET'
          ? {}
          : { body: JSON.stringify(init.body === undefined ? {} : init.body) }),
        credentials: init.credentials,
        signal: AbortSignal.timeout(config.requestTimeoutMs ?? DEVAI_AUTH_REQUEST_TIMEOUT_MS),
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
      });
    } catch {
      return null;
    }
  }

  async function postPlain(path: string, body: unknown): Promise<DevAiAuthResult> {
    if (!base) return { kind: 'unavailable' };
    const res = await send(path, { body, credentials: 'omit' });
    if (!res) return { kind: 'error', reason: 'network' };
    // 2xx만 성공이다. 서버가 거절했는데 성공으로 보이게 하지 않는다.
    if (res.status >= 200 && res.status < 300) return { kind: 'ok' };
    return await errorOf(res);
  }

  // 실제 refresh 요청. 여러 탭이 같은 refresh 쿠키를 쓰므로 Web Locks가 있으면 탭 사이 요청을 직렬화한다.
  // 요청은 락을 잡은 뒤(run 호출 시점)에 만들어지고, 브라우저는 쿠키를 그 순간 공유 쿠키 저장소에서 읽어 싣는다.
  // 락은 응답 헤더(Set-Cookie 처리 포함)가 도착해야 풀리므로, 앞선 탭이 회전을 끝냈다면 뒤늦게 락을 잡은 탭은 새 쿠키로 요청한다.
  // 따라서 재사용 판정은 생기지 않고 불필요한 회전이 한 번 더 일어날 뿐이다(서버 D7: grace 없음과도 충돌하지 않는다).
  // 한계: 탭 사이 중복 회전을 막지는 못한다. 락이 없는 환경, 서로 다른 브라우저·프로필(쿠키 저장소가 다름)은 직렬화되지 않는다.
  async function requestRefresh(): Promise<Response | null> {
    const run = () => send(config.paths.refresh, { credentials: 'include' });
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    return locks ? locks.request('devai-auth-refresh', run) : run();
  }

  // refresh는 동시에 한 번만 보낸다. 진행 중이면 같은 결과를 기다린다.
  // 시작 시점의 epoch가 끝났을 때와 다르면(그 사이 login·logout) 결과를 버리고 현재 상태를 건드리지 않는다.
  function refreshOnce(): Promise<boolean> {
    if (refreshing) return refreshing;
    const startedEpoch = epoch;
    refreshIssue = null;
    const promise: Promise<boolean> = (async () => {
      const res = await requestRefresh();
      const success = res !== null && res.status >= 200 && res.status < 300;
      const body = res === null ? null : await readJson(res);
      const token = success ? readAccessToken(body) : null;
      if (epoch !== startedEpoch) return false;
      if (token !== null) {
        restoredEmail = (body as { maskedEmail?: unknown }).maskedEmail;
        // refresh 쿠키는 다른 탭의 로그인으로 바뀔 수 있다. 앞 토큰과 같은 계정일 때만 예전 표시를 이어 쓴다.
        const kept =
          accessToken !== null && isSameAccount(accessToken, token) ? accountLabel : null;
        setAccess(token, readMaskedEmail(restoredEmail) ?? kept);
        return true;
      }
      // 4xx는 서버의 인증 거부다. 429와 5xx, 응답 유실은 로그인이 끝났다는 뜻이 아니다.
      if (res !== null && res.status >= 400 && res.status < 500 && res.status !== 429)
        setAccess(null);
      else if (res === null) refreshIssue = { kind: 'error', reason: 'network' };
      else refreshIssue = success ? { kind: 'error', reason: 'malformed' } : errorFrom(res, body);
      return false;
    })().finally(() => {
      if (refreshing === promise) refreshing = null;
    });
    refreshing = promise;
    return promise;
  }

  // Google 가입 확정 응답에는 계정 정보가 없어 refresh를 한 번 해 가린 이메일을 얻는다. 표시할 값이 없을 때만 부른다.
  // 실패하거나 다른 계정의 응답이면 지금 로그인을 그대로 두고 표시만 비워 둔다. 다시 시도하지 않는다.
  // refreshing에 올려 다른 갱신과 겹치지 않게 하고, 로그아웃이 이 응답을 기다린 뒤 최신 쿠키로 나가게 한다.
  function loadLabelOnce(current: string): Promise<boolean> {
    const startedEpoch = epoch;
    const promise: Promise<boolean> = (async () => {
      const res = await requestRefresh();
      const body = res === null ? null : await readJson(res);
      const token =
        res !== null && res.status >= 200 && res.status < 300 ? readAccessToken(body) : null;
      if (epoch !== startedEpoch || token === null || !isSameAccount(current, token)) return false;
      setAccess(token, readMaskedEmail((body as { maskedEmail?: unknown }).maskedEmail));
      return true;
    })()
      .catch(() => false)
      .finally(() => {
        if (refreshing === promise) refreshing = null;
      });
    refreshing = promise;
    return promise;
  }

  return {
    isAvailable: (): boolean => base !== null,
    // 공개 조회(GET, 쿠키·Bearer 없음). 404는 not_found, 그 밖의 실패는 unavailable, 200이지만 형식이 다르면 malformed다.
    // 응답을 고치거나 기본값을 채우지 않는다. 실패 시 호출자는 새 가입만 막는다.
    async legalCurrent(): Promise<LegalCurrentResult> {
      if (!base) return { kind: 'unavailable' };
      const res = await send(config.paths.legalCurrent, { method: 'GET', credentials: 'omit' });
      if (!res) return { kind: 'unavailable' };
      if (res.status === 404) return { kind: 'not_found' };
      if (res.status !== 200) return { kind: 'unavailable' };
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        return { kind: 'malformed' };
      }
      const current = parseLegalCurrent(body);
      return current ? { kind: 'ok', current } : { kind: 'malformed' };
    },
    // 401 복구 지점. refresh를 1회(동시 호출은 묶음) 하고 성공 여부를 돌려준다. 실패했으면 getRefreshIssue로 로그아웃인지 잠시 안 되는 것인지 가린다.
    // 이미 로그아웃 상태(Access 없음)면 refresh를 시작하지 않는다. 로그아웃 뒤 늦게 온 401이 로그인 상태를 되살리지 못하게 한다.
    refreshSession: (): Promise<boolean> =>
      base === null || accessToken === null ? Promise.resolve(false) : refreshOnce(),
    // 마지막 refresh가 요청 과다·서버 장애·응답 유실로 끝났으면 그 이유. 성공했거나 인증이 거부됐으면 null이다.
    getRefreshIssue: (): DevAiAuthError | null => refreshIssue,
    // Google 로그인 완료 페이지용. 새로고침 뒤처럼 메모리 Access가 없어도 서버 refresh 쿠키로 Access를 받는다.
    // 성공하면 같은 클라이언트 메모리에 Access가 들어가므로 동의 화면의 Bearer 공급이 그대로 쓴다.
    restoreSession: (): Promise<boolean> =>
      base === null ? Promise.resolve(false) : refreshOnce(),
    // Google 가입 확인이 이미 처리됐을 때의 복구. refresh를 한 번 하고, 화면에 보였던 가린 이메일과 같을 때만 로그인으로 본다.
    // 다르거나 값이 없으면 다른 계정의 로그인일 수 있으므로 받은 Access를 버린다.
    async restoreSessionFor(maskedEmail: string): Promise<boolean> {
      if (!base || config.googleOpen !== true) return false;
      restoredEmail = null;
      if (!(await refreshOnce())) return false;
      if (restoredEmail === maskedEmail) return true;
      epoch += 1;
      setAccess(null);
      return false;
    },

    // Google 이용자의 연결 해제용 복구(M.7.6). refresh를 한 번 하고 가린 이메일을 돌려준다.
    // 값이 없으면 Google 로그인이 아니거나 확인할 수 없는 것이므로 받은 Access를 버리고 null을 준다.
    async restoreGoogleSession(): Promise<string | null> {
      if (!base || config.googleOpen !== true) return null;
      restoredEmail = null;
      if (!(await refreshOnce())) return null;
      if (typeof restoredEmail === 'string' && restoredEmail !== '') return restoredEmail;
      epoch += 1;
      setAccess(null);
      return null;
    },

    // 확인을 기다리는 Google 가입·재동의 조회. 상태를 바꾸지 않는다.
    async getGoogleSignup(): Promise<GoogleSignupViewResult> {
      if (!base || config.googleOpen !== true) return { kind: 'unavailable' };
      const res = await send(config.paths.googleSignup, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res) return { kind: 'error', reason: 'network' };
      if (res.status !== 200) return await errorOf(res);
      const view = readGoogleView(await readJson(res));
      return view === null ? { kind: 'error', reason: 'malformed' } : { kind: 'ok', view };
    },

    // Google 가입·재동의 확정. 성공하면 로그인된 상태가 된다.
    async confirmGoogleSignup(input: GoogleSignupConfirmInput): Promise<GoogleSignupConfirmResult> {
      if (!base || config.googleOpen !== true) return { kind: 'unavailable' };
      const res = await send(config.paths.googleSignupConfirm, {
        body: {
          ...(input.ageConfirmed !== undefined ? { ageConfirmed: input.ageConfirmed } : {}),
          termsAgreed: input.termsAgreed,
          termsVersion: input.termsVersion,
          ...(input.privacyNoticeVersion !== undefined
            ? { privacyNoticeVersion: input.privacyNoticeVersion }
            : {}),
        },
        credentials: 'include',
      });
      if (!res) return { kind: 'error', reason: 'network' };
      const body = await readJson(res);
      if (res.status !== 200) return { ...errorFrom(res, body), ...readEntry(body) };
      const token = readAccessToken(body);
      if (token === null) return { kind: 'error', reason: 'malformed' };
      epoch += 1;
      setAccess(token);
      return { kind: 'ok', ...readEntry(body) };
    },

    // Google 가입 확정 직후, 허용 화면에 보일 계정을 채운다. 결과와 관계없이 로그인은 유지된다.
    async loadGoogleAccount(): Promise<void> {
      if (!base || config.googleOpen !== true) return;
      if (accessToken === null || accountLabel !== null || refreshing) return;
      await loadLabelOnce(accessToken);
    },

    // 약관에 다시 동의하지 않아도 연결을 끊을 수 있게 하는 해제 전용 토큰. 호출한 곳에서 한 번 쓰고 버린다.
    async getGoogleDisconnectAccess(): Promise<DisconnectAccessResult> {
      if (!base || config.googleOpen !== true) return { kind: 'unavailable' };
      const res = await send(config.paths.googleDisconnectAccess, { credentials: 'include' });
      if (!res) return { kind: 'error', reason: 'network' };
      if (res.status !== 200) return await errorOf(res);
      const token = readAccessToken(await readJson(res));
      return token === null
        ? { kind: 'error', reason: 'malformed' }
        : { kind: 'ok', accessToken: token };
    },

    getStatus: status,
    // 보호된 요청의 Bearer 공급 지점. consent 흐름이 이 값을 읽는다. 로그아웃 상태면 null이다.
    getAccessToken: (): string | null => accessToken,
    // 이 토큰이 가리키는 계정의 가린 표시. 토큰이 그 사이 바뀌었거나 계정을 확인할 수 없으면 null이다.
    getAccountLabel: (token: string): string | null =>
      token === accessToken ? accountLabel : null,
    // 상태 변화(로그인·로그아웃·refresh 실패)를 알린다. 해제 함수를 돌려준다.
    subscribe(listener: (status: DevAiAuthStatus) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    signup: (input: SignupInput): Promise<DevAiAuthResult> =>
      config.signupOpen === true
        ? postPlain(config.paths.signup, {
            loginId: input.loginId,
            email: input.email,
            password: input.password,
            ageConfirmed: input.ageConfirmed,
            termsAgreed: input.termsAgreed,
            termsVersion: input.termsVersion,
            privacyNoticeVersion: input.privacyNoticeVersion,
          })
        : Promise.resolve({ kind: 'unavailable' }),

    // 비밀번호 재설정 코드 요청. 계정이 있든 없든 서버가 202를 준다. 성공은 '접수'일 뿐 계정이 있다는 뜻이 아니다.
    requestPasswordReset: (email: string): Promise<DevAiAuthResult> =>
      config.passwordResetOpen === true
        ? postPlain(config.paths.passwordResetRequest, { email })
        : Promise.resolve({ kind: 'unavailable' }),

    // 코드 확인과 새 비밀번호 저장. 성공하면 이 화면의 Access도 버린다(서버가 예전 로그인을 끊는다).
    async confirmPasswordReset(
      input: PasswordResetConfirmInput,
    ): Promise<PasswordResetConfirmResult> {
      if (!base || config.passwordResetOpen !== true) return { kind: 'unavailable' };
      const res = await send(config.paths.passwordResetConfirm, {
        body: { email: input.email, code: input.code, newPassword: input.newPassword },
        credentials: 'omit',
      });
      if (!res) return { kind: 'error', reason: 'network' };
      if (res.status !== 200) return await errorOf(res);
      const body = (await readJson(res)) as {
        status?: unknown;
        loginAvailableAfter?: unknown;
      } | null;
      const wait = body?.loginAvailableAfter;
      if (
        body?.status !== 'password_changed' ||
        typeof wait !== 'number' ||
        !Number.isSafeInteger(wait) ||
        wait < 0 ||
        wait > MAX_LOGIN_WAIT_SECONDS
      )
        return { kind: 'error', reason: 'malformed' };
      epoch += 1;
      setAccess(null);
      return { kind: 'ok', loginAvailableAfter: wait };
    },

    // 이메일 가입(RPL-673). 성공은 201과 가입 표식 원문뿐이다. 표식 형식이 틀리면 성공으로 보지 않는다.
    async signupByEmail(input: EmailSignupInput): Promise<EmailSignupResult> {
      if (config.signupOpen !== true || !base) return { kind: 'unavailable' };
      const res = await send(config.paths.signup, {
        body: {
          email: input.email,
          password: input.password,
          ageConfirmed: input.ageConfirmed,
          termsAgreed: input.termsAgreed,
          termsVersion: input.termsVersion,
          privacyNoticeVersion: input.privacyNoticeVersion,
        },
        credentials: 'omit',
      });
      if (!res) return { kind: 'error', reason: 'network' };
      if (res.status !== 201) return await errorOf(res);
      const body = (await readJson(res)) as { signupMarker?: unknown } | null;
      const marker = body?.signupMarker;
      if (!isSignupMarker(marker)) return { kind: 'error', reason: 'malformed' };
      return { kind: 'ok', signupMarker: marker };
    },

    // 이메일 가입의 인증 코드 요청. 표식을 함께 보낸다. 202는 접수다.
    requestSignupCode: (email: string, signupMarker: string) =>
      postPlain(config.paths.emailVerificationRequest, { email, signupMarker }),

    // 이메일 가입의 인증 코드 확인. 만료·불일치·표식 문제는 모두 400(invalid_input)이다.
    confirmSignupCode: (input: { email: string; signupMarker: string; code: string }) =>
      postPlain(config.paths.emailVerificationConfirm, {
        email: input.email,
        signupMarker: input.signupMarker,
        code: input.code,
      }),

    // 인증 코드 재발급 요청. 계정 존재·쿨다운과 무관하게 서버가 202를 준다. 2xx는 '접수'일 뿐 메일 발송 확정이 아니다.
    requestEmailVerification: (loginId: string) =>
      postPlain(config.paths.emailVerificationRequest, { loginId }),

    // 인증 코드 확인. 서버는 만료·횟수 초과·불일치를 구분하지 않고 모두 400으로 준다(invalid_input).
    confirmEmailVerification: (input: EmailVerificationConfirmInput) =>
      postPlain(config.paths.emailVerificationConfirm, {
        loginId: input.loginId,
        code: input.code,
      }),

    async login(input: LoginInput): Promise<DevAiAuthResult> {
      if (!base) return { kind: 'unavailable' };
      const res = await send(config.paths.login, {
        body: {
          loginId: input.loginId,
          password: input.password,
          ...(input.interactionUid !== undefined ? { interactionUid: input.interactionUid } : {}),
        },
        credentials: 'include',
      });
      if (!res) return { kind: 'error', reason: 'network' };
      if (res.status < 200 || res.status >= 300) {
        return await errorOf(res);
      }
      const token = readAccessToken(await readJson(res));
      if (token === null) return { kind: 'error', reason: 'malformed' };
      epoch += 1;
      setAccess(token, maskLoginId(input.loginId));
      return { kind: 'ok' };
    },

    // 로그아웃 상태로 돌아간다. 서버 호출이 실패해도 로컬 Access는 항상 버린다.
    // 이미 발급된 Access는 서버에서 최대 30분 유효할 수 있다(DEC-164).
    async logout(): Promise<DevAiAuthResult> {
      // 진행 중인 refresh 결과가 로그아웃 뒤에 Access를 되살리지 못하게 먼저 세대를 올린다.
      epoch += 1;
      // 로컬 Access는 대기 없이 즉시 버린다. 대기하는 동안 보호 요청에 Bearer가 붙지 않게 한다.
      setAccess(null);
      // 진행 중인 refresh가 있으면 상한 안에서 끝난 뒤에 보낸다. 쿠키 저장소가 회전된 최신 refresh 쿠키를 갖도록 해서 로그아웃이 최신 쿠키로 간다.
      // 결과는 epoch로 이미 무효라 상태에는 영향이 없다. 실패·시간 초과는 무시하고 logout을 보낸다.
      if (refreshing) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const limit = new Promise<void>((resolve) => {
          timer = setTimeout(
            resolve,
            config.logoutRefreshWaitMs ?? DEVAI_AUTH_LOGOUT_REFRESH_WAIT_MS,
          );
        });
        await Promise.race([
          refreshing.then(
            () => undefined,
            () => undefined,
          ),
          limit,
        ]);
        clearTimeout(timer);
      }
      if (!base) return { kind: 'unavailable' };
      const res = await send(config.paths.logout, { credentials: 'include' });
      setAccess(null);
      if (!res) return { kind: 'error', reason: 'network' };
      if (res.status >= 200 && res.status < 300) return { kind: 'ok' };
      return await errorOf(res);
    },

    // 보호된 API 호출. path는 승인 Origin 기준 상대 경로만 받아 토큰이 다른 호스트로 새지 않게 한다.
    // 401이면 refresh 1회 뒤 1회만 재시도한다. 로그아웃 상태이면 요청을 보내지 않고 null을 돌려준다.
    async authorizedPost(path: string, body?: unknown): Promise<Response | null> {
      if (!base || !path.startsWith('/') || path.startsWith('//')) return null;
      if (accessToken === null) return null;
      const used = accessToken;
      const first = await send(path, { body, credentials: 'omit', bearer: used });
      if (!first || first.status !== 401) return first;
      // 요청 도중 로그아웃(또는 refresh 실패)으로 Access가 없어졌다면 refresh를 시작하지 않는다(signed_out 유지).
      if (accessToken === null) return null;
      // 같은 탭에서 다른 요청이 이미 토큰을 바꿨다면 refresh하지 않고 새 토큰으로 1회만 재시도한다.
      if (accessToken !== null && accessToken !== used) {
        return send(path, { body, credentials: 'omit', bearer: accessToken });
      }
      if (!(await refreshOnce()) || accessToken === null) return null;
      return send(path, { body, credentials: 'omit', bearer: accessToken });
    },
  };
}

export type DevAiAuthClient = ReturnType<typeof createDevAiAuthClient>;
