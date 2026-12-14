import {
  APPLY_FIELDS,
  COLLECTED_USAGE_TEXT,
  CONTACT_URL,
  MAIL_PURPOSE_TEXT,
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
        <dt>문의처</dt>
        <dd>
          <a className="beta-link" href={CONTACT_URL} rel="noopener noreferrer" target="_blank">
            GitHub 조직 페이지<span className="beta-sr-only"> (새 탭에서 열림)</span>
          </a>
        </dd>
        <dt>수집 항목</dt>
        <dd>{collectedItems}</dd>
        <dt>이용 목적</dt>
        <dd>{COLLECTED_USAGE_TEXT}</dd>
        <dt>보관 기간</dt>
        <dd>{PRIVACY_NOTICE.retentionPeriod ?? PENDING_LABEL}</dd>
        <dt>동의 방식</dt>
        <dd>{PRIVACY_NOTICE.consentMethod ?? PENDING_LABEL}</dd>
        <dt>삭제 요청</dt>
        <dd>{PRIVACY_NOTICE.deletionRequestChannel ?? PENDING_LABEL}</dd>
      </dl>
      <p className="beta-note">Dev AI의 무료 Private Beta는 준비 중이에요.</p>
    </footer>
  );
}
