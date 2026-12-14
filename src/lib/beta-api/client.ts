// Beta 공개 API 클라이언트. 주소는 생성 시 인자로 받는다(전역 상수를 읽지 않는다).
// 주소가 null이거나 기능 스위치가 OFF면 fetch를 한 번도 부르지 않고 'unavailable'을 돌려준다.
// 경로는 통합 Spec의 확정 경로다. 해제 경로와 서버 간 인증(D-2)은 아직 정해지지 않아 여기 없다.

export const BETA_API_PATHS = {
  apply: '/beta/apply',
  inviteAccept: '/beta/invite/accept',
  signupState: '/beta/signup/state',
} as const;

// 가입 상태 5개 값. 서로 합치지 않는다(Foundation 3.11.6 정본).
export const SIGNUP_STATES = [
  'none',
  'not_started',
  'in_progress',
  'completed',
  'unknown',
] as const;
export type SignupState = (typeof SIGNUP_STATES)[number];

export type ApplyResult =
  { kind: 'received' } | { kind: 'input_error' } | { kind: 'retryable' } | { kind: 'unavailable' };

// 초대 수락 실패는 모두 'invalid' 하나다. 이미 사용된 토큰을 따로 구분하지 않는다.
export type AcceptResult =
  { kind: 'accepted' } | { kind: 'invalid' } | { kind: 'retryable' } | { kind: 'unavailable' };

export type SignupStateResult =
  | { kind: 'state'; state: SignupState }
  | { kind: 'invalid' }
  | { kind: 'retryable' }
  | { kind: 'unavailable' };

export interface BetaApiConfig {
  betaApiOrigin: string | null;
  enabled: boolean;
  // 테스트나 다른 실행 환경용 주입점. 없으면 호출 시점의 전역 fetch를 쓴다.
  fetchImpl?: typeof fetch;
}

export interface ApplyInput {
  email: string;
  name: string;
  introduction: string;
  consent: boolean;
}

function isHttpsOrigin(value: string | null): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function createBetaApiClient(config: BetaApiConfig) {
  const base = config.enabled && isHttpsOrigin(config.betaApiOrigin) ? config.betaApiOrigin : null;

  // 네트워크 오류나 응답 없음은 null이다. 호출자는 null을 재시도 안내로 처리한다.
  async function post(path: string, body?: unknown): Promise<Response | null> {
    if (!base) return null;
    const doFetch = config.fetchImpl ?? globalThis.fetch;
    try {
      return await doFetch(`${base}${path}`, {
        method: 'POST',
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'include',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
      });
    } catch {
      return null;
    }
  }

  async function readJson(res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  return {
    // 신청 제출. 동의가 없으면 요청을 만들지 않는다. 성공은 서버가 received를 돌려줄 때만 표시한다.
    async submitApply(input: ApplyInput): Promise<ApplyResult> {
      if (!base) return { kind: 'unavailable' };
      if (!input.consent) return { kind: 'input_error' };
      const res = await post(BETA_API_PATHS.apply, {
        email: input.email,
        name: input.name,
        introduction: input.introduction,
      });
      if (!res) return { kind: 'retryable' };
      if (res.status === 200) {
        const body = await readJson(res);
        return (body as { status?: unknown } | null)?.status === 'received'
          ? { kind: 'received' }
          : { kind: 'retryable' };
      }
      if (res.status >= 400 && res.status < 500) return { kind: 'input_error' };
      return { kind: 'retryable' };
    },

    // 초대 수락. 토큰은 본문으로만 보내고 URL에는 넣지 않는다.
    async acceptInvite(token: string): Promise<AcceptResult> {
      if (!base) return { kind: 'unavailable' };
      if (!token) return { kind: 'invalid' };
      const res = await post(BETA_API_PATHS.inviteAccept, { token });
      if (!res) return { kind: 'retryable' };
      if (res.status === 200) {
        const body = await readJson(res);
        return (body as { status?: unknown } | null)?.status === 'accepted'
          ? { kind: 'accepted' }
          : { kind: 'retryable' };
      }
      if (res.status >= 400 && res.status < 500) return { kind: 'invalid' };
      return { kind: 'retryable' };
    },

    // 가입 상태 조회. 쿠키만 쓰고 토큰은 보내지 않는다. 응답 필드명 `state`는 연결 PR에서 계약으로 확정한다.
    async getSignupState(): Promise<SignupStateResult> {
      if (!base) return { kind: 'unavailable' };
      const res = await post(BETA_API_PATHS.signupState);
      if (!res) return { kind: 'retryable' };
      if (res.status === 200) {
        const body = (await readJson(res)) as { state?: unknown } | null;
        const state = SIGNUP_STATES.find((s) => s === body?.state);
        return state ? { kind: 'state', state } : { kind: 'invalid' };
      }
      if (res.status >= 400 && res.status < 500) return { kind: 'invalid' };
      return { kind: 'retryable' };
    },
  };
}

export type BetaApiClient = ReturnType<typeof createBetaApiClient>;
