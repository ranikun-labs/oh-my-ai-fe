// OAuth 동의 API 클라이언트. 발효 계약(#114)의 확인 API와, 미병합(#101 Draft)인 토큰 발급 API를 감싼다.
// 대상 URL이 null이거나 https 절대 주소가 아니면 fetch를 부르지 않는다(기능 OFF 유지).
// FE는 승인·권한·성공을 스스로 판단하지 않는다. 서버가 200과 형식이 맞는 nonce를 줬다는 사실만 'confirmed'로 전한다.
// 동의 토큰은 호출자의 메모리에서만 다룬다. URL·storage·로그에 남기지 않고, 같은 요청을 다시 보내지 않는다.
import { parseHttpsHref } from '@/lib/beta-api/origin';
import { readRetryAfter } from '@/lib/beta-api/rate-limit';

export interface ConsentTargets {
  // 동의 확인 API의 전체 주소. 미정이면 null.
  confirmUrl: string | null;
  // 토큰 발급 API의 전체 주소(#101 Draft, 미병합, 발효 계약에 경로 없음). 미정이면 null.
  tokenUrl: string | null;
  // 연결 확인 코드의 요청·확인 주소. 없으면 그 단계를 열지 않는다.
  codeRequestUrl?: string | null;
  codeConfirmUrl?: string | null;
}

export interface ConsentRequestRef {
  clientId: string;
  interactionUid: string;
  // 정규 scope(계약 §10.2 #116 G4·G2·G5, 미발효). 값이 있을 때만 발급·확정 본문에 넣는다. 인증 연결이 켜진 경로에서만 채워진다.
  scope?: string;
}

export interface ConsentConfirmInput extends ConsentRequestRef {
  bindingHash: string;
  consentToken: string;
  // 토큰을 발급받을 때 쓴 Bearer. confirm 직전 getBearer() 값과 같을 때만 보낸다(R1 M-02).
  // 메모리에서 비교에만 쓰고 저장·로그·화면에 내지 않는다.
  issuedWith: string;
}

// Bearer 획득 경로는 FE에 아직 없다. 호출자가 주입하며, 값이 없으면 요청을 만들지 않는다.
export type BearerProvider = () => string | null | Promise<string | null>;

export type ConsentFailure =
  | 'invalid_request' // 400 INVALID_REQUEST
  | 'unauthenticated' // 401 UNAUTHENTICATED (Bearer 없음·만료)
  | 'not_granted' // DEV_AI_NOT_GRANTED
  | 'csrf_invalid' // CSRF_INVALID·410 EXPIRED (만료·재사용·불일치 포함, 구분하지 않음)
  | 'approval_pending' // APPROVAL_PENDING
  | 'recent_login_required' // 403 RECENT_LOGIN_REQUIRED (이 연결 요청에서 최근에 한 로그인이 아님)
  | 'connect_confirmation_required' // 위와 같은 403에 reason이 함께 온 경우(이메일 코드 확인이 필요한 로그인 방법)
  | 'connect_restart_required' // 409 CONNECT_RESTART_REQUIRED
  | 'code_invalid' // 403 CODE_INVALID (연결 확인 코드. 틀림·만료·사용됨을 구분하지 않는다)
  | 'code_limited' // 429 CODE_LIMITED (이 이메일의 코드 발송·확인 상한)
  | 'rate_limited' // 그 밖의 429 (접속 주소별 요청 과다)
  | 'server_busy' // 503
  | 'failed' // 500 GENERAL_FAILURE 및 알 수 없는 응답
  | 'lost'; // 응답 유실(네트워크 오류)

export interface ConsentError {
  kind: 'error';
  reason: ConsentFailure;
  // rate_limited이고 서버가 알려 준 때만 있다(초).
  retryAfter?: number;
}

export type ConfirmResult =
  // nonce는 1회용 비밀이다. 호출자는 최상위 이동에만 쓰고 저장·로그·화면에 내지 않는다.
  { kind: 'confirmed'; nonce: string; expiresAt: number } | { kind: 'unavailable' } | ConsentError;

export type ConnectCodeResult =
  // 메일을 보냈다. 주소는 서버가 가린 값이다.
  | { kind: 'sent'; maskedEmail: string; expiresIn: number; resendAfter: number }
  // 이 연결 요청의 확인이 끝났다. 허용한 것은 아니다.
  | { kind: 'verified' }
  | { kind: 'unavailable' }
  | ConsentError;

export type TokenResult =
  | {
      kind: 'issued';
      consentToken: string;
      expiresIn: number;
      issuedWith: string;
      // G4 응답의 client(계약 §10.2 #116 G4). 형식이 맞을 때만 채운다. 화면 표시는 이 값만 쓴다(G5).
      client?: { name: string; scopes: string };
    }
  | { kind: 'unavailable' }
  | ConsentError;

// G4 응답의 client {name, scopes}. 둘 다 비어 있지 않은 문자열일 때만 돌려준다(아니면 빈 객체).
function readClient(body: unknown): { client?: { name: string; scopes: string } } {
  const client = (body as { client?: { name?: unknown; scopes?: unknown } } | null)?.client;
  if (
    typeof client?.name === 'string' &&
    client.name !== '' &&
    typeof client.scopes === 'string' &&
    client.scopes !== ''
  ) {
    return { client: { name: client.name, scopes: client.scopes } };
  }
  return {};
}

// 같은 요청을 다시 보내면 안 되고, 동의 화면에 다시 들어가 새 토큰을 받아야 하는 실패.
export function needsReentry(reason: ConsentFailure): boolean {
  return (
    reason === 'csrf_invalid' ||
    reason === 'failed' ||
    reason === 'lost' ||
    reason === 'unauthenticated'
  );
}

// 이 화면에서 다시 준비해도 결과가 바뀌지 않는 실패. '다시 준비하기'를 보이지 않는다.
export function isLoginProofFailure(reason: ConsentFailure): boolean {
  return (
    reason === 'recent_login_required' ||
    reason === 'connect_confirmation_required' ||
    reason === 'connect_restart_required'
  );
}

const NONCE = /^[A-Za-z0-9_-]{43}$/;

const CODE_MAP: Record<string, ConsentFailure> = {
  INVALID_REQUEST: 'invalid_request',
  UNAUTHENTICATED: 'unauthenticated',
  DEV_AI_NOT_GRANTED: 'not_granted',
  CSRF_INVALID: 'csrf_invalid',
  // 발효 계약(#114)의 만료는 410 EXPIRED, #101 구현은 403 CSRF_INVALID다. 둘 다 같은 재진입 경로로 처리하고 구분하지 않는다.
  EXPIRED: 'csrf_invalid',
  APPROVAL_PENDING: 'approval_pending',
  RECENT_LOGIN_REQUIRED: 'recent_login_required',
  CONNECT_RESTART_REQUIRED: 'connect_restart_required',
  CODE_INVALID: 'code_invalid',
  CODE_LIMITED: 'code_limited',
  GENERAL_FAILURE: 'failed',
};

// 오류 본문은 {"error":"<코드>"} 형태만 읽는다(#114 계약, #101 구현 확인).
function readErrorCode(body: unknown): string | null {
  if (typeof body !== 'object' || body === null) return null;
  const e = (body as { error?: unknown }).error;
  return typeof e === 'string' ? e : null;
}

// HTTP 상태가 본문 코드보다 우선한다. 401·410·500·503은 본문이 무엇을 말해도 상태 기준으로 처리한다(R1 M-01).
// 그 밖의 상태(400·403·409 등)만 본문 코드를 보며, 조회는 자기 속성만 허용해 상속 속성 이름에 걸리지 않는다.
function classify(status: number, body: unknown): ConsentFailure {
  if (status === 401) return 'unauthenticated';
  if (status === 410) return 'csrf_invalid';
  if (status === 503) return 'server_busy';
  if (status >= 500) return 'failed';
  const code = readErrorCode(body);
  if (
    code === 'RECENT_LOGIN_REQUIRED' &&
    (body as { reason?: unknown }).reason === 'connect_confirmation_required'
  )
    return 'connect_confirmation_required';
  if (code !== null && Object.hasOwn(CODE_MAP, code)) return CODE_MAP[code]!;
  if (status === 400) return 'invalid_request';
  if (status === 429) return 'rate_limited';
  return 'failed';
}

function errorOf(res: {
  status: number;
  body: unknown;
  retry: { retryAfter?: number };
}): ConsentError {
  const reason = classify(res.status, res.body);
  return { kind: 'error', reason, ...(reason === 'rate_limited' ? res.retry : {}) };
}

export interface ConsentApiConfig {
  targets: ConsentTargets;
  getBearer: BearerProvider;
  // 테스트나 다른 실행 환경용 주입점. 없으면 호출 시점의 전역 fetch를 쓴다.
  fetchImpl?: typeof fetch;
}

export function createConsentApi(config: ConsentApiConfig) {
  const confirmUrl = parseHttpsHref(config.targets.confirmUrl);
  const tokenUrl = parseHttpsHref(config.targets.tokenUrl);
  const codeRequestUrl = parseHttpsHref(config.targets.codeRequestUrl ?? null);
  const codeConfirmUrl = parseHttpsHref(config.targets.codeConfirmUrl ?? null);

  // 응답 유실·네트워크 오류는 'lost'. 재시도는 하지 않는다.
  async function post(
    url: string,
    bearer: string,
    body: unknown,
  ): Promise<{ status: number; body: unknown; retry: { retryAfter?: number } } | 'lost'> {
    const doFetch = config.fetchImpl ?? globalThis.fetch;
    try {
      const res = await doFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify(body),
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
      });
      let parsed: unknown = null;
      try {
        parsed = await res.json();
      } catch {
        parsed = null;
      }
      return { status: res.status, body: parsed, retry: readRetryAfter(res) };
    } catch {
      return 'lost';
    }
  }

  async function bearerOrNull(): Promise<string | null> {
    try {
      const value = await config.getBearer();
      return value ? value : null;
    } catch {
      return null;
    }
  }

  // 연결 확인 코드의 요청과 확인. 자동으로 다시 보내지 않는다. 형식이 맞지 않는 200은 성공으로 보지 않는다.
  async function connectCode(url: string | null, body: object): Promise<ConnectCodeResult> {
    if (!url) return { kind: 'unavailable' };
    const bearer = await bearerOrNull();
    if (!bearer) return { kind: 'error', reason: 'unauthenticated' };
    const res = await post(url, bearer, body);
    if (res === 'lost') return { kind: 'error', reason: 'lost' };
    if (res.status !== 200) return errorOf(res);
    const b = res.body as Record<string, unknown> | null;
    if (b?.verified === true) return { kind: 'verified' };
    if (
      url === codeRequestUrl &&
      typeof b?.maskedEmail === 'string' &&
      b.maskedEmail !== '' &&
      typeof b.expiresIn === 'number' &&
      typeof b.resendAfter === 'number'
    )
      return {
        kind: 'sent',
        maskedEmail: b.maskedEmail,
        expiresIn: b.expiresIn,
        resendAfter: b.resendAfter,
      };
    return { kind: 'error', reason: 'failed' };
  }

  return {
    requestConnectCode: ({ clientId, interactionUid }: ConsentRequestRef) =>
      connectCode(codeRequestUrl, { clientId, interactionUid }),
    confirmConnectCode: ({ clientId, interactionUid }: ConsentRequestRef, code: string) =>
      connectCode(codeConfirmUrl, { clientId, interactionUid, code }),

    isConfirmAvailable(): boolean {
      return confirmUrl !== null;
    },
    isTokenAvailable(): boolean {
      return tokenUrl !== null;
    },

    // 1회용 동의 토큰 발급(#101 Draft). 응답 형식이 맞지 않으면 토큰을 만들어 내지 않고 실패로 본다.
    async issueToken(ref: ConsentRequestRef): Promise<TokenResult> {
      if (!tokenUrl) return { kind: 'unavailable' };
      const bearer = await bearerOrNull();
      if (!bearer) return { kind: 'error', reason: 'unauthenticated' };
      const res = await post(tokenUrl, bearer, {
        clientId: ref.clientId,
        interactionUid: ref.interactionUid,
        ...(ref.scope !== undefined ? { scope: ref.scope } : {}),
      });
      if (res === 'lost') return { kind: 'error', reason: 'lost' };
      if (res.status === 200) {
        const b = res.body as { consentToken?: unknown; expiresIn?: unknown } | null;
        // 토큰이 비었거나 expiresIn이 유한한 양수가 아니면 정상 발급으로 보지 않는다(R1 m-02).
        if (
          typeof b?.consentToken === 'string' &&
          b.consentToken !== '' &&
          typeof b.expiresIn === 'number' &&
          Number.isFinite(b.expiresIn) &&
          b.expiresIn > 0
        ) {
          return {
            kind: 'issued',
            consentToken: b.consentToken,
            expiresIn: b.expiresIn,
            issuedWith: bearer,
            ...readClient(res.body),
          };
        }
        return { kind: 'error', reason: 'failed' };
      }
      return errorOf(res);
    },

    // 화면이 쓰는 단일 경로. 발급 -> 확인을 한 번만 진행하고, 토큰은 이 함수 밖으로 나가지 않는다.
    async allow(ref: ConsentRequestRef, bindingHash: string): Promise<ConfirmResult> {
      // 주소가 하나라도 없으면 발급도 보내지 않는다(요청 0회).
      if (!confirmUrl || !tokenUrl) return { kind: 'unavailable' };
      const issued = await this.issueToken(ref);
      if (issued.kind !== 'issued') return issued;
      return this.confirm({
        ...ref,
        bindingHash,
        consentToken: issued.consentToken,
        issuedWith: issued.issuedWith,
      });
    },

    // 동의 확인(#114). 한 토큰으로 한 번만 보낸다. 어떤 실패도 자동으로 다시 보내지 않는다.
    async confirm(input: ConsentConfirmInput): Promise<ConfirmResult> {
      if (!confirmUrl) return { kind: 'unavailable' };
      const bearer = await bearerOrNull();
      // 발급 때와 인증 컨텍스트가 달라졌으면 기존 토큰으로 보내지 않고 재진입하게 한다(R1 M-02).
      if (!bearer || bearer !== input.issuedWith) {
        return { kind: 'error', reason: 'unauthenticated' };
      }
      const res = await post(confirmUrl, bearer, {
        clientId: input.clientId,
        interactionUid: input.interactionUid,
        bindingHash: input.bindingHash,
        consentToken: input.consentToken,
        ...(input.scope !== undefined ? { scope: input.scope } : {}),
      });
      if (res === 'lost') return { kind: 'error', reason: 'lost' };
      if (res.status === 200) {
        // nonce(base64url 32바이트)와 expiresAt(양의 정수)이 형식에 맞지 않으면 성공으로 보지 않는다.
        const b = res.body as { nonce?: unknown; expiresAt?: unknown } | null;
        if (
          typeof b?.nonce === 'string' &&
          NONCE.test(b.nonce) &&
          typeof b.expiresAt === 'number' &&
          Number.isSafeInteger(b.expiresAt) &&
          b.expiresAt > 0
        ) {
          return { kind: 'confirmed', nonce: b.nonce, expiresAt: b.expiresAt };
        }
        return { kind: 'error', reason: 'failed' };
      }
      if (res.status >= 200 && res.status < 300) return { kind: 'error', reason: 'failed' };
      return errorOf(res);
    },
  };
}

export type ConsentApi = ReturnType<typeof createConsentApi>;
