import { useCallback, useRef, useState } from 'react';

import { safely } from '@/lib/document-hub/safely';
import type { DocumentHubClient, DocumentSummary, HubResult } from '@/lib/document-hub/types';

import { useLoad } from './useLoad';

// 한 번에 보이는 개수와 한 번에 읽을 수 있는 최대 개수(서버 계약).
const PAGE = 20;
const PAGE_MAX = 50;

interface Listed {
  items: DocumentSummary[];
  nextCursor: string | null;
}
interface More extends Listed {
  // 어느 목록에 이어 붙인 것인지. 목록이 새로 바뀌면 쓰지 않는다.
  first: HubResult<Listed>;
  state: 'idle' | 'busy' | 'failed';
}

// 문서 목록과 "더 보기". 새로 읽는 동안에는 보이던 목록을 그대로 둔다.
export function useDocumentPages(client: DocumentHubClient, categoryId: string, q: string) {
  const [more, setMore] = useState<More>();
  // 새로 읽을 때도 "더 보기"로 펼친 만큼 다시 읽어 목록이 줄어들지 않게 한다. 이때는 크게 묶어 읽어 요청 수를 줄인다.
  const pages = useRef({ of: '', shown: 0 });
  const readPage = useCallback(
    (cursor: string | null, limit = PAGE) =>
      client.listDocuments({
        categoryId: categoryId || undefined,
        q: q || undefined,
        limit,
        ...(cursor === null ? {} : { cursor }),
      }),
    [client, categoryId, q],
  );
  const load = useCallback(async (): Promise<HubResult<Listed>> => {
    const of = JSON.stringify([categoryId, q]);
    if (pages.current.of !== of) pages.current = { of, shown: 0 };
    const { shown } = pages.current;
    const items: DocumentSummary[] = [];
    let cursor: string | null = null;
    do {
      const rest = cursor === null ? Math.max(shown, PAGE) : shown - items.length;
      const next: HubResult<Listed> = await readPage(cursor, Math.min(rest, PAGE_MAX));
      if (!next.ok) return next;
      items.push(...next.value.items);
      cursor = next.value.nextCursor;
      // 빈 답이 이어지면 더 읽지 않는다.
      if (next.value.items.length === 0) break;
    } while (cursor !== null && items.length < shown);
    return { ok: true, value: { items, nextCursor: cursor } };
  }, [categoryId, q, readPage]);
  const { result, last, reload } = useLoad(load);

  const first = result ?? (last?.ok ? last : null);
  const extra = first !== null && more?.first === first ? more : undefined;
  const known = new Set(first?.ok ? first.value.items.map((item) => item.id) : []);
  const items = first?.ok
    ? [...first.value.items, ...(extra?.items ?? []).filter((item) => !known.has(item.id))]
    : [];
  const cursor = extra ? extra.nextCursor : first?.ok ? first.value.nextCursor : null;

  // 새로 나온 첫 문서의 id를 돌려준다.
  async function loadMore(): Promise<string | undefined> {
    if (first === null || cursor === null || extra?.state === 'busy') return undefined;
    const opened = pages.current;
    const before = { first, items: extra?.items ?? [], nextCursor: cursor };
    setMore({ ...before, state: 'busy' });
    const next = await safely(() => readPage(cursor));
    if (next.ok) opened.shown = items.length + next.value.items.length;
    // 이어 읽을 자리가 더는 맞지 않으면 처음부터 새로 읽는다.
    else if (next.error === 'INVALID_CURSOR') reload();
    // 그사이 다른 목록에서 다시 눌렀으면 그쪽 것을 건드리지 않는다.
    setMore((current) =>
      current?.first !== first
        ? current
        : next.ok
          ? {
              first,
              items: [...before.items, ...next.value.items],
              nextCursor: next.value.nextCursor,
              state: 'idle',
            }
          : { ...before, state: 'failed' },
    );
    return next.ok ? next.value.items[0]?.id : undefined;
  }

  return {
    // null이면 처음 읽는 중이다.
    error: first === null || first.ok ? null : first.error,
    loading: first === null,
    items,
    hasMore: cursor !== null,
    moreState: extra?.state ?? ('idle' as const),
    loadMore,
    reload,
  };
}

export type DocumentPages = ReturnType<typeof useDocumentPages>;
