import { useSyncExternalStore } from 'react';

// 칸 수가 바뀌는 기준. 여기 한 곳에만 둔다. em이라 브라우저 글자를 키우면 큰 창도 한 칸이 된다.
// 칸 폭과 글자 값은 document-hub.css 맨 위의 --dh-*에 있다.
const TWO_COLUMNS = '(min-width: 56.25em)'; // 900px
const THREE_COLUMNS = '(min-width: 75em)'; // 1200px

const matches = (query: string) =>
  typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
const read = () => (matches(THREE_COLUMNS) ? 3 : matches(TWO_COLUMNS) ? 2 : 1);

function subscribe(changed: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const queries = [TWO_COLUMNS, THREE_COLUMNS].map((query) => window.matchMedia(query));
  queries.forEach((query) => query.addEventListener('change', changed));
  return () => queries.forEach((query) => query.removeEventListener('change', changed));
}

export const useColumns = (): 1 | 2 | 3 => useSyncExternalStore(subscribe, read, () => 1);
