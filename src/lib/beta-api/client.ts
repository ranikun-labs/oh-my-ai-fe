// Beta 공개 API 클라이언트. 주소는 생성 시 인자로 받고 형식을 검증한다.
// 주소가 null이거나 형식이 틀리거나 기능 스위치가 OFF면 fetch를 한 번도 부르지 않고 'unavailable'을 돌려준다.
// getSignupState는 서버 간 호출 API라 FE에서 부르지 않는다(Foundation 정본 §3.11.6, 외부에 열지 않음).
import { BETA_API_FIXED_PATHS } from '@/constants/beta-api';
import { parseApprovedApiOrigin } from '@/lib/beta-api/origin';

export const BETA_API_PATHS = {
  apply: '/beta/apply',
  inviteConfirm: BETA_API_FIXED_PATHS.inviteConfirm,
  inviteAccept: BETA_API_FIXED_PATHS.inviteAccept,
} as const;

export type ApplyResult =
  { kind: 'received' } | { kind: 'input_error' } | { kind: 'retryable' } | { kind: 'unavailable' };

// 실패는 상태 코드만 가진다. 쿠키·본문 내용은 담지 않는다.
// 이미 사용된 토큰을 성공처럼 따로 보여 주지 않는다. 성공은 200 accepted 하나뿐이다.
// 확인 결과. 만료·무효·이미 소비됨은 구분하지 않고 invalid 하나다(통합 Spec §4).
export type ConfirmResult =
  { kind: 'valid' } | { kind: 'invalid' } | { kind: 'retryable' } | { kind: 'unavailable' };

export type AcceptResult =
  | { kind: 'accepted' }
  | { kind: 'failed'; status: number }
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
  // 만 14세 이상 자기확인. 서버 필드명 ageConfirmed는 BE(#475)와 맞춘다.
  ageConfirmed: boolean;
}

export function createBetaApiClient(config: BetaApiConfig) {
  // 승인 Origin과 정확히 같고 스위치가 ON일 때만 요청 주소가 생긴다(M-02).
  const base = config.enabled ? parseApprovedApiOrigin(config.betaApiOrigin) : null;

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
    // 호출 가능 여부. 주소와 스위치가 모두 준비됐을 때만 true다. 호출자는 기록을 시작하기 전에 이것을 먼저 본다(n-1).
    isAvailable(): boolean {
      return base !== null;
    },

    // 초대 확인. 토큰은 본문 {token}으로만 보낸다. 200 {valid:true|false}만 유효 판단에 쓴다.
    async confirmInvite(token: string): Promise<ConfirmResult> {
      if (!base) return { kind: 'unavailable' };
      if (!token) return { kind: 'invalid' };
      const res = await post(BETA_API_PATHS.inviteConfirm, { token });
      if (!res) return { kind: 'retryable' };
      if (res.status === 200) {
        const body = await readJson(res);
        const valid = (body as { valid?: unknown } | null)?.valid;
        if (valid === true) return { kind: 'valid' };
        if (valid === false) return { kind: 'invalid' };
        return { kind: 'retryable' };
      }
      if (res.status >= 400 && res.status < 500) return { kind: 'invalid' };
      return { kind: 'retryable' };
    },

    // 신청 제출. 동의가 없으면 요청을 만들지 않는다. 성공은 서버가 received를 돌려줄 때만 표시한다.
    async submitApply(input: ApplyInput): Promise<ApplyResult> {
      if (!base) return { kind: 'unavailable' };
      if (!input.consent || !input.ageConfirmed) return { kind: 'input_error' };
      const res = await post(BETA_API_PATHS.apply, {
        email: input.email,
        name: input.name,
        introduction: input.introduction,
        ageConfirmed: input.ageConfirmed,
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

    // 초대 수락. 토큰은 본문으로만 보낸다. 성공 시 티켓은 HttpOnly 쿠키로만 오며, FE는 쿠키를 읽지도 저장하지도 않는다.
    async acceptInvite(token: string): Promise<AcceptResult> {
      if (!base) return { kind: 'unavailable' };
      if (!token) return { kind: 'failed', status: 400 };
      const res = await post(BETA_API_PATHS.inviteAccept, { token });
      if (!res) return { kind: 'retryable' };
      if (res.status === 200) {
        const body = await readJson(res);
        return (body as { status?: unknown } | null)?.status === 'accepted'
          ? { kind: 'accepted' }
          : { kind: 'retryable' };
      }
      if (res.status >= 400 && res.status < 500) return { kind: 'failed', status: res.status };
      return { kind: 'retryable' };
    },
  };
}

export type BetaApiClient = ReturnType<typeof createBetaApiClient>;
