// 해제 흐름의 브라우저 의존(세션 저장소·최상위 이동·주소 정리)을 한곳에 모은다.
// 복귀 화면(DisconnectReturnPage)과 연결 화면(/connect)의 해제 시작이 같은 구현을 쓴다.
import type { FlowDeps, KeyValueStore } from '@/lib/beta-api/disconnect-handoff';

// 세션 저장소. 저장 실패(사생활 보호 모드 등)는 값이 없는 것으로 본다.
export function safeSessionStore(): KeyValueStore {
  const empty: KeyValueStore = {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  };
  try {
    const store = window.sessionStorage;
    return {
      getItem: (key) => store.getItem(key),
      setItem: (key, value) => store.setItem(key, value),
      removeItem: (key) => store.removeItem(key),
    };
  } catch {
    return empty;
  }
}

export function flowDeps(): FlowDeps {
  return {
    store: safeSessionStore(),
    assign: (url) => window.location.assign(url),
    replaceUrl: (url) => window.history.replaceState(null, '', url),
    now: () => Math.floor(Date.now() / 1000),
  };
}
