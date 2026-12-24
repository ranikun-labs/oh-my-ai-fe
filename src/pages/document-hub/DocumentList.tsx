import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigationType } from 'react-router';

import { buildDocumentPath } from '@/constants/routes';
import type { Category, DocumentHubClient, DocumentSummary } from '@/lib/document-hub/types';

import { dayGroup, errorText, formatDay } from './copy';
import { isTyping } from './hub-context';
import { LatestDocument } from './LatestDocument';
import { HubFailure, HubLoading } from './parts';
import type { DocumentPages } from './useDocumentPages';
import { useReturnFocus } from './useReturnFocus';

const SEARCH_WAIT_MS = 300;

interface DocumentListProps {
  client: DocumentHubClient;
  pages: DocumentPages;
  categories: Category[];
  categoryId: string;
  q: string;
  // 고른 카테고리와 찾기 말. 문서 링크에 이어 붙인다.
  search: string;
  // 옆 칸에 열린 문서.
  openId: string;
  // 참이면 가장 최근 글을 크게 보인다. 한 칸일 때만 쓴다.
  lead: boolean;
  picker: ReactNode;
  onSearch: (value: string) => void;
  onRetry: () => void;
}

export function DocumentList(props: DocumentListProps) {
  const { client, pages, categories, categoryId, q, search, openId, picker } = props;
  const { onSearch, onRetry } = props;
  const [text, setText] = useState(q);
  const [seenQ, setSeenQ] = useState(q);
  const [fresh, setFresh] = useState<string>();
  const moved = useNavigationType();

  // 뒤로 가기나 메뉴로 찾기 말이 바뀌면 입력칸도 맞춘다. 내가 친 글자는 REPLACE로 오므로 덮지 않는다.
  if (q !== seenQ) {
    setSeenQ(q);
    if (moved !== 'REPLACE') setText(q);
  }

  // 글자를 칠 때마다 찾지 않고, 잠깐 멈추면 찾는다.
  useEffect(() => {
    const word = text.trim();
    if (word === q) return;
    const timer = setTimeout(() => onSearch(word), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [text, q, onSearch]);

  useReturnFocus(pages.moreState === 'busy');
  // 더 보기를 누르면 새로 나온 첫 문서로 초점을 옮긴다. 그사이 다른 칸으로 갔으면 그대로 둔다.
  const focused = useRef<string>(undefined);
  useEffect(() => {
    if (fresh === undefined || focused.current === fresh) return;
    focused.current = fresh;
    const elsewhere = document.getElementById('dh-detail')?.contains(document.activeElement);
    if (!elsewhere && !isTyping()) document.getElementById(`dh-item-${fresh}`)?.focus();
  }, [fresh]);

  const names = new Map(categories.map((category) => [category.id, category.name]));
  const metaOf = (item: DocumentSummary) =>
    [
      names.get(item.categoryId),
      formatDay(item.updatedAt),
      item.source === 'mcp' ? 'AI가 저장' : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const pathOf = (item: DocumentSummary) => `${buildDocumentPath(item.id)}${search}`;
  const latest = props.lead && categoryId === '' && q === '' ? pages.items[0] : undefined;
  const rows = latest ? pages.items.slice(1) : pages.items;
  const groups = (['오늘', '지난 7일', '그 전'] as const)
    .map((name) => ({ name, items: rows.filter((item) => dayGroup(item.updatedAt) === name) }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {latest ? (
        <LatestDocument
          key={`${latest.id}:${latest.version}`}
          client={client}
          item={latest}
          to={pathOf(latest)}
          meta={metaOf(latest)}
        />
      ) : null}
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
        {picker}
      </div>
      {pages.loading ? (
        <HubLoading label="문서를 불러오고 있어요" />
      ) : pages.error ? (
        <HubFailure code={pages.error} onRetry={onRetry} />
      ) : pages.items.length === 0 ? (
        <div className="dh-empty">
          {q ? (
            <>
              <h2 className="beta-h3">찾는 문서가 없어요</h2>
              <p>제목에 들어간 낱말로 찾아요. 본문은 찾지 않아요.</p>
              <button
                type="button"
                className="beta-btn beta-btn-second"
                onClick={() => {
                  setText('');
                  onSearch('');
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
          {groups.map((group) => (
            <Fragment key={group.name}>
              <h2 className="dh-order">{group.name}</h2>
              <ul className="dh-list">
                {group.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      id={`dh-item-${item.id}`}
                      to={pathOf(item)}
                      aria-current={item.id === openId ? 'page' : undefined}
                    >
                      <strong>{item.title}</strong>
                      <span>{metaOf(item)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Fragment>
          ))}
          {pages.moreState === 'failed' ? (
            <p className="beta-note" role="alert">
              {errorText('TEMPORARILY_UNAVAILABLE')}
            </p>
          ) : null}
          {pages.hasMore ? (
            <button
              type="button"
              className="beta-btn beta-btn-second"
              disabled={pages.moreState === 'busy'}
              onClick={() => void pages.loadMore().then(setFresh)}
            >
              더 보기
            </button>
          ) : null}
        </>
      )}
    </>
  );
}
