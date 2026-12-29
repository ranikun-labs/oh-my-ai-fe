import { useSyncExternalStore } from 'react';

// 찾기 말은 주소(URL)와 브라우저 저장소(localStorage, sessionStorage)에 두지 않는다.
// 주소에 있으면 방문 기록에 남고 새로고침 때 웹 서버로 전송되므로, 이 탭의 메모리에만 둔다.
// 새로고침하거나 허브를 떠나면 사라지고, 문서를 열었다 돌아오는 동안은 남는다.
let text = '';
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const read = () => text;

// 설정 함수는 늘 같은 참조라서, 검색 입력의 지연 효과가 렌더마다 다시 시작되지 않는다.
export function setSearchText(next: string) {
  if (next === text) return;
  text = next;
  listeners.forEach((listener) => listener());
}

export function useSearchText(): [string, typeof setSearchText] {
  const current = useSyncExternalStore(subscribe, read, read);
  return [current, setSearchText];
}

// 허브 화면을 떠날 때 비운다. 다음에 들어오면 빈 찾기부터 시작한다.
export function clearSearchText() {
  setSearchText('');
}
