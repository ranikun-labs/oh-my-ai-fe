import { CONTACT_URL, MAIL_PURPOSE_TEXT, PRIVACY_NOTICE } from '@/constants/public-notice';

// 공개 페이지 하단 안내. 문의처·발송 목적·개인정보 고지를 한 곳에 둔다.
// 확정되지 않은 값(null)은 '준비 중'으로 표시하고, 값을 지어내지 않는다.
export function PublicNotice() {
  const retention = PRIVACY_NOTICE.retentionPeriod ?? '준비 중';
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
        <dd>{PRIVACY_NOTICE.collectedItems}</dd>
        <dt>이용 목적</dt>
        <dd>{PRIVACY_NOTICE.purpose}</dd>
        <dt>보관 기간</dt>
        <dd>{retention}</dd>
        <dt>삭제 요청</dt>
        <dd>
          GitHub 조직 페이지를 통해 요청해 주세요.{' '}
          <span className="beta-note">(요청 경로: 위 문의처)</span>
        </dd>
      </dl>
      <p className="beta-note">Dev AI의 무료 Private Beta는 준비 중이에요.</p>
    </footer>
  );
}
