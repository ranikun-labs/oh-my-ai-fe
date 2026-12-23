// 로그인·401 복구·로그아웃의 플래그 분기 한 곳. 플래그가 꺼져 있으면 이 모듈의 함수는 쓰이지 않고 기존 경로(login.ts·session.ts)가 그대로 동작한다.
// 켜져 있으면 Dev AI 인증 클라이언트(메모리 Access, refresh 쿠키)를 쓴다.
import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';
import { clearAccessToken } from '@/lib/beta-api/session';
import type { LoginFailure, LoginInput, LoginResult } from '@/lib/beta-api/login';
import { devAiAuth } from '@/lib/devai-auth';
import type { DevAiAuthFailure } from '@/lib/devai-auth/client';

// 로그인 화면의 제출 대상 표식. 실제 주소가 아니다(요청 주소는 클라이언트가 설정에서 만든다). 켜져 있고 호출 가능할 때만 값이 있다.
export const DEVAI_LOGIN_TARGET: string | null =
  DEVAI_AUTH_ENABLED && devAiAuth.isAvailable() ? 'devai-auth:login' : null;

const REASON: Record<DevAiAuthFailure, LoginFailure> = {
  invalid_input: 'invalid_input',
  // 가입·재설정·Google 가입 확인에서만 오는 응답이다.
  consent_required: 'failed',
  terms_changed: 'failed',
  code_invalid: 'failed',
  expired: 'failed',
  email_in_use: 'failed',
  unauthenticated: 'bad_credentials',
  forbidden: 'failed',
  // 로그인 실패 안내는 하나다. 예전 서버의 403 응답도 401과 같게 다룬다(서버·웹 배포 순서와 무관).
  not_granted: 'bad_credentials',
  rate_limited: 'rate_limited',
  temporarily_unavailable: 'failed',
  network: 'network',
  malformed: 'malformed',
  failed: 'failed',
};

// interactionUid는 Claude 연결 요청에서 온 로그인일 때만 넘긴다.
export async function loginViaDevAi(
  input: LoginInput,
  interactionUid?: string,
): Promise<LoginResult> {
  const result = await devAiAuth.login({
    loginId: input.userId,
    password: input.password,
    ...(interactionUid !== undefined ? { interactionUid } : {}),
  });
  if (result.kind === 'unavailable') return { kind: 'unavailable' };
  if (result.kind === 'error') return { ...result, reason: REASON[result.reason] };
  // Access는 클라이언트 메모리에 있다. 호출자는 토큰 값을 받지 않는다.
  return { kind: 'ok', accessToken: '' };
}

// 동의 호출이 401을 받았을 때의 복구. 꺼짐: 기존처럼 토큰을 버리고 로그인으로 보낸다. 켜짐: refresh 1회, 인증이 거부되면 로그아웃 상태.
// 요청 과다·서버 장애·응답 유실이면 로그인 상태를 그대로 두고 그 이유를 준다. 호출자는 저절로 다시 부르지 않는다.
export async function recoverFromUnauthenticated(): Promise<
  'refreshed' | 'signed_out' | { reason: 'rate_limited' | 'server_busy'; retryAfter?: number }
> {
  if (!DEVAI_AUTH_ENABLED) {
    clearAccessToken();
    return 'signed_out';
  }
  if (await devAiAuth.refreshSession()) return 'refreshed';
  const issue = devAiAuth.getRefreshIssue();
  if (issue === null) return 'signed_out';
  return issue.reason === 'rate_limited'
    ? { reason: 'rate_limited', retryAfter: issue.retryAfter }
    : { reason: 'server_busy' };
}

// 동의 화면이 거절된 로그인을 버릴 때 쓴다. 켜짐: 서버 로그아웃과 로컬 Access 폐기. 꺼짐: 기존 보관소만 비운다.
// 이용자가 누르는 로그아웃은 결과를 알려야 하므로 signed-in.ts의 logOut을 쓴다.
export async function signOut(): Promise<void> {
  if (DEVAI_AUTH_ENABLED) await devAiAuth.logout();
  clearAccessToken();
}
