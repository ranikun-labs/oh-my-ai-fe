// 신청 결과 상태 결정 로직. 화면 컴포넌트와 분리해 함수 단위로 테스트한다.
// 실패 문구는 어떤 실패든 같은 한 가지만 쓴다. 가입 여부·중복 신청 여부를 드러내지 않기 위해서다.

// 접수 후 초대 확인 메일 안내. 신청 결과 화면(/beta/result)과 신청 화면의 received 분기가 같은 문구를 쓴다.
// 모든 신청자에게 자동으로 초대가 간다는 뜻으로 읽히지 않게, 초대는 결정된 경우에만 간다고 쓴다.
export const INVITE_CONFIRM_MAIL_NOTICE =
  '초대가 결정되면 먼저 AWS(Amazon SES)에서 영문 확인 메일이 와요. 24시간 안에 메일 속 링크를 눌러 주세요.';
export const APPLY_RECEIVED_MESSAGE = '접수되었습니다';
export const APPLY_RETRY_MESSAGE = '잠시 후 다시 시도해 주세요.';
// 'unavailable'은 접수가 닫혔다는 뜻이 아니라, 이 화면에서 결과를 보여 줄 수 없다는 뜻이다.
export const APPLY_UNAVAILABLE_MESSAGE =
  '접수가 닫혔다는 뜻이 아니라, 이 화면에서 결과를 보여 줄 수 없다는 뜻이에요.';

// 신청 요청의 결과 분류. 실패 종류는 내부 판단에만 쓰고 화면에는 구분해 보여주지 않는다.
export type ApplySubmitOutcome =
  'accepted' | 'network_error' | 'no_response' | 'forbidden' | 'server_error' | 'other_error';

export type ApplyResultView = 'received' | 'retry' | 'unavailable';

// 응답을 결과 분류로 바꾼다. response가 null이면 응답 없음이다.
export function classifyApplyResponse(
  response: { status: number } | null,
  networkFailed: boolean,
): ApplySubmitOutcome {
  if (networkFailed) return 'network_error';
  if (response === null) return 'no_response';
  if (response.status >= 200 && response.status < 300) return 'accepted';
  if (response.status === 403) return 'forbidden';
  if (response.status >= 500) return 'server_error';
  return 'other_error';
}

// 화면 상태 결정. API가 꺼져 있거나 제출 결과가 없으면 접수 여부를 말하지 않는다(가짜 성공 금지).
// 성공 응답일 때만 접수 문구를 띄우고, 나머지 실패는 모두 재시도 안내로 보낸다.
export function resolveApplyResultView(
  apiEnabled: boolean,
  outcome: ApplySubmitOutcome | null,
): ApplyResultView {
  if (!apiEnabled || outcome === null) return 'unavailable';
  switch (outcome) {
    case 'accepted':
      return 'received';
    case 'network_error':
    case 'no_response':
    case 'forbidden':
    case 'server_error':
    case 'other_error':
      return 'retry';
    default: {
      const exhausted: never = outcome;
      return exhausted;
    }
  }
}

// 결과 제목도 서버가 돌려준 상태(화면 view)에서만 정한다. 접수되지 않았는데 접수 제목을 쓰지 않는다.
export function applyResultTitle(view: ApplyResultView): string {
  switch (view) {
    case 'received':
      return '신청이 접수됐어요';
    case 'retry':
      return '지금은 접수하지 못했어요';
    case 'unavailable':
      return '신청 결과를 이 화면에서 확인할 수 없어요';
  }
}

export function applyResultMessage(view: ApplyResultView): string {
  switch (view) {
    case 'received':
      return APPLY_RECEIVED_MESSAGE;
    case 'retry':
      return APPLY_RETRY_MESSAGE;
    case 'unavailable':
      return APPLY_UNAVAILABLE_MESSAGE;
  }
}
