import type { SignupState } from '@/lib/beta-api/client';

// 가입 상태 5개 값을 화면 5종으로 1:1 매핑한다. 서로 합치지 않는다.
export type SignupView =
  | { kind: 'not_found' }
  | { kind: 'continue'; href: string | null }
  | { kind: 'wait' }
  | { kind: 'login' }
  | { kind: 'unknown' };

// authUrl이 null이면 '가입 이동'은 준비 중으로 둔다(Identity 주소는 미정).
export function signupStateView(state: SignupState, authUrl: string | null): SignupView {
  switch (state) {
    case 'none':
      return { kind: 'not_found' };
    case 'not_started':
      return { kind: 'continue', href: authUrl };
    case 'in_progress':
      return { kind: 'wait' };
    case 'completed':
      return { kind: 'login' };
    case 'unknown':
      return { kind: 'unknown' };
  }
}

// 해제 화면 3상태. '완료'는 논리적 폐기가 확인된 경우에만 쓴다(HTTP 200만으로는 완료가 아니다).
export type DisconnectView = 'in_progress' | 'completed' | 'incomplete';

export interface DisconnectOutcome {
  // 네트워크 실패나 응답 없음은 null이다.
  httpStatus: number | null;
  logicalRevocationConfirmed: boolean;
}

export function disconnectView(outcome: DisconnectOutcome): DisconnectView {
  if (outcome.httpStatus === 202) return 'in_progress';
  if (outcome.httpStatus === 200 && outcome.logicalRevocationConfirmed) return 'completed';
  return 'incomplete';
}

// 재시도 규칙: 같은 disconnectKey를 쓰되 해제 시작 경로부터 다시 진행한다.
// 이전 nonce·interaction·쿠키는 재사용하지 않는다. 시작 경로는 호출자가 주입한다.
export function createDisconnectFlow(
  startEntry: (disconnectKey: string) => Promise<DisconnectOutcome>,
) {
  return async (disconnectKey: string): Promise<DisconnectView> => {
    if (!disconnectKey) return 'incomplete';
    const outcome = await startEntry(disconnectKey);
    return disconnectView(outcome);
  };
}
