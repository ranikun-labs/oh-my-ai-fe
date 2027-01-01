import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, matchPath, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';

import { BETA_ROUTE_PATHS, DOCUMENT_HUB_PATHS } from '@/constants/routes';
import type { ResumeResult } from '@/lib/document-hub/api-session';
import { hasSeenStorageNotice, markStorageNoticeSeen } from '@/lib/document-hub/storage-notice';
import type { DocumentHubClient } from '@/lib/document-hub/types';

import { CategoryDialog } from './CategoryDialog';
import { CategoryNav, CategorySelect, UsageLine } from './CategoryPicker';
import { DocumentList } from './DocumentList';
import type { HubContext } from './hub-context';
import { HubFailure, HubFrame, HubLoading } from './parts';
import { useColumns } from './useColumns';
import { useDocumentPages } from './useDocumentPages';
import { askBeforeLeaving } from './useLeaveGuard';
import { useLoad } from './useLoad';
import { clearSearchText, useSearchText } from './search-text';

// 주소에는 카테고리만 둔다. 찾기 말은 search-text에 있다.
const searchOf = (categoryId: string) => {
  const kept = new URLSearchParams();
  if (categoryId) kept.set('category', categoryId);
  return kept.size > 0 ? `?${kept}` : '';
};

interface HubLayoutProps {
  client: DocumentHubClient;
  onResume?: () => Promise<ResumeResult>;
  onCloseKept?: () => void;
  noticeSeen?: boolean;
  noticeKey?: () => string | null;
}

// 알림은 이만큼 떠 있다가 내려간다. 내려가는 동안(EXIT)에도 글자는 남는다.
const TOAST_MS = 4000;
const TOAST_EXIT_MS = 120;

// 카테고리 | 찾기와 목록 | 읽기·쓰기. 휴대폰과 PC가 이 한 벌을 함께 쓰고, 폭은 몇 칸을 나란히 둘지만 정한다.
// 읽기·쓰기 칸(Outlet)은 칸 수와 상관없이 늘 같은 자리에 있어서, 폭이 바뀌어도 쓰던 글과 커서가 남는다.
export function HubLayout({
  client,
  onResume,
  onCloseKept,
  noticeSeen: seenAtStart = false,
  noticeKey = () => null,
}: HubLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [managing, setManaging] = useState(false);
  // 안내 확인은 이 화면의 메모리에 한 번 더 둔다. 저장소를 못 쓰거나 계정을 모를 때도 이 화면에서는 다시 묻지 않는다.
  // 저장소 표시는 계정 번호의 해시 키로 남는다(계정·브라우저마다 한 번). 계정이 바뀌면 허브가 새로 시작해 이 값도 새로 잡힌다.
  const [noticeMemo, setNoticeMemo] = useState(seenAtStart);
  const isNoticeSeen = useCallback(
    () => noticeMemo || hasSeenStorageNotice(noticeKey()),
    [noticeMemo, noticeKey],
  );
  const confirmNotice = useCallback(() => {
    setNoticeMemo(true);
    markStorageNoticeSeen(noticeKey());
  }, [noticeKey]);
  // 저장 성공 알림(Toast). 글자만 바꾸는 빈 상자를 처음부터 DOM에 둔다. 초점은 옮기지 않는다.
  // 같은 글자라도 새 알림이면 새 객체라서 시간을 다시 잰다.
  const [toast, setToast] = useState<{ text: string } | null>(null);
  const [toastShown, setToastShown] = useState(false);
  const [toastSpan, setToastSpan] = useState<{ left: number; width: number } | null>(null);
  // 글자와 보임을 한 번에 바꾼다. 글자만 먼저 들어가면 잠깐 숨은 상태로 남는다.
  const notify = useCallback((text: string) => {
    setToast({ text });
    setToastShown(true);
  }, []);
  const hush = useCallback(() => {
    setToastShown(false);
    setToast(null);
  }, []);
  const rootRef = useRef<HTMLDivElement>(null);
  const [firstKey] = useState(location.key);
  const fits = useColumns();
  const { pathname } = location;
  const categoryId = params.get('category') ?? '';
  const [q, setQ] = useSearchText();
  const atHome = matchPath(DOCUMENT_HUB_PATHS.home, pathname) !== null;
  const openId =
    matchPath({ path: DOCUMENT_HUB_PATHS.read, end: false }, pathname)?.params.documentId ?? '';

  const loadOverview = useCallback(async () => {
    const [categories, usage] = await Promise.all([client.listCategories(), client.getUsage()]);
    if (!categories.ok) return categories;
    if (!usage.ok) return usage;
    return { ok: true, value: { categories: categories.value.items, usage: usage.value } } as const;
  }, [client]);
  const overview = useLoad(loadOverview);
  // 찾기 말이 주소에 남지 않게 한다. 옛 ?q= 주소로 들어오면 그 값은 쓰지 않고 주소에서만 지운다.
  useEffect(() => {
    if (!params.has('q')) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [params, setParams]);
  // 허브를 떠나면 찾기 말을 비운다.
  useEffect(() => clearSearchText, []);
  // 화면(주소)을 떠나면 알림을 바로 내린다. 이전 주소의 알림이 새 화면에 남지 않게 그리는 중에 맞춘다.
  // 저장 뒤 옮겨 온 화면이 넘긴 알림은 바로 아래에서 새로 잡는다. 이 순서라서 저장 알림은 지워지지 않는다.
  const [toastPath, setToastPath] = useState(pathname);
  if (toastPath !== pathname) {
    setToastPath(pathname);
    setToast(null);
    setToastShown(false);
  }
  // 저장 뒤 옮겨 온 화면이 넘긴 알림은 한 번만 띄우고, 주소 기록에서 지운다. 새로고침하면 다시 나오지 않게 한다.
  const passedNotice = (location.state as { notice?: string } | null)?.notice;
  const [noticeKeyTaken, setNoticeKeyTaken] = useState(location.key);
  if (passedNotice !== undefined && noticeKeyTaken !== location.key) {
    setNoticeKeyTaken(location.key);
    setToast({ text: passedNotice });
    setToastShown(true);
  }
  useEffect(() => {
    if (passedNotice === undefined) return;
    void navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    // 주소 기록이 바뀔 때(새 키)만 지운다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);
  // 알림은 4초 뒤 내린다. 새 알림은 앞 알림을 바꾸고 시간을 다시 잰다.
  useEffect(() => {
    if (toast === null) return;
    const root = rootRef.current;
    const detail = document.getElementById('dh-detail');
    // 두세 칸일 때는 읽기 칸의 아래 가운데에 놓는다. 한 칸이면 화면 폭을 쓴다.
    const span = root?.dataset.columns !== '1' && detail ? detail.getBoundingClientRect() : null;
    setToastSpan(span ? { left: span.left, width: span.width } : null);
    setToastShown(true);
    const hide = window.setTimeout(() => setToastShown(false), TOAST_MS);
    return () => window.clearTimeout(hide);
  }, [toast]);
  useEffect(() => {
    if (toastShown || toast === null) return;
    const clear = window.setTimeout(() => setToast(null), TOAST_EXIT_MS);
    return () => window.clearTimeout(clear);
  }, [toastShown, toast]);
  const pages = useDocumentPages(client, categoryId, q);
  const reloadOverview = overview.reload;
  const reloadPages = pages.reload;
  const refresh = useCallback(() => {
    reloadOverview();
    reloadPages();
  }, [reloadOverview, reloadPages]);

  // 찾기는 목록만 바꾼다. 주소와 방문 기록은 건드리지 않는다.
  const searchFor = useCallback((value: string) => setQ(value), [setQ]);
  // 카테고리를 고르면 그 목록으로 간다. 문서를 열어 둔 때만 방문 기록에 쌓는다.
  const categoryPath = (id: string) => `${DOCUMENT_HUB_PATHS.home}${searchOf(id)}`;
  function openCategory(id: string) {
    const to = categoryPath(id);
    if (!askBeforeLeaving(to)) void navigate(to, { replace: atHome });
  }

  const usage = overview.good?.usage;
  // 다른 계정으로 바뀌었으면 쓰던 글만 남기고 앞 계정의 목록과 카테고리는 보이지 않는다.
  const kept = onCloseKept !== undefined;
  const categories = kept ? [] : (overview.good?.categories ?? []);
  const denied = overview.denied;
  // 첫 글을 쓰는 사이 다른 곳에서 문서가 생겨도 쓰던 화면을 바꾸지 않는다. 저장하거나 나가면 끝난다.
  // 쓰던 글이 없으면 붙잡지 않는다. 저장 직후의 예전 개수(0개)로 켜졌어도 새 개수가 오면 목록으로 바뀐다.
  const [firstHeld, setFirstHeld] = useState(false);
  const holdFirst = useCallback(() => setFirstHeld(true), []);
  if (!atHome && firstHeld) setFirstHeld(false);
  const empty = usage?.documentCount === 0 || (atHome && firstHeld);
  // 쓰는 칸이 있는 화면. 볼 수 없게 되어도 이 칸은 치우지 않는다.
  const writing =
    empty ||
    [DOCUMENT_HUB_PATHS.create, DOCUMENT_HUB_PATHS.edit].some(
      (path) => matchPath(path, pathname) !== null,
    );
  // 나란히 둘 것이 없으면 넓은 화면에서도 칸을 늘리지 않는다.
  const columns = empty || kept ? 1 : categories.length < 2 ? Math.min(fits, 2) : fits;

  // 한 칸일 때는 창 전체가 목록이라 창의 위치를 기억한다. PC의 목록 칸은 사라지지 않으므로 스스로 남는다.
  const listTop = useRef(0);
  const lastOpen = useRef('');
  useLayoutEffect(() => {
    const page = document.documentElement;
    if (columns > 1) {
      // 목록은 두고 읽기 칸의 시작까지만 올린다.
      const start = document.getElementById('dh-detail')?.getBoundingClientRect().top ?? 0;
      if (start < 0) page.scrollTop += start;
      return;
    }
    page.scrollTop = atHome ? listTop.current : 0;
    if (!atHome) return;
    const remember = () => {
      listTop.current = page.scrollTop;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
    // 폭이 바뀔 때는 읽던 자리를 옮기지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atHome, pathname]);

  // 목록으로 돌아오면 그사이 AI가 저장한 글도 보이게 새로 읽고, 열었던 문서로 초점을 돌려준다.
  useEffect(() => {
    if (!atHome) {
      lastOpen.current = openId;
      return;
    }
    if (lastOpen.current === '') return;
    refresh();
    const link = document.getElementById(`dh-item-${lastOpen.current}`);
    lastOpen.current = '';
    // 카테고리 링크처럼 아직 화면에 있는 것을 눌러 왔으면 초점을 그대로 둔다.
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    (link ?? document.getElementById('dh-home-title'))?.focus({ preventScroll: true });
  }, [atHome, openId, refresh]);

  if (usage === undefined || (denied !== null && !writing)) {
    const failed =
      denied === null
        ? (overview.result ?? overview.last)
        : ({ ok: false, error: denied } as const);
    if (failed === null || failed.ok) return <HubFrame columns={fits} />;
    return (
      <div className="document-hub" data-columns={1}>
        <h1 className="beta-h2">문서 허브</h1>
        {overview.result === null ? (
          <HubLoading label="다시 불러오고 있어요" />
        ) : (
          <HubFailure code={failed.error} onRetry={refresh} />
        )}
      </div>
    );
  }

  const search = kept ? '' : searchOf(categoryId);
  // PC에서 목록만 열면 첫 글을 보인다. 주소와 방문 기록은 그대로 두고 초점도 옮기지 않는다.
  const previewId = atHome && columns > 1 ? pages.items[0]?.id : undefined;
  const context: HubContext = {
    client,
    categories,
    empty,
    endFirst:
      usage.documentCount > 0
        ? () => {
            setFirstHeld(false);
            refresh();
          }
        : undefined,
    holdFirst,
    denied,
    resume: onResume,
    closeKept: onCloseKept,
    previewId,
    search,
    refresh,
    isNoticeSeen,
    confirmNotice,
    notify,
    hush,
    arrived: location.key !== firstKey,
  };
  // 문서를 연 동안의 h1은 그 문서의 제목이다.
  const HomeTitle = atHome && !empty ? 'h1' : 'h2';
  const picker = { categories, usage, categoryId };
  // 아직 아무것도 없으면 알릴 사용량도 정리할 카테고리도 없다. 첫 글에만 집중하게 한다.
  const untouched = usage.documentCount === 0 && categories.length === 0;
  const usageLine = untouched ? null : (
    <UsageLine
      usage={usage}
      hasCategory={categories.length > 0}
      onManage={() => setManaging(true)}
    />
  );

  return (
    <div className={kept || denied !== null ? undefined : 'dh-workspace'}>
      {kept || denied !== null ? null : (
        <nav className="dh-workspace-nav" aria-label="작업 공간">
          <Link to={DOCUMENT_HUB_PATHS.home} aria-current={atHome ? 'page' : 'location'}>
            문서 허브
          </Link>
          <Link to={BETA_ROUTE_PATHS.connect}>AI 연결</Link>
          <Link to={BETA_ROUTE_PATHS.guide}>지원</Link>
          <Link to={BETA_ROUTE_PATHS.login}>설정</Link>
        </nav>
      )}
      <div ref={rootRef} className="document-hub" data-columns={columns}>
        {columns > 1 ? (
          <button
            type="button"
            className="dh-jump"
            onClick={() =>
              (
                document.getElementById('dh-content') ?? document.getElementById('dh-doc-title')
              )?.focus()
            }
          >
            열린 글로 건너뛰기
          </button>
        ) : null}
        {columns === 3 && denied === null ? (
          <aside className="dh-side" aria-label="카테고리와 저장 공간">
            <CategoryNav {...picker} pathOf={categoryPath} replace={atHome} />
            {usageLine}
          </aside>
        ) : null}
        {kept ? null : (
          <section aria-label="문서 목록" className="dh-main" hidden={columns === 1 && !atHome}>
            <div className="dh-head">
              <HomeTitle id="dh-home-title" tabIndex={-1} className="beta-h3">
                문서 허브
              </HomeTitle>
              {usage.state === 'full' ? (
                // 다 쓴 글을 저장하지 못하는 일이 없도록 시작 전에 막는다. 이유는 아래 안내에 있다.
                <button
                  type="button"
                  className="beta-btn beta-btn-primary"
                  disabled
                  aria-describedby="dh-full"
                >
                  새 문서
                </button>
              ) : empty || denied !== null ? null : (
                <Link
                  className="beta-btn beta-btn-primary"
                  to={`${DOCUMENT_HUB_PATHS.create}${search}`}
                >
                  새 문서
                </Link>
              )}
            </div>
            {columns < 3 && denied === null ? usageLine : null}
            {usage.state === 'full' ? (
              <div id="dh-full" className="beta-alert beta-alert-danger">
                <strong>저장 공간이 가득 찼어요.</strong> 지금 있는 문서는 그대로 읽을 수 있어요. 안
                쓰는 문서를 삭제하면 다시 저장할 수 있어요.
              </div>
            ) : usage.state === 'near_limit' ? (
              <div className="beta-alert beta-alert-warn">
                저장 공간이 얼마 남지 않았어요. 안 쓰는 문서를 정리해 주세요.
              </div>
            ) : null}
            {denied !== null ? (
              <HubFailure code={denied} onRetry={refresh} />
            ) : empty ? null : (
              <DocumentList
                client={client}
                pages={pages}
                categories={categories}
                categoryId={categoryId}
                q={q}
                search={search}
                openId={openId || (previewId ?? '')}
                lead={columns === 1}
                picker={columns < 3 ? <CategorySelect {...picker} onPick={openCategory} /> : null}
                onSearch={searchFor}
                onRetry={refresh}
              />
            )}
          </section>
        )}
        <section
          id="dh-detail"
          className="dh-detail"
          aria-label="문서"
          hidden={columns === 1 && atHome && !empty}
        >
          <Outlet context={context} />
        </section>

        {managing && !kept ? (
          <CategoryDialog
            isNoticeSeen={isNoticeSeen}
            confirmNotice={confirmNotice}
            client={client}
            categories={categories}
            refreshing={overview.result === null}
            onChanged={reloadOverview}
            onShowDocuments={(id) => {
              setManaging(false);
              openCategory(id);
            }}
            onDeleted={(id) => {
              if (id === categoryId) setParams({}, { replace: true });
            }}
            onClose={() => setManaging(false)}
          />
        ) : null}
        {/* 빈 상자는 늘 있고 글자만 바뀐다. 고정 위치라 본문을 밀지 않는다. */}
        <div
          role="status"
          className="dh-toast"
          style={
            toastSpan ? { left: toastSpan.left, width: toastSpan.width, right: 'auto' } : undefined
          }
        >
          <p className="dh-toast-text" data-shown={toastShown ? 'true' : 'false'}>
            {toast?.text ?? ''}
          </p>
        </div>
      </div>
    </div>
  );
}
