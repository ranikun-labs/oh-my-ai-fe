import { Link } from 'react-router';

import { BETA_APPLICATION_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// `/beta/result` 신청 결과 안내. 접수 상태 조회 API가 없으므로 실제 접수 상태를 보여주지 않는다.
export function BetaResultPage() {
  const preparing = BETA_APPLICATION_AVAILABILITY === 'preparing';
  return (
    <div className="beta-section">
      <section aria-labelledby="result-title" className="beta-panel">
        <span className="beta-pill">신청 결과</span>
        <h1 id="result-title" className="beta-h2">
          신청은 이렇게 처리돼요
        </h1>
        <p className="beta-lead" role="status">
          {preparing
            ? '신청 접수가 아직 열리지 않아서 확인할 접수 내역이 없어요. 상태 조회도 준비 중이에요.'
            : '신청 상태를 확인할 수 있어요.'}
        </p>
      </section>

      <section aria-labelledby="flow-title" className="beta-panel">
        <h2 id="flow-title" className="beta-h3">
          처리 순서
        </h2>
        <ol className="beta-list">
          <li>접수: 신청 내용이 들어오면 접수됨으로 표시돼요.</li>
          <li>검토 중: 운영자가 직접 검토해요. 자동으로 승인되지 않아요.</li>
          <li>승인: 승인되면 초대 링크를 받아요. 초대 링크는 발급 후 72시간 동안만 유효해요.</li>
          <li>1회 사용: 초대 링크는 한 번 수락하면 다시 쓸 수 없어요.</li>
        </ol>
      </section>

      <section aria-labelledby="next-title" className="beta-panel">
        <h2 id="next-title" className="beta-h3">
          다음에 할 일
        </h2>
        <p className="beta-note">
          승인 전이라도 Local Harness는 바로 설치해 쓸 수 있어요. 승인 결과는 준비가 끝나면 이
          화면에서 확인할 수 있어요.
        </p>
        <div className="beta-row">
          <Link className="beta-link" to={BETA_ROUTE_PATHS.beta}>
            베타 신청 화면으로 돌아가기
          </Link>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.status}>
            서비스 가용성 보기
          </Link>
        </div>
      </section>
    </div>
  );
}
