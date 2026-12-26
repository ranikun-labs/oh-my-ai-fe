import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { holdHistory } from '@/lib/document-hub/history-gate';

type Exit = { kind: 'path'; to: string } | { kind: 'history'; delta: number };

// 링크가 아닌 것(선택 칸 등)으로 옮기기 전에 부른다. 쓰던 글이 있으면 묻고 true를 돌려준다.
let asker: ((to: string) => void) | null = null;
export function askBeforeLeaving(to: string): boolean {
  asker?.(to);
  return asker !== null;
}

// 저장하지 않은 글이 화면에 있는지.
export const hasUnsavedText = () => asker !== null;

// 찾기 말과 카테고리는 옆 목록만 바꾸므로 같은 화면으로 본다.
function pageOf(url: { pathname: string; search: string }) {
  const rest = new URLSearchParams(url.search);
  rest.delete('category');
  rest.delete('q');
  return `${url.pathname}?${rest}`;
}

const historyIndex = () => (window.history.state as { idx?: number } | null)?.idx;

// 쓰던 글이 있을 때 화면을 떠나는 모든 길을 한 번 멈춘다.
// 이 앱은 BrowserRouter라 useBlocker를 쓸 수 없다(데이터 라우터 전용). 라우터를 바꾸지 않고 같은 방식을 쓴다.
// - 링크: 라우터보다 먼저 클릭을 받아 멈춘다.
// - 뒤로·앞으로 가기: 라우터가 모르게 원래 자리로 되돌린다. 화면이 그대로라 쓰던 글도 남는다.
// - 탭 닫기·새로고침·다른 사이트: 브라우저의 기본 확인창에 맡긴다.
export function useLeaveGuard(active: boolean) {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [exit, setExit] = useState<Exit | null>(null);
  const leaving = useRef(false);

  useEffect(() => {
    if (!active) return;
    leaving.current = false;
    const here = pageOf(window.location);
    let index = historyIndex();
    const samePage = (url: { pathname: string; search: string }) => pageOf(url) === here;
    const ask = (to: string) => setExit({ kind: 'path', to });

    function onClick(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!link?.href || (link.target !== '' && link.target !== '_self')) return;
      const url = new URL(link.href);
      // 본문으로 건너뛰기 같은 화면 안 이동은 그대로 둔다. 다른 사이트는 beforeunload가 맡는다.
      if (url.origin !== window.location.origin || samePage(url)) return;
      event.preventDefault();
      event.stopPropagation();
      setExit({ kind: 'path', to: `${url.pathname}${url.search}${url.hash}` });
    }

    function onPopState(event: PopStateEvent) {
      if (leaving.current) return;
      const landed = historyIndex();
      if (samePage(window.location)) {
        // 되돌아온 자리다. 라우터는 떠난 적이 없으므로 알리지 않는다.
        if (landed !== undefined && landed === index) event.stopImmediatePropagation();
        else index = landed ?? index;
        return;
      }
      event.stopImmediatePropagation();
      const delta = landed !== undefined && index !== undefined ? landed - index : -1;
      window.history.go(-delta);
      setExit({ kind: 'history', delta });
    }

    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();

    asker = ask;
    document.addEventListener('click', onClick, true);
    const releaseHistory = holdHistory(onPopState);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      if (asker === ask) asker = null;
      document.removeEventListener('click', onClick, true);
      releaseHistory();
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [active, pathname, search]);

  return {
    asking: exit !== null,
    ask: (to: string) => setExit({ kind: 'path', to }),
    stay: () => setExit(null),
    leave: () => {
      if (exit === null) return;
      leaving.current = true;
      if (exit.kind === 'history') window.history.go(exit.delta);
      else void navigate(exit.to);
    },
  };
}
