// 신청 양식과 개인정보 고지의 단일 원본. 양식 필드·필수 여부·동의 문구·보관 기간을 여기서만 정한다.
// 정본: Jira RPL-464 코멘트 11555 (Owner 결정 2026-12-15). 값이 확정되지 않은 항목은 null이며, 화면에는 '준비 중'으로 표시한다.

import { VISIT_STATISTICS_ENABLED } from './legal-owner-fields';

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

// 연령 자기확인 항목. 수집 항목 목록(고지·처리방침)과 동의 문구가 이 상수 하나를 쓴다.
// 제출 시각(ageConfirmedAt)은 ageConfirmed가 true일 때 BE(#475 application-store.mjs:69)가 저장한다. 목적은 만 14세 미만 신청 제한 확인이며, 연령 인증이 아니다.
export const AGE_CONFIRM_ITEM = '만 14세 이상 자기확인 여부와 확인 시각(필수)';
export const AGE_CONFIRM_PURPOSE = '만 14세 미만 신청 제한 확인에만 써요.';

// 필수 동의 체크박스 문구. 수집 항목·목적·보관 기간 상한·마케팅 미활용을 요약하고, 기본값은 해제다.
export const CONSENT_TEXT = `이메일·이름(필수), 사용 목적(선택)을 신청 검토와 초대 안내에만 쓰고, ${AGE_CONFIRM_ITEM}은 만 14세 미만 신청 제한 확인에만 쓰고, 거절·미가입 신청과 가입 완료 신청 기록을 최대 90일 보관 후 삭제하는 데 동의해요(삭제 처리에 시간이 걸릴 수 있어요). 마케팅에는 쓰지 않아요. 동의해요(필수)`;

export const PRIVACY_NOTICE = {
  // 보관 기간은 운영상 상한이다. 더 이상 필요 없거나 법적 의무가 생기면 더 일찍 처리한다.
  retentionRules: [
    '처리 전 신청: 신청한 날부터 30일이 지나면 만료되어 더 이상 처리하지 않으며, 이후 삭제해요.',
    '거절되었거나 미가입으로 끝난 신청: 결정 후 최대 90일 보관 후 삭제해요(삭제 처리에 시간이 걸릴 수 있어요).',
    '가입 완료한 신청: 가입 완료 후 최대 90일 보관 후 신청 기록을 삭제해요(삭제 처리에 시간이 걸릴 수 있어요). 가입 후 계정 정보는 기존 Identity 정책을 따라요.',
  ],
  retentionCapNote: '보관 기간은 최대 기간이에요.',
  // 삭제 요청 처리 안내(RPL-626). 처리방침의 결과 통지 기한(10일)과 같아야 한다.
  deletionProcessingText: '삭제를 요청하면 지체 없이 처리하고 10일 안에 결과를 알려요.',
  // 연령 기준과 동의 거부 영향. 고지 영역의 '연령 기준'·'동의 방식' 항목에 쓴다.
  ageRule: '만 14세 미만은 신청할 수 없어요.',
  consentRightNote: '동의하지 않을 수 있지만, 동의하지 않으면 신청할 수 없어요.',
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
// 켜고 끄는 스위치는 legal-owner-fields.ts의 VISIT_STATISTICS_ENABLED다. false일 때만 null이 되어 화면에서 빠진다(미확인이면 문구를 유지한다).
export const ANALYTICS_NOTICE_TEXT: string | null =
  VISIT_STATISTICS_ENABLED === false
    ? null
    : '방문 통계는 Cloudflare Web Analytics로 집계해요. 쿠키를 쓰지 않고 개인을 식별하지 않아요.';
