import { Link } from 'react-router';

import { BETA_APPLICATION_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 신청 결과 화면이 쓰는 유일한 접수 문구. 가입 여부·중복 신청 여부는 드러내지 않는다.
export const APPLY_RECEIVED_MESSAGE = '접수되었습니다';

// `/beta/result` 신청 결과 안내. 접수 API가 열리기 전에는 "접수되었습니다"를 표시하지 않는다(가짜 성공 금지).
export function BetaResultPage() {
  const received = BETA_APPLICATION_AVAILABILITY === 'available';
  return (
    <div className="beta-section">
      <section aria-labelledby="result-title" className="beta-panel">
        <span className="beta-pill">신청 결과</span>
        <h1 id="result-title" className="beta-h2">
          신청 결과
        </h1>
        <p className="beta-lead" role="status">
          {received
            ? APPLY_RECEIVED_MESSAGE
            : '신청 접수 API가 아직 열리지 않아서 접수 여부를 표시할 수 없어요.'}
        </p>
      </section>

      <section aria-labelledby="flow-title" className="beta-panel">
        <h2 id="flow-title" className="beta-h3">
          신청 이후 흐름
        </h2>
        <ol className="beta-list">
          <li>검토: 운영자가 직접 검토해요. 자동으로 승인되지 않아요.</li>
          <li>초대: 승인되면 초대 링크를 받아요. 링크는 발급 후 72시간 동안 유효해요.</li>
          <li>1회 사용: 초대 링크는 한 번 수락하면 다시 쓸 수 없어요.</li>
        </ol>
      </section>

      <section aria-labelledby="next-title" className="beta-panel">
        <h2 id="next-title" className="beta-h3">
          다음에 할 일
        </h2>
        <p className="beta-note">승인 전이라도 Local Harness는 바로 설치해 쓸 수 있어요.</p>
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
