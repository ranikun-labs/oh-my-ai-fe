import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router';

import { buildConnectSectionPath } from '@/constants/routes';
import {
  DISCONNECT_CONFIG,
  DISCONNECT_SCREEN_COPY,
  createHandoffTransport,
  disconnectScreenOf,
  resumeDisconnect,
  type DisconnectScreen,
  type KeyValueStore,
} from '@/lib/beta-api/disconnect-handoff';

// 해제 복귀 화면(/oauth/disconnect). ①의 303이 #interactionUid·#bindingHash를 fragment로 돌려보내면 ②를 하고 ④로 이동한다.
// 결과(완료 포함)는 OAuth 호스트 화면이 맡는다. 이 화면은 "완료"를 표시하지 않는다.
// 액세스 토큰 출처는 Identity 계약에서 아직 정해지지 않았다. 그래서 값이 없으면 ②를 하지 않고 준비 중으로 둔다.
export function readDisconnectAccessToken(): string | null {
  return null;
}

// 세션 저장소. 저장 실패(사생활 보호 모드 등)는 값이 없는 것으로 본다.
function safeSessionStore(): KeyValueStore {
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

type Outcome = 'pending' | 'redirect_to_connect' | DisconnectScreen;

export function DisconnectReturnPage() {
  // fragment가 없으면 바로 /connect#disconnect로 보낸다.
  const [outcome, setOutcome] = useState<Outcome>(() =>
    window.location.hash.length > 1 ? 'pending' : 'redirect_to_connect',
  );

  // StrictMode의 이중 실행에서도 ②와 ④는 한 번만 보낸다.
  const started = useRef(false);

  useEffect(() => {
    if (outcome !== 'pending' || started.current) return;
    started.current = true;
    let cancelled = false;
    const token = readDisconnectAccessToken();
    const location = {
      pathname: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
    };
    const transport = createHandoffTransport({
      fetch: (url, init) => fetch(url, init),
      accessToken: token ?? '',
      approvedHandoffOrigin: DISCONNECT_CONFIG.handoffOrigin,
    });
    const run = async () => {
      if (token === null) {
        // 토큰이 없으면 fragment만 지우고 준비 중으로 둔다.
        window.history.replaceState(null, '', location.pathname);
        return 'unavailable' as const;
      }
      const result = await resumeDisconnect(
        {
          store: safeSessionStore(),
          assign: (url) => window.location.assign(url),
          replaceUrl: (url) => window.history.replaceState(null, '', url),
          now: () => Math.floor(Date.now() / 1000),
        },
        DISCONNECT_CONFIG,
        DISCONNECT_CONFIG.clientId ?? '',
        transport,
        location,
      );
      if (result.kind === 'restart_required') return 'redirect' as const;
      return disconnectScreenOf(result);
    };
    run().then((next) => {
      if (cancelled) return;
      setOutcome(next === 'redirect' ? 'redirect_to_connect' : next);
    });
    return () => {
      cancelled = true;
    };
  }, [outcome]);

  if (outcome === 'redirect_to_connect') {
    return <Navigate to={buildConnectSectionPath('disconnect')} replace />;
  }
  if (outcome === 'pending') return null;
  return (
    <section className="beta-section" aria-labelledby="disconnect-return-title">
      <h1 id="disconnect-return-title" className="beta-h2">
        연결 해제
      </h1>
      <p className="beta-lead" role="status">
        {DISCONNECT_SCREEN_COPY[outcome]}
      </p>
    </section>
  );
}
