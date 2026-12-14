// 신청 양식과 개인정보 고지의 단일 원본. 양식 필드·필수 여부·동의 문구·보관 기간을 여기서만 정한다.
// 값이 확정되지 않은 항목은 null이다. null이면 화면에 '준비 중'으로 표시하고, 값을 지어내지 않는다.

// 서비스 일반 문의 채널(GitHub 조직). 개인정보 삭제 요청 경로가 아니다.
export const CONTACT_URL = 'https://github.com/ranikun-labs' as const;

// 신청 양식 필드. 수집 항목은 이 목록이 전부다. 목록에 없는 항목은 수집하지 않는다.
// 근거: 백엔드 신청·초대 저장 로직(#452 HEAD 034e99e application-store.mjs:41-44, invite-store.mjs:91,140).
export const APPLY_FIELDS = [
  { id: 'email', label: '이메일', required: true, inputType: 'email' },
  { id: 'name', label: '이름', required: true, inputType: 'text' },
  { id: 'introduction', label: '사용 목적', required: false, inputType: 'textarea' },
] as const;

export const COLLECTED_USAGE_TEXT = '신청 검토와 초대 안내에 사용';

export const MAIL_PURPOSE_TEXT =
  '신청자에게만 초대·가입 안내 메일을 보내요. 마케팅 메일은 보내지 않아요.';

// 필수 동의 체크박스. 기본값은 해제이고, 마케팅 동의는 받지 않는다.
export const CONSENT_TEXT = '위 수집 항목과 이용 목적, 보관 기간에 동의해요(필수)';

export const PRIVACY_NOTICE = {
  // 보관 기간 확정값(Owner 2026-12-14). 가입 여부와 무관하게 아래 규칙을 따른다.
  retentionRules: [
    '거절되었거나 미가입으로 끝난 신청: 결정 후 90일 안에 삭제해요.',
    '가입한 신청: 가입 완료 후 90일 안에 신청 기록을 삭제해요. 계정 정보는 Identity 정책을 따라요.',
  ],
  // 삭제 요청은 받은 날부터 30일 안에 처리한다.
  deletionProcessingDays: 30,
  // 삭제 요청 비공개 채널 주소. 공개하지 않으므로 null이다(준비 중).
  deletionRequestChannel: null as string | null,
  consentMethod: '신청 양식의 필수 동의 체크박스로 받아요.',
} as const;

export const PENDING_LABEL = '준비 중';
