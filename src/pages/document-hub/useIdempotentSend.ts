import { useCallback, useRef } from 'react';

import type { DocumentHubErrorCode, HubResult } from '@/lib/document-hub/types';

// 이 답이 오면 그 키로는 다시 만들 수 없다. 키로 만든 것이 이미 지워졌거나 키가 다른 내용에 쓰였다.
const SPENT: DocumentHubErrorCode[] = [
  'CATEGORY_NOT_FOUND',
  'DOCUMENT_NOT_FOUND',
  'IDEMPOTENCY_KEY_REUSED',
];

// 만들기 요청에 키를 붙여 보낸다. 실패했거나 응답을 못 받고 같은 내용을 다시 보내면 같은 키를 쓴다(두 번 만들지 않는다).
// 성공하면 키를 버린다. 만든 것을 지우고 같은 내용으로 다시 만들 때 예전 결과가 돌아오지 않게 한다.
export function useIdempotentSend() {
  const last = useRef<{ body: string; key: string } | null>(null);
  return useCallback(async <T>(body: unknown, send: (key: string) => Promise<HubResult<T>>) => {
    const text = JSON.stringify(body);
    if (last.current?.body !== text) last.current = { body: text, key: crypto.randomUUID() };
    const result = await send(last.current.key);
    if (result.ok || SPENT.includes(result.error)) last.current = null;
    return result;
  }, []);
}
