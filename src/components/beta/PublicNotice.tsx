import { Link } from 'react-router';

import { BETA_ROUTE_PATHS } from '@/constants/routes';
import {
  ANALYTICS_NOTICE_TEXT,
  AGE_CONFIRM_ITEM,
  AGE_CONFIRM_PURPOSE,
  APPLY_FIELDS,
  COLLECTED_USAGE_TEXT,
  MAIL_PURPOSE_TEXT,
  MARKETING_USE_TEXT,
  PENDING_LABEL,
  PRIVACY_NOTICE,
} from '@/constants/public-notice';

// 신청 화면 바닥글의 처리방침·이용약관 링크.
function LegalLinks() {
  return (
    <p className="beta-note">
      <Link className="beta-link" to={BETA_ROUTE_PATHS.privacy}>
        개인정보 처리방침
      </Link>{' '}
      ·{' '}
      <Link className="beta-link" to={BETA_ROUTE_PATHS.terms}>
        이용약관
      </Link>
    </p>
  );
}

// 공개 페이지 하단 안내. 수집 항목은 신청 양식 필드 목록에서 만든다(양식과 고지가 어긋나지 않게).
export function PublicNotice() {
  const collectedItems = APPLY_FIELDS.map(
    (field) => `${field.label}(${field.required ? '필수' : '선택'})`,
  ).join(', ');
  const collectedWithAge = `${collectedItems}, ${AGE_CONFIRM_ITEM}`;
  return (
    <footer className="beta-section" aria-labelledby="notice-title">
      <h2 id="notice-title" className="beta-h3" tabIndex={-1}>
        신청 안내와 개인정보
      </h2>
      <dl className="beta-kv">
        <dt>메일 발송 목적</dt>
        <dd>{MAIL_PURPOSE_TEXT}</dd>
        <dt>일반 문의</dt>
        <dd>{PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</dd>
        <dt>수집 항목</dt>
        <dd>{collectedWithAge}</dd>
        <dt>이용 목적</dt>
        <dd>{COLLECTED_USAGE_TEXT}</dd>
        <dt>마케팅</dt>
        <dd>{MARKETING_USE_TEXT}</dd>
        {ANALYTICS_NOTICE_TEXT ? (
          <>
            <dt>방문 통계</dt>
            <dd>{ANALYTICS_NOTICE_TEXT}</dd>
          </>
        ) : null}
        <dt>보관 기간</dt>
        <dd>
          <ul>
            {PRIVACY_NOTICE.retentionRules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
          <p>{PRIVACY_NOTICE.retentionCapNote}</p>
        </dd>
        <dt>연령 기준</dt>
        <dd>
          <p>{PRIVACY_NOTICE.ageRule}</p>
          <p>
            {AGE_CONFIRM_ITEM}: {AGE_CONFIRM_PURPOSE}
          </p>
        </dd>
        <dt>동의 방식</dt>
        <dd>
          <p>{PRIVACY_NOTICE.consentMethod}</p>
          <p>{PRIVACY_NOTICE.consentRightNote}</p>
        </dd>
        <dt>삭제 요청</dt>
        <dd>
          <p>{PRIVACY_NOTICE.deletionProcessingText}</p>
          <p>요청 채널: {PRIVACY_NOTICE.deletionRequestChannel ?? PENDING_LABEL}</p>
        </dd>
      </dl>
      <p className="beta-note">Dev AI의 무료 Open Beta는 준비 중이에요.</p>
      <LegalLinks />
    </footer>
  );
}

// 홈과 나머지 화면의 바닥글. 고지·문의·처리방침·이용약관을 한 번만 보인다. 문장은 고지 원본에서 읽는다.
export function HomeFooter() {
  return (
    <footer className="home-footer">
      <div className="home-wrap">
        <ul>
          <li>
            <span>
              문의 <span>{PRIVACY_NOTICE.generalContactChannel ?? PENDING_LABEL}</span>
            </span>
          </li>
          <li>
            <Link to={BETA_ROUTE_PATHS.privacy}>개인정보 처리방침</Link>
          </li>
          <li>
            <Link to={BETA_ROUTE_PATHS.terms}>이용약관</Link>
          </li>
        </ul>
        <p>{MARKETING_USE_TEXT}</p>
        {ANALYTICS_NOTICE_TEXT ? <p>{ANALYTICS_NOTICE_TEXT}</p> : null}
      </div>
    </footer>
  );
}
