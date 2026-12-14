// 공개 안내(문의처·발송 목적·개인정보 고지)의 단일 원본. 화면 컴포넌트에 값을 직접 쓰지 않는다.
// 값이 확정되지 않은 항목은 null이다. null이면 화면에 '준비 중'으로 표시하고, 추정 값을 넣지 않는다.

// 공개 문의처(Owner 확정, RPL-519). 개인 이메일은 쓰지 않는다.
export const CONTACT_URL = 'https://github.com/ranikun-labs' as const;

export const MAIL_PURPOSE_TEXT =
  '신청자에게만 초대·가입 안내 메일을 보내요. 마케팅 메일은 보내지 않아요. 신청하면 이 안내 메일 수신에 동의하는 것으로 봐요.';

export const PRIVACY_NOTICE = {
  // 신청 양식(BetaApplyPage)의 입력 항목 기준. 항목이 바뀌면 여기와 양식을 함께 고친다.
  collectedItems: '이메일, 이름, 사용 목적',
  purpose: '초대·가입 안내 메일 발송',
  // Owner 확정 필요. 확정 전까지 null.
  retentionPeriod: null as string | null,
  deletionRequestChannel: CONTACT_URL,
} as const;
