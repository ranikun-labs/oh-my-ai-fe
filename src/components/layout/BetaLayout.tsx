import { Link, Outlet } from 'react-router';

import '@/styles/beta-landing.css';
import { LOGIN_AVAILABILITY, LOCAL_HARNESS_DOCS_URL } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { PublicNotice } from '@/components/beta/PublicNotice';

// 무료 Beta 임시 홈페이지 공통 셸. 후보, 미승인.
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
            oh-my-ai
          </Link>
          <a
            className="beta-link"
            href={LOCAL_HARNESS_DOCS_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            문서<span className="beta-sr-only"> (새 탭에서 열림)</span>
          </a>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            MCP 연결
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
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.beta}>
            무료 베타 신청
          </Link>
        </nav>
      </header>
      <main id="beta-main" className="beta-wrap">
        <Outlet />
      </main>
      <div className="beta-wrap">
        <p className="beta-note">
          <Link className="beta-link" to={BETA_ROUTE_PATHS.privacy}>
            개인정보 처리방침(초안)
          </Link>
        </p>
        <PublicNotice />
      </div>
    </div>
  );
}
