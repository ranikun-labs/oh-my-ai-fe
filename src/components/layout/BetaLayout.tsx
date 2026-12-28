import { useEffect, useLayoutEffect } from 'react';
import { Link, matchPath, Outlet, useLocation } from 'react-router';

import '@/styles/beta-landing.css';
import '@/styles/dev-home.css';
import { LOGIN_AVAILABILITY } from '@/constants/availability';

import { DOCUMENT_HUB_OPEN } from '@/constants/document-hub-open';
import { documentTitleFor } from '@/constants/page-titles';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import { DEVAI_LOGIN_TARGET } from '@/lib/beta-api/auth-session';
import { useSignedIn } from '@/lib/beta-api/signed-in';
import { DocumentHubNavLink } from '@/components/beta/DocumentHubNavLink';
import { HomeFooter, PublicNotice } from '@/components/beta/PublicNotice';

// Dev AI 공개 홈페이지 공통 셸. 외부 저장소·설치 안내로 가는 링크는 두지 않는다.
export function BetaLayout() {
  // Dev AI 로그인 클라이언트를 쓸 수 있으면(스위치 ON + 승인 Origin) 로그인 입구를 링크로 보인다. 아니면 기존 '준비 중' 표시를 그대로 둔다.
  const devAiLoginReady = DEVAI_LOGIN_TARGET !== null;
  // 이 탭의 메모리 상태만 본다. 화면을 열 때마다 서버에 묻지 않는다.
  const signedIn = useSignedIn();
  const loginPreparing = LOGIN_AVAILABILITY === 'preparing' && !devAiLoginReady;
  // 전문 개인정보 고지(수집 항목·보관 기간·동의 맥락)는 신청 화면에만 둔다. 다른 화면은 홈과 같은 바닥글을 쓴다.
  const { pathname, hash } = useLocation();
  // matchPath는 끝 슬래시(/beta/)와 대소문자를 같은 경로로 본다. Workers가 /beta를 /beta/로 리다이렉트하므로 둘 다 전문 고지여야 한다.
  const fullNotice = matchPath({ path: BETA_ROUTE_PATHS.beta, end: true }, pathname) !== null;
  // 홈만 h2 모양의 머리글과 폭을 쓴다(styles/dev-home.css). 다른 화면은 기존 공용 틀 그대로다.
  const home = matchPath({ path: BETA_ROUTE_PATHS.landing, end: true }, pathname) !== null;

  // 탭 제목은 화면 주소를 따른다. 목록에 없는 주소(404 등)는 기본 제목으로 돌아간다.
  // 자식 화면의 useEffect보다 먼저 실행되도록 layout 효과를 쓴다(자식이 실패 화면 제목을 덮어쓸 수 있게).
  useLayoutEffect(() => {
    document.title = documentTitleFor(pathname);
  }, [pathname]);

  // 주소로 해시를 직접 열거나 해시 링크로 이동하면 대상 위치로 스크롤하고, 포커스를 받을 수 있는 대상(tabindex)에는 포커스를 옮긴다.
  useEffect(() => {
    if (!hash) return;
    let id: string;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const target = document.getElementById(id);
    if (!target) return;
    target.scrollIntoView?.({ block: 'start' });
    if (target.hasAttribute('tabindex')) target.focus({ preventScroll: true });
  }, [pathname, hash]);
  return (
    <div className={home ? 'beta-landing dev-home' : 'beta-landing'}>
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
          {DOCUMENT_HUB_OPEN ? <DocumentHubNavLink /> : null}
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
          {devAiLoginReady ? (
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              {signedIn ? '내 계정' : '로그인'}
            </Link>
          ) : null}
          {/* 가입 입구. 가입할 수 없으면 신청을 대신 요구하지 않고 준비 중만 알린다. 좁은 화면에서는 숨고 홈의 버튼이 맡는다. 홈은 본문의 첫 버튼이 맡는다. 로그인한 사람에게는 가입을 권하지 않는다. */}
          {home || (SIGNUP_OPEN && signedIn) ? null : SIGNUP_OPEN ? (
            <Link className="beta-btn beta-btn-primary beta-nav-apply" to={BETA_ROUTE_PATHS.signup}>
              회원가입
            </Link>
          ) : devAiLoginReady ? (
            // 로그인은 되지만 가입은 닫힌 빌드. 누를 수 없는 버튼 대신 글자로만 알린다.
            <span className="beta-status beta-status-preparing beta-nav-apply">가입 준비 중</span>
          ) : (
            <button type="button" className="beta-btn beta-btn-primary beta-nav-apply" disabled>
              가입 준비 중
            </button>
          )}
        </nav>
      </header>
      <main id="beta-main" className={home ? undefined : 'beta-wrap'}>
        <Outlet />
      </main>
      {home ? (
        <HomeFooter />
      ) : (
        <div className="beta-wrap">{fullNotice ? <PublicNotice /> : <HomeFooter />}</div>
      )}
    </div>
  );
}
