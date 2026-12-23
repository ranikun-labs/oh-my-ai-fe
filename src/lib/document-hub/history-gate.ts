// 뒤로·앞으로 가기를 라우터보다 먼저 받는 자리(RPL-633).
// 창에 오는 popstate는 등록한 순서대로 불린다. 라우터가 먼저 들으면 쓰던 화면이 이미 사라지므로, 앱을 그리기 전에 한 번 등록한다.
type Handler = (event: PopStateEvent) => void;
let current: Handler | null = null;

export function installHistoryGate(): void {
  window.addEventListener('popstate', (event) => current?.(event));
}

// 막을 화면이 있는 동안만 처리한다. 해제 함수를 돌려준다.
export function holdHistory(handler: Handler): () => void {
  current = handler;
  return () => {
    if (current === handler) current = null;
  };
}
