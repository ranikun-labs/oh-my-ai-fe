import {
  ANALYTICS_NOTICE_TEXT,
  APPLY_FIELDS,
  COLLECTED_USAGE_TEXT,
  MAIL_PURPOSE_TEXT,
  MARKETING_USE_TEXT,
  PENDING_LABEL,
  PRIVACY_NOTICE,
} from '@/constants/public-notice';

// 공개 페이지 하단 안내. 수집 항목은 신청 양식 필드 목록에서 만든다(양식과 고지가 어긋나지 않게).
export function PublicNotice() {
  const collectedItems = APPLY_FIELDS.map(
    (field) => `${field.label}(${field.required ? '필수' : '선택'})`,
  ).join(', ');
  return (
    <footer className="beta-section" aria-labelledby="notice-title">
      <h2 id="notice-title" className="beta-h3">
        신청 안내와 개인정보
      </h2>
      <dl className="beta-kv">
        <dt>메일 발송 목적</dt>
        <dd>{MAIL_PURPOSE_TEXT}</dd>
        <dt>일반 문의</dt>
        <dd>{PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</dd>
        <dt>수집 항목</dt>
        <dd>{collectedItems}</dd>
        <dt>이용 목적</dt>
        <dd>{COLLECTED_USAGE_TEXT}</dd>
        <dt>마케팅</dt>
        <dd>{MARKETING_USE_TEXT}</dd>
        <dt>방문 통계</dt>
        <dd>{ANALYTICS_NOTICE_TEXT}</dd>
        <dt>보관 기간</dt>
        <dd>
          <ul>
            {PRIVACY_NOTICE.retentionRules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <p>{PRIVACY_NOTICE.retentionCapNote}</p>
        </dd>
        <dt>동의 방식</dt>
        <dd>{PRIVACY_NOTICE.consentMethod}</dd>
        <dt>삭제 요청</dt>
        <dd>
          <p>
            비공개 채널로 받아요. 접수 후 {PRIVACY_NOTICE.deletionProcessingDays}일 이내에 처리해요.
          </p>
          <p>요청 채널: {PRIVACY_NOTICE.deletionRequestChannel ?? PENDING_LABEL}</p>
        </dd>
      </dl>
      <p className="beta-note">Dev AI의 무료 Private Beta는 준비 중이에요.</p>
    </footer>
  );
}
