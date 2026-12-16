import { Link } from 'react-router';

import { BETA_PUBLIC_API_ENABLED } from '@/constants/beta-api';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import {
  applyResultMessage,
  applyResultTitle,
  resolveApplyResultView,
  type ApplyResultView,
} from '@/pages/beta/applyResult';

// 접수 후 초대 확인 메일 안내. 신청이 실제로 접수된(received) 화면에서만 보여 준다.
// 모든 신청자에게 자동으로 초대가 간다는 뜻으로 읽히지 않게, 초대는 결정된 경우에만 간다고 쓴다.
export const INVITE_CONFIRM_MAIL_NOTICE =
  '초대가 결정되면 먼저 AWS(Amazon SES)에서 영문 확인 메일이 와요. 24시간 안에 메일 속 링크를 눌러 주세요.';

// `/beta/result` 신청 결과 안내. 제출 결과를 전달받는 경로가 아직 없으므로 기본값은 항상 "확인 불가"다.
// 상태 결정 로직은 applyResult.ts에 있고, 여기서는 표시만 한다. view는 테스트·상위 호출자가 상태를 주입하는 용도다.
export function BetaResultPage({
  view = resolveApplyResultView(BETA_PUBLIC_API_ENABLED, null),
}: {
  view?: ApplyResultView;
}) {
  return (
    <div className="beta-section">
      <section aria-labelledby="result-title" className="beta-panel">
        <span className="beta-pill">신청 결과</span>
        <h1 id="result-title" className="beta-page-title">
          {applyResultTitle(view)}
        </h1>
        <p className="beta-lead" role="status">
          {applyResultMessage(view)}
        </p>
        {view === 'received' ? <p className="beta-note">{INVITE_CONFIRM_MAIL_NOTICE}</p> : null}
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
        <p className="beta-note">
          승인 전에도 사용 가이드에서 가입과 연결 절차를 미리 볼 수 있어요.
        </p>
        <div className="beta-ctas">
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.guide}>
            사용 가이드 보기
          </Link>
          <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.connect}>
            AI 연결 보기
          </Link>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.landing}>
            홈으로
          </Link>
        </div>
      </section>
    </div>
  );
}
