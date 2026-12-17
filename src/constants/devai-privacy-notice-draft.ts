// Dev AI Open Beta 가입(이메일 인증) 개인정보 고지 초안. RPL-446.
// 화면에 노출하지 않는다(어떤 컴포넌트도 import하지 않는다). 법적 고지 확정과 게시는 Owner Gate다.
// 기존 동의 문구(CONSENT_TEXT)와 개인정보 처리방침 본문은 바꾸지 않는다. 아래는 별도 초안이며 확정 전 값이다.
// 항목 중 UNKNOWN은 저장소에서 확인하지 못한 값이라 추측으로 채우지 않았다.

export const DEVAI_PRIVACY_NOTICE_DRAFT = {
  status: 'DRAFT_OWNER_GATE_NOT_PUBLISHED',
  // 처리 목적
  purposes: [
    '가입 계정 생성과 로그인 처리',
    '이메일 인증 메일 발송(가입 시 입력한 이메일 주소로 인증 안내를 보내요)',
  ],
  // 수신 범위: 가입자(가입을 시도해 인증을 요청한 사람)에게만 보낸다.
  mailRecipientScope:
    '가입을 진행한 사람에게만 이메일 인증 메일을 보내요. 마케팅 메일은 보내지 않아요.',
  // 수집 항목 초안(로그인 ID·이메일·비밀번호). 비밀번호는 서버가 복원할 수 없는 형태로만 저장한다는 문구는 서버 확인 전이라 쓰지 않는다.
  collectedItems: ['로그인 ID', '이메일 주소', '비밀번호'],
  // UNKNOWN: 보관 기간, 처리 위탁(메일 발송 수탁자), 삭제·탈퇴 절차, 만 14세 확인 방식은 Owner·서버 확정 전이다.
  openItems: [
    '보관 기간과 삭제 절차(UNKNOWN)',
    '이메일 발송 수탁자와 국외 이전 여부(UNKNOWN, 기존 처리방침의 AWS SES 문구와 정합 확인 필요)',
    '연령 확인 방식(UNKNOWN)',
    '동의 문구 문장(Owner 확정 필요)',
  ],
} as const;
