import { Link } from 'react-router';

import { BETA_APPLICATION_AVAILABILITY, LOCAL_HARNESS_DOCS_URL } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// `/beta` 무료 Beta 신청. 신청 API가 없으므로 폼을 만들지 않고 가짜로 제출하지 않는다(RPL-464). 후보, 미승인.
export function BetaApplyPage() {
  const preparing = BETA_APPLICATION_AVAILABILITY === 'preparing';
  return (
    <div className="beta-section">
      <section aria-labelledby="apply-title" className="beta-panel">
        <span className="beta-pill">무료 Private Beta</span>
        <h1 id="apply-title" className="beta-h2">
          무료 베타 신청
        </h1>
        {preparing ? (
          <>
            <p className="beta-lead" role="status">
              신청 접수 준비 중이에요. 열리면 이 페이지에서 신청할 수 있어요.
            </p>
            <p className="beta-note">지금은 신청 내용을 받지 않아요. 입력하셔도 저장되지 않아요.</p>
          </>
        ) : null}
      </section>

      <section aria-labelledby="start-title" className="beta-panel">
        <h2 id="start-title" className="beta-h3">
          지금 바로 시작할 수 있어요
        </h2>
        <p>Local Harness는 지금 무료로 설치해 쓸 수 있어요.</p>
        <div className="beta-row">
          <a
            className="beta-btn beta-btn-primary"
            href={LOCAL_HARNESS_DOCS_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            Local Harness 먼저 시작하기<span className="beta-sr-only"> (새 탭에서 열림)</span>
          </a>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            MCP 연결 안내 보기
          </Link>
        </div>
      </section>
    </div>
  );
}
