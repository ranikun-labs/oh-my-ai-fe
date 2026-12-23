// 가입 화면 → 이메일 인증 화면으로 넘기는 첫 인증번호 요청 결과(RPL-446).
// 넘기는 값은 결과 종류(accepted·failed), 요청 시각, 요청 과다였는지와 기다릴 시간뿐이다. 계정 식별값 loginId는 별도 필드로 넘기고,
// 비밀번호·이메일·인증 코드는 넘기지 않는다.
// accepted는 서버 202 '접수'다. 메일이 실제로 나갔다는 뜻이 아니다.

import { DEVAI_LOGIN_ID_PATTERN } from '@/constants/devai-auth';
import { isRetryAfter } from '@/lib/beta-api/rate-limit';

// 로그인 실패 안내의 인증 링크가 넘기는 라우터 state. 아이디 형식인 값만 넘긴다. 이메일 등 다른 입력은 방문 기록에 남기지 않는다.
export function verifyLinkState(input: string): { loginId: string } | undefined {
  const loginId = input.trim();
  return DEVAI_LOGIN_ID_PATTERN.test(loginId) ? { loginId } : undefined;
}

export interface InitialVerificationSend {
  outcome: 'accepted' | 'failed';
  // 응답을 받은 시각(ms). 재발송 대기 기준으로 쓴다.
  at: number;
  // 요청 과다(429)로 거절됐을 때만 있다. retryAfter는 at부터 기다릴 초이고, 서버가 알려 준 때만 있다.
  limited?: true;
  retryAfter?: number;
}

// 라우터 state에서 첫 요청 결과만 꺼낸다. 형식이 맞지 않으면 없는 것으로 본다(보냈다고 말하지 않는다).
// 유한하지 않은 시각과 현재보다 미래인 시각은 버린다. 그래야 재발송 잠금이 서버 대기(60초)를 넘지 못한다.
export function readInitialVerificationSend(
  state: unknown,
  nowMs: number,
): InitialVerificationSend | null {
  if (typeof state !== 'object' || state === null) return null;
  const raw = (state as { initialSend?: unknown }).initialSend;
  if (typeof raw !== 'object' || raw === null) return null;
  const { outcome, at, limited, retryAfter } = raw as Record<string, unknown>;
  if (outcome !== 'accepted' && outcome !== 'failed') return null;
  if (typeof at !== 'number' || !Number.isFinite(at) || at > nowMs) return null;
  if (outcome !== 'failed' || limited !== true) return { outcome, at };
  return { outcome, at, limited, ...(isRetryAfter(retryAfter) ? { retryAfter } : {}) };
}
