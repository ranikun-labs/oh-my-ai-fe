import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import { buildDocumentCreatePath, buildDocumentPath } from '@/constants/routes';
import { safely } from '@/lib/document-hub/safely';
import type { DocumentHubClient, DocumentSummary, HubResult } from '@/lib/document-hub/types';

import { CategoryDialog } from './CategoryDialog';
import { errorText, formatDay } from './copy';
import { HubFailure, HubLoading, UsageMeter } from './parts';
import { useLoad } from './useLoad';

const SEARCH_WAIT_MS = 300;

type Page = HubResult<{ items: DocumentSummary[]; nextCursor: string | null }>;

export function HubMainPage({ client }: { client: DocumentHubClient }) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const categoryId = params.get('category') ?? '';
  const q = params.get('q') ?? '';
  const [text, setText] = useState(q);
  const [managing, setManaging] = useState(false);
  const [more, setMore] = useState<{
    first: Page;
    items: DocumentSummary[];
    cursor: string | null;
  }>();
  const [moreState, setMoreState] = useState<'idle' | 'busy' | 'failed'>('idle');

  const loadOverview = useCallback(async () => {
    const [categories, usage] = await Promise.all([client.listCategories(), client.getUsage()]);
    if (!categories.ok) return categories;
    if (!usage.ok) return usage;
    return { ok: true, value: { categories: categories.value.items, usage: usage.value } } as const;
  }, [client]);
  const loadDocuments = useCallback(
    () => client.listDocuments({ categoryId: categoryId || undefined, q: q || undefined }),
    [client, categoryId, q],
  );
  const overview = useLoad(loadOverview);
  const documents = useLoad(loadDocuments);

  const update = useCallback(
    (name: 'category' | 'q', value: string) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (value) next.set(name, value);
          else next.delete(name);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  // 글자를 칠 때마다 찾지 않고, 잠깐 멈추면 찾는다.
  useEffect(() => {
    const word = text.trim();
    if (word === q) return;
    const timer = setTimeout(() => update('q', word), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [text, q, update]);

  function reloadAll() {
    overview.reload();
    documents.reload();
  }

  const shown = overview.result ?? overview.last;
  if (shown === null) return <HubLoading label="문서 허브를 불러오고 있어요" />;
  if (!shown.ok)
    return (
      <>
        <h1 className="beta-h2">문서 허브</h1>
        {overview.result === null ? (
          <HubLoading label="다시 불러오고 있어요" />
        ) : (
          <HubFailure code={shown.error} onRetry={reloadAll} />
        )}
      </>
    );

  const { categories, usage } = shown.value;
  const names = new Map(categories.map((category) => [category.id, category.name]));
  const first = documents.result;
  const extra = first !== null && more?.first === first ? more : undefined;
  const items = first?.ok ? [...first.value.items, ...(extra?.items ?? [])] : [];
  const cursor = extra ? extra.cursor : first?.ok ? first.value.nextCursor : null;
  const full = usage.state === 'full';
  const notice = (state as { notice?: string } | null)?.notice;

  async function loadMore() {
    if (first === null || cursor === null || moreState === 'busy') return;
    setMoreState('busy');
    const next = await safely(() =>
      client.listDocuments({
        categoryId: categoryId || undefined,
        q: q || undefined,
        cursor,
      }),
    );
    setMoreState(next.ok ? 'idle' : 'failed');
    if (next.ok)
      setMore({
        first,
        items: [...(extra?.items ?? []), ...next.value.items],
        cursor: next.value.nextCursor,
      });
  }

  return (
    <>
      <div className="dh-head">
        <div>
          <h1 className="beta-h2">문서 허브</h1>
          <p className="dh-sub">AI와 만든 글을 모아 두고 다시 꺼내 써요.</p>
        </div>
        {full ? (
          // 다 쓴 글을 저장하지 못하는 일이 없도록 시작 전에 막는다. 이유는 아래 안내에 있다.
          <button
            type="button"
            className="beta-btn beta-btn-primary"
            disabled
            aria-describedby="dh-full"
          >
            새 문서
          </button>
        ) : usage.documentCount > 0 ? (
          <Link className="beta-btn beta-btn-primary" to={buildDocumentCreatePath(categoryId)}>
            새 문서
          </Link>
        ) : null}
      </div>
      {notice ? (
        <p className="beta-alert" role="status">
          {notice}
        </p>
      ) : null}
      {full ? (
        <div id="dh-full" className="beta-alert beta-alert-danger">
          <strong>저장 공간이 가득 찼어요.</strong> 지금 있는 문서는 그대로 읽을 수 있어요. 안 쓰는
          문서를 삭제하면 다시 저장할 수 있어요.
        </div>
      ) : usage.state === 'near_limit' ? (
        <div className="beta-alert beta-alert-warn">
          저장 공간이 얼마 남지 않았어요. 안 쓰는 문서를 정리해 주세요.
        </div>
      ) : null}

      <div className="dh-layout">
        <aside className="dh-side">
          <UsageMeter usage={usage} />
          {categories.length > 0 ? (
            <nav aria-label="카테고리" className="dh-categories">
              <button
                type="button"
                aria-pressed={categoryId === ''}
                onClick={() => update('category', '')}
              >
                전체 <span>{usage.documentCount}</span>
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={categoryId === category.id}
                  onClick={() => update('category', category.id)}
                >
                  {category.name} <span>{category.documentCount}</span>
                </button>
              ))}
            </nav>
          ) : null}
          <button type="button" className="dh-text-btn" onClick={() => setManaging(true)}>
            {categories.length > 0 ? '카테고리 관리' : '카테고리 만들기'}
          </button>
        </aside>

        <section aria-label="문서 목록" className="dh-main">
          {usage.documentCount > 0 ? (
            <div className="dh-search">
              <label className="beta-sr-only" htmlFor="dh-search">
                제목으로 찾기
              </label>
              <input
                id="dh-search"
                type="search"
                className="beta-input"
                placeholder="제목으로 찾기"
                maxLength={100}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
          ) : null}
          {first === null ? (
            <HubLoading label="문서를 불러오고 있어요" />
          ) : !first.ok ? (
            <HubFailure code={first.error} onRetry={reloadAll} />
          ) : items.length === 0 ? (
            <div className="dh-empty">
              {usage.documentCount === 0 ? (
                <>
                  <h2 className="beta-h3">첫 문서를 만들어 보세요</h2>
                  <p>AI가 써 준 답변을 붙여 넣으면 나중에 다시 꺼내 볼 수 있어요.</p>
                  <Link
                    className="beta-btn beta-btn-primary"
                    to={buildDocumentCreatePath(categoryId)}
                  >
                    새 문서
                  </Link>
                </>
              ) : q ? (
                <>
                  <h2 className="beta-h3">찾는 문서가 없어요</h2>
                  <p>제목에 들어간 낱말로 찾아요. 본문은 찾지 않아요.</p>
                  <button
                    type="button"
                    className="beta-btn beta-btn-second"
                    onClick={() => {
                      setText('');
                      update('q', '');
                    }}
                  >
                    검색어 지우기
                  </button>
                </>
              ) : (
                <>
                  <h2 className="beta-h3">이 카테고리에는 문서가 없어요</h2>
                  <p>새 문서를 쓰거나 다른 문서를 옮겨 오세요.</p>
                </>
              )}
            </div>
          ) : (
            <>
              <p className="dh-order">최근 수정순</p>
              <ul className="dh-list">
                {items.map((item) => (
                  <li key={item.id}>
                    <Link to={buildDocumentPath(item.id)}>
                      <strong>{item.title}</strong>
                      <span>
                        {[
                          names.get(item.categoryId),
                          formatDay(item.updatedAt),
                          item.source === 'mcp' ? 'AI가 저장' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {moreState === 'failed' ? (
                <p className="beta-note" role="alert">
                  {errorText('TEMPORARILY_UNAVAILABLE')}
                </p>
              ) : null}
              {cursor !== null ? (
                <button
                  type="button"
                  className="beta-btn beta-btn-second"
                  disabled={moreState === 'busy'}
                  onClick={() => void loadMore()}
                >
                  더 보기
                </button>
              ) : null}
            </>
          )}
        </section>
      </div>

      {managing ? (
        <CategoryDialog
          client={client}
          categories={categories}
          refreshing={overview.result === null}
          onChanged={overview.reload}
          onShowDocuments={(id) => {
            setManaging(false);
            update('category', id);
          }}
          onDeleted={(id) => {
            if (id === categoryId) update('category', '');
          }}
          onClose={() => setManaging(false)}
        />
      ) : null}
    </>
  );
}
