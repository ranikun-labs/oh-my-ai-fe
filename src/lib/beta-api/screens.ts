import { parseHttpsHref } from '@/lib/beta-api/origin';

// 수락 성공 뒤 다음 단계(Identity 가입). 주소는 https 절대 URL만 받는다(NOTE). 아니면 '준비 중'이다.
export type AcceptedView = { kind: 'go'; href: string } | { kind: 'preparing' };

export function acceptedView(identitySignupHref: string | null): AcceptedView {
  const href = parseHttpsHref(identitySignupHref);
  return href ? { kind: 'go', href } : { kind: 'preparing' };
}

// m5: 초대 수락의 모든 4xx 실패는 '무효' 문구 하나로 보여 준다. 상태 코드별로 나누지 않는다.
export const INVITE_INVALID_COPY = '이 링크는 무효예요. 문의 채널로 알려 주세요.';

export function acceptFailureCopy(): string {
  return INVITE_INVALID_COPY;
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
