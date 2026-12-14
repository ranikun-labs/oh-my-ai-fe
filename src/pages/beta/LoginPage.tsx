import { Link } from 'react-router';

import { ServiceErrorGuidance } from '@/components/beta/ServiceErrorGuidance';
import { BETA_API_ENDPOINTS } from '@/constants/beta-api';
import { LOGIN_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// `/login` Shared Identity 가입·로그인 진입. 주소가 정해지지 않으면(null) 준비 중 버튼만 보여준다.
export function LoginPage() {
  const authUrl =
    LOGIN_AVAILABILITY === 'available' ? BETA_API_ENDPOINTS.sharedIdentityAuthUrl : null;
  return (
    <div className="beta-section">
      <section aria-labelledby="login-title" className="beta-panel">
        <span className="beta-pill">Shared Identity</span>
        <h1 id="login-title" className="beta-h2">
          로그인
        </h1>
        <p className="beta-lead">
          계정 가입과 로그인은 공용 인증(Shared Identity)에서 처리해요. 이 화면은 그곳으로 가는
          입구예요.
        </p>
        {authUrl ? (
          <a className="beta-btn beta-btn-primary" href={authUrl} rel="noopener noreferrer">
            Shared Identity로 계속하기
          </a>
        ) : (
          <button type="button" className="beta-btn beta-btn-primary" disabled>
            로그인 준비 중
          </button>
        )}
        <p className="beta-note">
          연결 주소가 아직 정해지지 않아서 지금은 이동할 수 없어요. 임시 계정이나 로그인 정보를
          만들지 않아요.
        </p>
      </section>

      <ServiceErrorGuidance kind="unavailable" />

      <section aria-labelledby="login-next-title" className="beta-panel">
        <h2 id="login-next-title" className="beta-h3">
          로그인 전에 할 수 있는 일
        </h2>
        <div className="beta-row">
          <Link className="beta-link" to={BETA_ROUTE_PATHS.beta}>
            무료 베타 신청 안내
          </Link>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            MCP 연결 안내
          </Link>
        </div>
      </section>
    </div>
  );
}
