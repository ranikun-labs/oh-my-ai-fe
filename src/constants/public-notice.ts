// 신청 양식과 개인정보 고지의 단일 원본. 양식 필드·필수 여부·고지 문구를 여기서만 정한다.
// 값이 확정되지 않은 항목은 null이다. null이면 화면에 '준비 중'으로 표시하고, 값을 지어내지 않는다.

// 공개 문의 채널(서비스 문의용 GitHub 조직). 개인정보 삭제 요청 경로로 쓰지 않는다(삭제 경로는 null).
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

// 준비 중인 항목은 null이다. 화면은 null을 '준비 중'으로 보여 준다.
export const PRIVACY_NOTICE = {
  retentionPeriod: null as string | null,
  consentMethod: null as string | null,
  deletionRequestChannel: null as string | null,
} as const;

export const PENDING_LABEL = '준비 중';
