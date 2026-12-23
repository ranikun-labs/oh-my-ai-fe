import { useCallback, useRef } from 'react';

// 같은 내용을 다시 보내면 같은 키를 쓴다(응답을 못 받고 다시 눌러도 두 번 만들지 않는다). 내용이 바뀌면 새 키다.
export function useIdempotencyKey() {
  const last = useRef<{ body: string; key: string } | null>(null);
  return useCallback((body: unknown) => {
    const text = JSON.stringify(body);
    if (last.current?.body !== text) last.current = { body: text, key: crypto.randomUUID() };
    return last.current.key;
  }, []);
}
