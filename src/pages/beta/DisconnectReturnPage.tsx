import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router';

import { buildConnectSectionPath } from '@/constants/routes';
import {
  DISCONNECT_CONFIG,
  DISCONNECT_SCREEN_COPY,
  confirmRetry,
  createHandoffTransport,
  disconnectScreenOf,
  inspectRetry,
  readDisconnectAccessToken,
  resumeDisconnect,
  type DisconnectScreen,
  type FlowDeps,
  type KeyValueStore,
  type StartResult,
} from '@/lib/beta-api/disconnect-handoff';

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

function flowDeps(): FlowDeps {
  return {
    store: safeSessionStore(),
    assign: (url) => window.location.assign(url),
    replaceUrl: (url) => window.history.replaceState(null, '', url),
    now: () => Math.floor(Date.now() / 1000),
  };
}

type Outcome = 'pending' | 'redirect_to_connect' | 'retry_confirm' | DisconnectScreen;

// 복귀 값 처리.
// #retry: 읽자마자 지운다. 저장된 키가 없으면 /connect#disconnect로 보낸다. 저장된 키가 있으면 자동으로 이동하지 않고 '다시 시도' 버튼을 보인다.
// fragment 값: ②를 하고 ④로 이동한다. 값이 틀리거나 없으면 /connect#disconnect로 보낸다.
async function runReturn(): Promise<Outcome> {
  const { pathname, search, hash } = window.location;
  const clientId = DISCONNECT_CONFIG.clientId ?? '';
  if (hash === '#retry') {
    window.history.replaceState(null, '', pathname);
    const check = inspectRetry(flowDeps(), DISCONNECT_CONFIG);
    if (check.kind === 'confirm') return 'retry_confirm';
    if (check.kind === 'no_session') return 'redirect_to_connect';
    return 'unavailable';
  }
  const token = readDisconnectAccessToken();
  if (token === null) {
    // 토큰이 없으면 ②를 하지 않는다. fragment만 지우고 준비 중으로 둔다.
    window.history.replaceState(null, '', pathname);
    return 'unavailable';
  }
  const transport = createHandoffTransport({
    fetch: (url, init) => fetch(url, init),
    accessToken: token,
    approvedHandoffOrigin: DISCONNECT_CONFIG.handoffOrigin,
  });
  const result = await resumeDisconnect(flowDeps(), DISCONNECT_CONFIG, clientId, transport, {
    pathname,
    search,
    hash,
  });
  if (result.kind === 'restart_required') return 'redirect_to_connect';
  return disconnectScreenOf(result);
}

export function DisconnectReturnPage() {
  // fragment나 #retry가 없으면 바로 /connect#disconnect로 보낸다.
  const [outcome, setOutcome] = useState<Outcome>(() =>
    window.location.hash.length > 1 ? 'pending' : 'redirect_to_connect',
  );
  // StrictMode의 이중 실행에서도 ②와 ④는 한 번만 보낸다. 결과 promise를 재사용하고, 정리 단계에서 결과를 버리지 않는다.
  const runRef = useRef<Promise<Outcome> | null>(null);

  useEffect(() => {
    if (outcome !== 'pending') return;
    if (runRef.current === null) runRef.current = runReturn();
    void runRef.current.then(setOutcome);
  }, [outcome]);

  // 사용자가 '다시 시도'를 누른 뒤에만 저장된 키로 ①을 시작한다.
  const confirmNow = () => {
    const result: StartResult | { kind: 'no_session' } = confirmRetry(
      flowDeps(),
      DISCONNECT_CONFIG,
      DISCONNECT_CONFIG.clientId ?? '',
    );
    if (result.kind === 'no_session') {
      setOutcome('redirect_to_connect');
      return;
    }
    setOutcome(disconnectScreenOf(result));
  };

  if (outcome === 'redirect_to_connect') {
    return <Navigate to={buildConnectSectionPath('disconnect')} replace />;
  }
  if (outcome === 'pending') return null;
  if (outcome === 'retry_confirm') {
    return (
      <section className="beta-section" aria-labelledby="disconnect-return-title">
        <h1 id="disconnect-return-title" className="beta-h2">
          연결 해제
        </h1>
        <p className="beta-lead">이전 연결 해제를 다시 시도할까요? 버튼을 누르면 시작해요.</p>
        <button type="button" className="beta-btn beta-btn-primary" onClick={confirmNow}>
          다시 시도
        </button>
      </section>
    );
  }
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
