// 신청 양식과 개인정보 고지의 단일 원본. 양식 필드·필수 여부·동의 문구·보관 기간을 여기서만 정한다.
// 정본: Jira RPL-464 코멘트 11555 (Owner 결정 2026-12-15). 값이 확정되지 않은 항목은 null이며, 화면에는 '준비 중'으로 표시한다.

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

// 마케팅 활용 없음. 고지와 동의 문구 양쪽에 같은 문장을 쓴다.
export const MARKETING_USE_TEXT = '수집한 정보는 마케팅에 활용하지 않아요.';

// 필수 동의 체크박스 문구. 수집 항목·목적·보관 기간 상한·마케팅 미활용을 요약하고, 기본값은 해제다.
export const CONSENT_TEXT =
  '이메일·이름(필수)과 사용 목적(선택)을 신청 검토와 초대 안내에만 쓰고, 거절·미가입 신청은 결정 후 최대 90일, 가입 신청은 가입 완료 후 최대 90일 안에 삭제하는 데 동의해요. 마케팅에는 쓰지 않아요. 동의해요(필수)';

export const PRIVACY_NOTICE = {
  // 보관 기간은 운영상 상한이다. 더 이상 필요 없거나 법적 의무가 생기면 더 일찍 처리한다.
  retentionRules: [
    '거절되었거나 미가입으로 끝난 신청: 결정 후 최대 90일 이내 삭제해요.',
    '가입 완료한 신청: 가입 완료 후 최대 90일 이내 신청 기록을 삭제해요. 가입 후 계정 정보는 기존 Identity 정책을 따라요.',
  ],
  retentionCapNote:
    '보관 기간은 최대 기간이에요. 더 이상 필요 없거나 법적 의무가 생기면 더 일찍 처리해요.',
  // 삭제 요청은 접수 후 30일 이내 처리한다.
  deletionProcessingDays: 30,
  // 삭제 요청 채널. 수신 검증 완료(2026-12-15).
  deletionRequestChannel: 'support@ranikunlabs.com' as string | null,
  // 일반 문의 채널. 수신 검증 완료(2026-12-15).
  generalContactChannel: 'support@ranikunlabs.com' as string | null,
  consentMethod: '신청 양식의 필수 동의 체크박스로 받아요.',
} as const;

// 만 14세 이상 자기확인 체크박스 문구. 기본값은 해제이며, 연령 인증이 아니라 신청자 본인의 선언이다.
export const AGE_CONFIRM_TEXT = '만 14세 이상입니다';

export const PENDING_LABEL = '준비 중';

// 방문 통계 고지. 신청 양식 수집 항목(APPLY_FIELDS)과 섞지 않는다. 분석 스크립트는 코드에 두지 않고 Cloudflare 대시보드에서 켠다.
export const ANALYTICS_NOTICE_TEXT =
  '방문 통계는 Cloudflare Web Analytics로 집계해요. 쿠키를 쓰지 않고 개인을 식별하지 않아요.';
