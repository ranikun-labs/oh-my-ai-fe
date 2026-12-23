import { useCallback, useRef, useState } from 'react';

import { safely } from '@/lib/document-hub/safely';
import type { DocumentHubClient, DocumentSummary, HubResult } from '@/lib/document-hub/types';

import { useLoad } from './useLoad';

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
  // 새로 읽을 때도 "더 보기"로 펼친 만큼 다시 읽어 목록이 줄어들지 않게 한다.
  const pages = useRef({ of: '', count: 1 });
  const readPage = useCallback(
    (cursor: string | null) =>
      client.listDocuments({
        categoryId: categoryId || undefined,
        q: q || undefined,
        ...(cursor === null ? {} : { cursor }),
      }),
    [client, categoryId, q],
  );
  const load = useCallback(async (): Promise<HubResult<Listed>> => {
    const of = JSON.stringify([categoryId, q]);
    if (pages.current.of !== of) pages.current = { of, count: 1 };
    const { count } = pages.current;
    const items: DocumentSummary[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < count; page += 1) {
      const next: HubResult<Listed> = await readPage(cursor);
      if (!next.ok) return next;
      items.push(...next.value.items);
      cursor = next.value.nextCursor;
      if (cursor === null) break;
    }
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
    if (next.ok) opened.count += 1;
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
