// Dev AI Open Beta 인증 API 클라이언트(Draft, 기본 꺼짐). 계약 부록 J는 미발효이므로 Owner 확인 전 활성화 금지.
//
// 규칙
// - Access 토큰은 이 클로저 변수(메모리)에만 둔다. localStorage·sessionStorage·쿠키·URL에 쓰지 않는다. 새로고침하면 사라진다.
// - refresh 토큰은 서버의 HttpOnly 쿠키가 들고 있고 FE는 읽지 못한다.
// - credentials: 'include'는 세션 쿠키가 오가는 login·refresh·logout 요청에만 쓴다. 가입·이메일 인증 요청은 'omit'이다.
//   (login은 응답으로 refresh 쿠키를 심어야 하므로 포함한다. 세션 경로 3개가 서버 CORS credentials 허용 대상이다.)
// - 보호된 요청이 401이면 refresh를 1회 하고 원 요청을 1회만 재시도한다. 동시에 여러 요청이 401이어도 refresh는 한 번만 보낸다.
// - refresh가 실패하면 Access를 버리고 로그아웃 상태로 돌린다. 성공하지 않은 가입·로그인을 성공으로 돌려주지 않는다.
// - 서버 message·본문 원문은 읽지 않는다. 비밀번호·토큰은 로그에 남기지 않는다.
// - 응답 본문 필드명(accessToken 위치, 가입·인증 요청 필드)은 계약에 확정되지 않았다(UNKNOWN). 아래 값은 작성자 가정이며 서버 확정 뒤 맞춘다.
import {
  DEVAI_EMAIL_VERIFICATION_LOCK_MS,
  DEVAI_AUTH_LOGOUT_REFRESH_WAIT_MS,
  DEVAI_AUTH_REQUEST_TIMEOUT_MS,
} from '@/constants/devai-auth';
import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';

export interface DevAiAuthPaths {
  signup: string;
  emailVerificationRequest: string;
  emailVerificationConfirm: string;
  login: string;
  refresh: string;
  logout: string;
}

export interface DevAiAuthConfig {
  origin: string | null;
  enabled: boolean;
  paths: DevAiAuthPaths;
  // 테스트나 다른 실행 환경용 주입점. 없으면 호출 시점의 전역 fetch를 쓴다.
  fetchImpl?: typeof fetch;
  // 요청 1건의 상한(밀리초). 넘으면 요청을 끊고 네트워크 오류로 본다. 기본값은 constants/devai-auth.ts의 상수다.
  requestTimeoutMs?: number;
  // logout이 진행 중인 refresh를 기다리는 상한(밀리초). 넘으면 기다리지 않고 logout을 보낸다.
  logoutRefreshWaitMs?: number;
  // 이메일 인증 시도 초과 뒤 임시 제한 시간(밀리초). 기본 15분(Owner 결정).
  emailVerificationLockMs?: number;
}

export type DevAiAuthFailure =
  | 'invalid_input' // 400
  | 'unauthenticated' // 401 (로그인 실패 등)
  | 'forbidden' // 403 (Origin 불일치·CSRF 등)
  | 'not_granted' // 403 + DEV_AI_NOT_GRANTED
  | 'conflict' // 409 (가입 유일성 충돌)
  | 'rate_limited' // 429 (이메일 인증 시도 초과 등, 15분 임시 제한)
  | 'temporarily_unavailable' // 503
  | 'network' // 응답 유실
  | 'malformed' // 성공인데 본문이 계약과 다름
  | 'failed'; // 그 밖 모든 상태

export type DevAiAuthResult =
  { kind: 'ok' } | { kind: 'unavailable' } | { kind: 'error'; reason: DevAiAuthFailure };

export type DevAiAuthStatus = 'signed_out' | 'signed_in';

export interface SignupInput {
  loginId: string;
  email: string;
  password: string;
}

export interface LoginInput {
  loginId: string;
  password: string;
}

export interface EmailVerificationConfirmInput {
  email: string;
  // 인증 코드 또는 링크 토큰. 방식은 미확정(UNKNOWN)이라 불투명 문자열로만 다룬다.
  code: string;
}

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

async function classify(res: Response): Promise<DevAiAuthFailure> {
  if (res.status === 400) return 'invalid_input';
  if (res.status === 401) return 'unauthenticated';
  if (res.status === 403) {
    const body = (await readJson(res)) as { error?: unknown; code?: unknown } | null;
    const code = body?.code ?? body?.error;
    return code === 'DEV_AI_NOT_GRANTED' ? 'not_granted' : 'forbidden';
  }
  if (res.status === 409) return 'conflict';
  // 시도 초과 응답 형식은 인증 API Writer가 정한다(UNKNOWN). 지금은 429를 제한으로 본다.
  if (res.status === 429) return 'rate_limited';
  if (res.status === 503) return 'temporarily_unavailable';
  return 'failed';
}

export function createDevAiAuthClient(config: DevAiAuthConfig) {
  // 승인 Origin과 정확히 같고 스위치가 ON일 때만 요청 주소가 생긴다.
  const base = config.enabled ? parseApprovedApiOrigin(config.origin) : null;

  // Access 토큰의 유일한 보관 위치.
  let accessToken: string | null = null;
  let refreshing: Promise<boolean> | null = null;
  // 세대 카운터. login 성공·logout 때마다 올린다. 늦게 도착한 refresh 결과가 그 뒤의 상태를 덮어쓰지 못하게 한다.
  let epoch = 0;
  const listeners = new Set<(status: DevAiAuthStatus) => void>();

  function status(): DevAiAuthStatus {
    return accessToken === null ? 'signed_out' : 'signed_in';
  }

  function setAccess(value: string | null): void {
    const before = status();
    accessToken = value;
    if (before !== status()) listeners.forEach((listener) => listener(status()));
  }

  // 네트워크 오류는 null이다.
  async function send(
    path: string,
    init: { body?: unknown; credentials: 'include' | 'omit'; bearer?: string | null },
  ): Promise<Response | null> {
    if (!base) return null;
    const doFetch = config.fetchImpl ?? globalThis.fetch;
    const headers: Record<string, string> = { Accept: 'application/json' };
    // 서버 consumes=application/json(415 방지). 본문이 없는 POST(refresh·logout)도 {}와 JSON 헤더를 보낸다.
    headers['Content-Type'] = 'application/json';
    if (init.bearer) headers.Authorization = `Bearer ${init.bearer}`;
    try {
      return await doFetch(`${base}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(init.body === undefined ? {} : init.body),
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
    return { kind: 'error', reason: await classify(res) };
  }

  // 이메일 인증 임시 제한(메모리, 새로고침하면 사라진다. 서버 제한이 정본이고 이 값은 우회 UI를 막는 보조다).
  const lockedUntil = new Map<string, number>();
  const emailKey = (email: string): string => email.trim().toLowerCase();
  const isLocked = (email: string): boolean => (lockedUntil.get(emailKey(email)) ?? 0) > Date.now();
  function noteLimit(email: string, result: DevAiAuthResult): DevAiAuthResult {
    if (result.kind === 'error' && result.reason === 'rate_limited') {
      lockedUntil.set(
        emailKey(email),
        Date.now() + (config.emailVerificationLockMs ?? DEVAI_EMAIL_VERIFICATION_LOCK_MS),
      );
    }
    return result;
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
    const promise: Promise<boolean> = (async () => {
      const res = await requestRefresh();
      let token: string | null = null;
      if (res && res.status >= 200 && res.status < 300)
        token = readAccessToken(await readJson(res));
      if (epoch !== startedEpoch) return false;
      if (token !== null) {
        setAccess(token);
        return true;
      }
      setAccess(null);
      return false;
    })().finally(() => {
      if (refreshing === promise) refreshing = null;
    });
    refreshing = promise;
    return promise;
  }

  return {
    isAvailable: (): boolean => base !== null,
    // 401 복구 지점. refresh를 1회(동시 호출은 묶음) 하고, 실패하면 로그아웃 상태로 돌린다. 성공 여부만 돌려준다.
    // 이미 로그아웃 상태(Access 없음)면 refresh를 시작하지 않는다. 로그아웃 뒤 늦게 온 401이 로그인 상태를 되살리지 못하게 한다.
    refreshSession: (): Promise<boolean> =>
      base === null || accessToken === null ? Promise.resolve(false) : refreshOnce(),
    getStatus: status,
    // 보호된 요청의 Bearer 공급 지점. consent 흐름이 이 값을 읽는다. 로그아웃 상태면 null이다.
    getAccessToken: (): string | null => accessToken,
    // 상태 변화(로그인·로그아웃·refresh 실패)를 알린다. 해제 함수를 돌려준다.
    subscribe(listener: (status: DevAiAuthStatus) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    signup: (input: SignupInput) =>
      postPlain(config.paths.signup, {
        loginId: input.loginId,
        email: input.email,
        password: input.password,
      }),

    // 인증 코드 재발급. 확인 시도 초과로 임시 제한 중이면 요청을 보내지 않아 재발급으로 제한을 우회하지 못한다.
    requestEmailVerification: async (email: string) => {
      if (isLocked(email)) return { kind: 'error', reason: 'rate_limited' } as const;
      return noteLimit(email, await postPlain(config.paths.emailVerificationRequest, { email }));
    },

    confirmEmailVerification: async (input: EmailVerificationConfirmInput) => {
      if (isLocked(input.email)) return { kind: 'error', reason: 'rate_limited' } as const;
      return noteLimit(
        input.email,
        await postPlain(config.paths.emailVerificationConfirm, {
          email: input.email,
          code: input.code,
        }),
      );
    },

    // 임시 제한이 풀리는 시각(밀리초). 제한 중이 아니면 null. 화면의 "15분 뒤 다시 시도" 안내에 쓴다.
    verificationLockedUntil: (email: string): number | null => {
      const until = lockedUntil.get(emailKey(email));
      return until !== undefined && until > Date.now() ? until : null;
    },

    async login(input: LoginInput): Promise<DevAiAuthResult> {
      if (!base) return { kind: 'unavailable' };
      const res = await send(config.paths.login, {
        body: { loginId: input.loginId, password: input.password },
        credentials: 'include',
      });
      if (!res) return { kind: 'error', reason: 'network' };
      if (res.status < 200 || res.status >= 300) {
        return { kind: 'error', reason: await classify(res) };
      }
      const token = readAccessToken(await readJson(res));
      if (token === null) return { kind: 'error', reason: 'malformed' };
      epoch += 1;
      setAccess(token);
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
      return { kind: 'error', reason: await classify(res) };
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
