import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

// 기다리는 동안 누른 단추가 잠기면 브라우저가 초점을 문서 처음으로 돌린다. 끝나면 그 단추로 돌려준다.
// 단추가 사라졌으면 instead로 옮긴다. 그사이 사람이 다른 곳으로 옮긴 초점은 건드리지 않는다.
export function useReturnFocus(waiting: boolean, instead?: RefObject<HTMLElement | null>) {
  const locked = useRef<HTMLElement | null>(null);
  const waited = useRef(false);
  // 화면을 바꾸는 도중에 초점이 빠지므로 effect에서 보면 이미 늦다. 잠겨서 초점을 잃는 순간에 적어 둔다.
  useEffect(() => {
    const note = ({ target }: FocusEvent) => {
      if (target instanceof HTMLElement && target.matches(':disabled')) locked.current = target;
    };
    document.addEventListener('focusout', note);
    return () => document.removeEventListener('focusout', note);
  }, []);
  useLayoutEffect(() => {
    if (waiting) {
      waited.current = true;
      return;
    }
    if (!waited.current) return;
    waited.current = false;
    const from = locked.current;
    locked.current = null;
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const back = from?.isConnected ? from : instead?.current;
    back?.focus({ preventScroll: true });
  }, [waiting, instead]);
}
