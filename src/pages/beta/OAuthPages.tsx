import { Link } from 'react-router';

import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import { OAUTH_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';

// `/oauth/consent` 권한 허용 화면. 허용 기능은 아직 열리지 않아 실행 버튼은 준비 중이다.
const oauthReady = OAUTH_AVAILABILITY === 'available';

export function OAuthConsentPage() {
  return (
    <div className="beta-section">
      <JourneyStepper current={5} />
      <section aria-labelledby="consent-title" className="beta-panel">
        <p className="beta-state">
          <strong>현재 상태: 권한 허용 준비 중</strong>
          다음 행동: 허용 기능이 열리면 아래 요청 내용을 확인하고 허용해요.
        </p>
        <span className="beta-pill">연결 허용</span>
        <h1 id="consent-title" className="beta-h2">
          Claude에 문서 찾기 도구 연결 허용
        </h1>
        <dl className="beta-kv">
          <dt>요청 앱</dt>
          <dd>Claude</dd>
          <dt>요청 권한</dt>
          <dd>문서 찾기 1개 (읽기 전용)</dd>
          <dt>허용하면 할 수 있는 일</dt>
          <dd>Claude 대화에서 문서를 찾아 답변에 쓰기</dd>
          <dt>허용하지 않는 것</dt>
          <dd>파일 작업, Hook, Worker, 세션 관제는 Local Harness 전용이에요.</dd>
        </dl>
        <div className="beta-row">
          <button type="button" className="beta-btn beta-btn-primary" disabled={!oauthReady}>
            허용하기 · 준비 중
          </button>
          <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
            나중에 해제하는 방법 보기
          </Link>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            취소하고 연결 안내로 돌아가기
          </Link>
        </div>
      </section>
      <ServiceErrorGuidance kind="unavailable" />
    </div>
  );
}
