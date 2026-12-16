import { Link, Outlet } from 'react-router';

import '@/styles/beta-landing.css';
import { BETA_APPLICATION_AVAILABILITY, LOGIN_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { PublicNotice } from '@/components/beta/PublicNotice';

// Dev AI 공개 홈페이지 공통 셸. 외부 저장소·설치 안내로 가는 링크는 두지 않는다.
export function BetaLayout() {
  const loginPreparing = LOGIN_AVAILABILITY === 'preparing';
  return (
    <div className="beta-landing">
      <a className="beta-sr-only" href="#beta-main">
        본문으로 건너뛰기
      </a>
      <header>
        <nav aria-label="주요 메뉴" className="beta-nav">
          <Link className="beta-nav-logo" to={BETA_ROUTE_PATHS.landing}>
            Dev AI
          </Link>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.guide}>
            사용 가이드
          </Link>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            AI 연결
          </Link>
          {loginPreparing ? (
            <button
              type="button"
              className="beta-link beta-link-disabled"
              disabled
              aria-describedby="login-status"
            >
              로그인
              <span id="login-status" className="beta-status beta-status-preparing">
                준비 중
              </span>
            </button>
          ) : null}
          <Link className="beta-btn beta-btn-primary beta-nav-apply" to={BETA_ROUTE_PATHS.beta}>
            {BETA_APPLICATION_AVAILABILITY === 'available' ? '무료 베타 신청' : '신청 안내 보기'}
          </Link>
        </nav>
      </header>
      <main id="beta-main" className="beta-wrap">
        <Outlet />
      </main>
      <div className="beta-wrap">
        <PublicNotice />
      </div>
    </div>
  );
}
