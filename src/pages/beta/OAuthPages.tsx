import { Link } from 'react-router';

import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import { OAUTH_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// `/oauth/consent`·`/oauth/disconnect` 설명 화면. OAuth 로그인은 현재 503이라 실행 버튼은 모두 준비 중이다.
const oauthReady = OAUTH_AVAILABILITY === 'available';

export function OAuthConsentPage() {
  return (
    <div className="beta-section">
      <section aria-labelledby="consent-title" className="beta-panel">
        <span className="beta-pill">연결 허용</span>
        <h1 id="consent-title" className="beta-h2">
          Claude에 문서 찾기 도구 연결 허용
        </h1>
        <p className="beta-lead">
          이 단계에서 Claude가 oh-my-ai의 문서 찾기 도구(
          <code className="beta-code">knowledge_resolve</code>) 1개를 쓸 수 있게 허용해요.
        </p>
        <ul className="beta-list">
          <li>허용되는 범위: 문서 찾기 1개뿐이에요.</li>
          <li>포함되지 않는 것: 파일 작업, Hook, Worker, 세션 관제는 Local Harness 전용이에요.</li>
          <li>허용은 언제든 해제할 수 있도록 연결 해제 화면을 함께 제공할 예정이에요.</li>
        </ul>
        <div className="beta-row">
          <button type="button" className="beta-btn beta-btn-primary" disabled={!oauthReady}>
            허용하기 · 준비 중
          </button>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            취소하고 연결 안내로 돌아가기
          </Link>
        </div>
      </section>
      <ServiceErrorGuidance kind="unavailable" />
    </div>
  );
}

export function OAuthDisconnectPage() {
  return (
    <div className="beta-section">
      <section aria-labelledby="disconnect-title" className="beta-panel">
        <span className="beta-pill">연결 해제</span>
        <h1 id="disconnect-title" className="beta-h2">
          Claude 연결 해제
        </h1>
        <p className="beta-lead">
          연결을 해제하면 Claude에서 문서 찾기 도구를 더 이상 호출할 수 없어요.
        </p>
        <p className="beta-note">
          해제 실행은 로그인 연결이 열린 뒤 이 화면에서 할 수 있어요. 지금은 실행할 수 없어요.
        </p>
        <button type="button" className="beta-btn beta-btn-second" disabled={!oauthReady}>
          연결 해제 · 준비 중
        </button>
      </section>
      <ServiceErrorGuidance kind="unauthorized" />
    </div>
  );
}
