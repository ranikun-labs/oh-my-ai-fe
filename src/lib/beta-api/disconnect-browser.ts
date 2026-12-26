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

// 저장이 막혔을 때 시작 경로가 던지는 오류. 저장 없이 최상위 이동하면 복귀 뒤 키를 잃어 해제를 끝낼 수 없으므로 조용히 넘기지 않는다.
export class StorageBlockedError extends Error {
  constructor(cause: unknown) {
    super('sessionStorage is blocked', { cause });
    this.name = 'StorageBlockedError';
  }
}

// 시작 경로 전용. safeSessionStore와 달리 접근·쓰기 실패를 값 없음으로 바꾸지 않고 StorageBlockedError로 알린다.
// 다른 저장 방식(쿠키·메모리)으로 우회하지 않는다.
export function startFlowDeps(): FlowDeps {
  let store: Storage;
  try {
    store = window.sessionStorage;
  } catch (error) {
    throw new StorageBlockedError(error);
  }
  const strict: KeyValueStore = {
    getItem: (key) => {
      try {
        return store.getItem(key);
      } catch (error) {
        throw new StorageBlockedError(error);
      }
    },
    setItem: (key, value) => {
      try {
        store.setItem(key, value);
      } catch (error) {
        throw new StorageBlockedError(error);
      }
    },
    removeItem: (key) => {
      try {
        store.removeItem(key);
      } catch (error) {
        throw new StorageBlockedError(error);
      }
    },
  };
  return {
    ...flowDeps(),
    store: strict,
  };
}

export function flowDeps(): FlowDeps {
  return {
    store: safeSessionStore(),
    assign: (url) => window.location.assign(url),
    replaceUrl: (url) => window.history.replaceState(null, '', url),
    now: () => Math.floor(Date.now() / 1000),
  };
}
