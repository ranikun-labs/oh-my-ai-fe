import { useEffect, useRef, useState } from 'react';
import { Link, matchPath, Outlet, useLocation } from 'react-router';

import '@/styles/beta-landing.css';
import '@/styles/dev-home.css';
import { LOGIN_AVAILABILITY } from '@/constants/availability';

import { DOCUMENT_HUB_OPEN } from '@/constants/document-hub-open';
import { documentTitleFor } from '@/constants/page-titles';
import { SERVICE_OPEN } from '@/constants/service-open';
import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { DEVAI_LOGIN_TARGET } from '@/lib/beta-api/auth-session';
import { useSignedIn } from '@/lib/beta-api/signed-in';
import { HomeSessionProvider } from '@/components/beta/HomeSession';
import { useHomeSession } from '@/components/beta/home-session-context';
import { DocumentHubNavLink } from '@/components/beta/DocumentHubNavLink';
import { WorkspaceNav } from '@/components/layout/WorkspaceNav';
import '@/styles/workspace.css';
import { HomeFooter, PublicNotice } from '@/components/beta/PublicNotice';

// Dev AI 공개 홈페이지 공통 셸. 외부 저장소·설치 안내로 가는 링크는 두지 않는다.
export function BetaLayout() {
  const { pathname } = useLocation();
  const home = matchPath({ path: BETA_ROUTE_PATHS.landing, end: true }, pathname) !== null;
  return DOCUMENT_HUB_OPEN && SERVICE_OPEN && DEVAI_LOGIN_TARGET !== null && home ? (
    <HomeSessionProvider>
      <BetaLayoutContent />
    </HomeSessionProvider>
  ) : (
    <BetaLayoutContent />
  );
}

function BetaLayoutContent() {
  const homeSession = useHomeSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  // Dev AI 로그인 클라이언트를 쓸 수 있으면(스위치 ON + 승인 Origin) 로그인 입구를 링크로 보인다. 아니면 기존 '준비 중' 표시를 그대로 둔다.
  const devAiLoginReady = DEVAI_LOGIN_TARGET !== null;
  // 이 탭의 메모리 상태만 본다. 화면을 열 때마다 서버에 묻지 않는다.
  const signedIn = useSignedIn();
  const loginPreparing = LOGIN_AVAILABILITY === 'preparing' && !devAiLoginReady;
  // 바닥글은 홈에만 둔다(RPL-633). 전문 개인정보 고지(수집 항목·보관 기간·동의 맥락)는 신청 화면(/beta)에만 둔다. 나머지 화면은 바닥글이 없고, 처리방침·약관·문의 링크는 가이드와 내 계정 화면에 둔다.
  const { pathname, hash } = useLocation();
  // matchPath는 끝 슬래시(/beta/)와 대소문자를 같은 경로로 본다. Workers가 /beta를 /beta/로 리다이렉트하므로 둘 다 전문 고지여야 한다.
  const fullNotice = matchPath({ path: BETA_ROUTE_PATHS.beta, end: true }, pathname) !== null;
  // 홈만 h2 모양의 머리글과 폭을 쓴다(styles/dev-home.css). 다른 화면은 기존 공용 틀 그대로다.
  const home = matchPath({ path: BETA_ROUTE_PATHS.landing, end: true }, pathname) !== null;
  const onLogin = matchPath({ path: BETA_ROUTE_PATHS.login, end: true }, pathname) !== null;

  const at = (path: string) => matchPath({ path, end: true }, pathname) !== null;
  const onSettings = at(BETA_ROUTE_PATHS.settings);
  // 로그아웃 완료 안내를 보는 동안 설정 화면의 틀을 유지한다.
  const [settingsVisit, setSettingsVisit] = useState({ active: false, seen: false });
  if (settingsVisit.active !== onSettings || (onSettings && signedIn && !settingsVisit.seen)) {
    setSettingsVisit({ active: onSettings, seen: onSettings && signedIn });
  }
  const workspace =
    DOCUMENT_HUB_OPEN &&
    ((signedIn &&
      (at(BETA_ROUTE_PATHS.connect) ||
        at(BETA_ROUTE_PATHS.guide) ||
        onSettings ||
        matchPath({ path: `${DOCUMENT_HUB_PATHS.home}/*` }, pathname) !== null)) ||
      (onSettings && settingsVisit.active && settingsVisit.seen));
  const neutral =
    workspace ||
    [
      BETA_ROUTE_PATHS.connect,
      BETA_ROUTE_PATHS.guide,
      BETA_ROUTE_PATHS.login,
      BETA_ROUTE_PATHS.googleLoginComplete,
      BETA_ROUTE_PATHS.googleSignupConfirm,
      BETA_ROUTE_PATHS.signup,
      BETA_ROUTE_PATHS.signupCode,
      BETA_ROUTE_PATHS.emailVerification,
      BETA_ROUTE_PATHS.passwordReset,
      BETA_ROUTE_PATHS.oauthConsent,
    ].some((path) => matchPath({ path, end: true }, pathname) !== null);

  // 탭 제목은 화면 주소를 따른다. 목록에 없는 주소(404 등)는 기본 제목으로 돌아간다.
  useEffect(() => {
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
    <div
      className={[
        'beta-landing',
        home && 'dev-home',
        workspace && 'workspace',
        neutral && 'beta-neutral',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <a className="beta-sr-only" href="#beta-main">
        본문으로 건너뛰기
      </a>
      {workspace ? (
        <WorkspaceNav />
      ) : (
        <header
          onKeyDown={(event) => {
            if (event.key === 'Escape' && menuOpen && menuButton.current?.getClientRects().length) {
              setMenuOpen(false);
              menuButton.current?.focus();
            }
          }}
        >
          <nav aria-label="주요 메뉴" className="beta-nav">
            <Link className="beta-nav-logo" to={BETA_ROUTE_PATHS.landing}>
              Dev AI
            </Link>
            {loginPreparing && !onLogin ? (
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
            {devAiLoginReady &&
            (!onLogin || signedIn) &&
            (!homeSession || homeSession.status !== 'checking') ? (
              <Link
                className={
                  (homeSession ? homeSession.status === 'signed_in' : signedIn)
                    ? 'beta-link'
                    : 'beta-link beta-nav-login'
                }
                to={
                  DOCUMENT_HUB_OPEN && (homeSession ? homeSession.status === 'signed_in' : signedIn)
                    ? BETA_ROUTE_PATHS.settings
                    : BETA_ROUTE_PATHS.login
                }
              >
                {(homeSession ? homeSession.status === 'signed_in' : signedIn)
                  ? '내 계정'
                  : '로그인'}
              </Link>
            ) : null}
            <button
              ref={menuButton}
              className="beta-menu-toggle"
              type="button"
              aria-label={menuOpen ? '메뉴 닫기' : '메뉴 열기'}
              aria-expanded={menuOpen}
              aria-controls="beta-nav-menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={menuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} />
              </svg>
            </button>
            <div
              id="beta-nav-menu"
              className="beta-nav-menu"
              data-open={menuOpen}
              onClick={() => setMenuOpen(false)}
            >
              <Link className="beta-link" to={BETA_ROUTE_PATHS.features}>
                기능 소개
              </Link>
              <Link className="beta-link" to={BETA_ROUTE_PATHS.guide}>
                사용 가이드
              </Link>
              <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
                AI 연결
              </Link>
              {DOCUMENT_HUB_OPEN ? (
                homeSession ? (
                  homeSession.status === 'signed_in' ? (
                    <Link className="beta-link" to={DOCUMENT_HUB_PATHS.home}>
                      문서 허브
                    </Link>
                  ) : null
                ) : (
                  <DocumentHubNavLink />
                )
              ) : null}
            </div>
          </nav>
        </header>
      )}
      <main
        id="beta-main"
        className={home ? undefined : workspace ? 'beta-wrap workspace-content' : 'beta-wrap'}
      >
        <Outlet />
      </main>
      {home ? <HomeFooter /> : null}
      {!home && fullNotice ? (
        <div className="beta-wrap">
          <PublicNotice />
        </div>
      ) : null}
    </div>
  );
}
