import { useEffect, useLayoutEffect } from 'react';
import { Link, matchPath, Outlet, useLocation } from 'react-router';

import '@/styles/beta-landing.css';
import '@/styles/dev-home.css';
import { LOGIN_AVAILABILITY } from '@/constants/availability';

import { DOCUMENT_HUB_OPEN } from '@/constants/document-hub-open';
import { documentTitleFor } from '@/constants/page-titles';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { DEVAI_LOGIN_TARGET } from '@/lib/beta-api/auth-session';
import {
  restoreOnPublicScreen,
  restoresOn,
  retryRestore,
  useRestoreView,
  useSignedIn,
} from '@/lib/beta-api/signed-in';
import { canSerializeRefresh } from '@/lib/devai-auth/client';
import { DocumentHubNavLink } from '@/components/beta/DocumentHubNavLink';
import { HomeFooter, PublicNotice } from '@/components/beta/PublicNotice';

// Dev AI 공개 홈페이지 공통 셸. 외부 저장소·설치 안내로 가는 링크는 두지 않는다.
export function BetaLayout() {
  // Dev AI 로그인 클라이언트를 쓸 수 있으면(스위치 ON + 승인 Origin) 로그인 입구를 링크로 보인다. 아니면 기존 '준비 중' 표시를 그대로 둔다.
  const devAiLoginReady = DEVAI_LOGIN_TARGET !== null;
  // 이 탭의 메모리 상태만 본다. 화면을 열 때마다 서버에 묻지 않는다.
  const signedIn = useSignedIn();
  const loginPreparing = LOGIN_AVAILABILITY === 'preparing' && !devAiLoginReady;
  // 바닥글은 홈에만 둔다(RPL-633). 전문 개인정보 고지(수집 항목·보관 기간·동의 맥락)는 신청 화면(/beta)에만 둔다. 나머지 화면은 바닥글이 없고, 처리방침·약관·문의 링크는 가이드와 내 계정 화면에 둔다.
  const { pathname, hash } = useLocation();
  const view = useRestoreView();
  const restorable = restoresOn(pathname);
  // 확인 실패 안내와 다시 시도는 허용 화면에서만 보인다. 제외 화면에 남은 이전 실패 표식을 보이지 않게 한다(RPL-446 E-02).
  const retryHere = restorable && canSerializeRefresh();
  // matchPath는 끝 슬래시(/beta/)와 대소문자를 같은 경로로 본다. Workers가 /beta를 /beta/로 리다이렉트하므로 둘 다 전문 고지여야 한다.
  const fullNotice = matchPath({ path: BETA_ROUTE_PATHS.beta, end: true }, pathname) !== null;
  // 홈만 h2 모양의 머리글과 폭을 쓴다(styles/dev-home.css). 다른 화면은 기존 공용 틀 그대로다.
  const home = matchPath({ path: BETA_ROUTE_PATHS.landing, end: true }, pathname) !== null;
  const onLogin = matchPath({ path: BETA_ROUTE_PATHS.login, end: true }, pathname) !== null;

  // 허용 화면에 처음 들어올 때 남은 로그인을 한 번 확인한다(RPL-446). 값이 바뀔 때만 돈다(화면 안 이동마다 다시 묻지 않는다).
  // 첫 그리기 뒤가 아니라 그리기 전에 시작해 '로그인' 문구가 잠깐 보이지 않게 한다. StrictMode의 두 번째 실행은 같은 확인을 공유한다.
  // 화면 안 이동마다 다시 묻지 않도록 허용 여부(restorable)만 본다. 제외 화면·Web Locks 없음이면 시작하지 않는다.
  useLayoutEffect(() => {
    if (restorable) void restoreOnPublicScreen(pathname);
    // pathname은 restorable에 이미 담겨 있다. 같은 허용 구간 안의 이동에서 다시 시작하지 않으려고 뺐다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restorable]);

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
          {devAiLoginReady && (!onLogin || signedIn) ? (
            <>
              {view === 'checking' ? (
                // 확인 중에는 로그인 상태를 단정하지 않는다. 결과가 나오면 아래 중 하나로 바뀐다.
                <span className="beta-link beta-link-disabled" role="status">
                  확인 중
                </span>
              ) : (
                <Link
                  className={signedIn ? 'beta-link' : 'beta-link beta-nav-login'}
                  to={BETA_ROUTE_PATHS.login}
                >
                  {signedIn ? '내 계정' : '로그인'}
                </Link>
              )}
              {view === 'failed' && retryHere ? (
                // 로그아웃이 아니라 확인하지 못한 것이다. 짧게 알리고 사용자가 누를 때만 다시 확인한다.
                <>
                  <span className="beta-status" role="status">
                    로그인 상태를 확인하지 못했어요
                  </span>
                  <button
                    type="button"
                    className="beta-link"
                    onClick={() => void retryRestore(pathname)}
                  >
                    다시 시도
                  </button>
                </>
              ) : null}
            </>
          ) : null}
        </nav>
      </header>
      <main id="beta-main" className={home ? undefined : 'beta-wrap'}>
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
