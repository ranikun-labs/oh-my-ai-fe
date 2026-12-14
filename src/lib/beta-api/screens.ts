// 수락 성공 뒤 다음 단계(Identity 가입)와 실패 안내 문구. 주소가 null이면 '준비 중'이다.
export type AcceptedView = { kind: 'go'; href: string } | { kind: 'preparing' };

export function acceptedView(identitySignupHref: string | null): AcceptedView {
  return identitySignupHref ? { kind: 'go', href: identitySignupHref } : { kind: 'preparing' };
}

// 실패는 상태 코드별 안내 문구만 쓴다. 이미 사용된 토큰을 따로 구분하지 않는다.
export function acceptFailureCopy(status: number): string {
  switch (status) {
    case 404:
      return '지금은 초대를 받을 수 없어요. 준비되면 다시 안내할게요.';
    case 403:
      return '이 화면에서는 요청할 수 없어요. 초대 메일의 링크로 다시 열어 주세요.';
    case 405:
    case 413:
    case 415:
      return '요청을 처리할 수 없어요.';
    default:
      return '링크를 쓸 수 없어요. 문의 채널로 알려 주세요.';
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
