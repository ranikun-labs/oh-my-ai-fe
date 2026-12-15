import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';

import { buildConnectSectionPath } from '@/constants/routes';
import {
  DISCONNECT_CONFIG,
  DISCONNECT_SCREEN_COPY,
  confirmRetry,
  createHandoffTransport,
  disconnectScreenOf,
  inspectRetry,
  isDisconnectReady,
  isValidBindingHash,
  isValidDisconnectValue,
  loginForDisconnect,
  resumeDisconnect,
  checkReturnSession,
  type DisconnectScreen,
  type FlowDeps,
  type KeyValueStore,
  type ResumeResult,
  type StartResult,
} from '@/lib/beta-api/disconnect-handoff';

type Phase = 'redirect_to_connect' | 'retry_confirm' | 'busy_retry' | 'login' | DisconnectScreen;

interface ReturnValues {
  interactionUid: string;
  bindingHash: string;
}

// 복귀 fragment 값. 로그인하는 동안 이 화면 메모리에만 둔다. 저장소에 쓰지 않는다.
function parseReturnValues(hash: string): ReturnValues | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const keys = Array.from(params.keys()).sort();
  if (keys.length !== 2 || keys[0] !== 'bindingHash' || keys[1] !== 'interactionUid') return null;
  const interactionUid = params.get('interactionUid');
  const bindingHash = params.get('bindingHash');
  if (!isValidDisconnectValue(interactionUid) || !isValidBindingHash(bindingHash)) return null;
  return { interactionUid, bindingHash };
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

function flowDeps(): FlowDeps {
  return {
    store: safeSessionStore(),
    assign: (url) => window.location.assign(url),
    replaceUrl: (url) => window.history.replaceState(null, '', url),
    now: () => Math.floor(Date.now() / 1000),
  };
}

// 복귀 상태는 렌더링 전에 순수하게 계산한다. 로그인 폼은 로컬 세션 확인을 통과할 때만 보인다.
// 세션이 없으면 로그인 요청 없이 /connect#disconnect로 보낸다. 세션이 오래됐으면 '다시 시도' 버튼만 보인다.
function initialPhase(hash: string): Phase {
  if (hash === '#retry') {
    const check = inspectRetry(flowDeps(), DISCONNECT_CONFIG);
    if (check.kind === 'confirm') return 'retry_confirm';
    if (check.kind === 'no_session') return 'redirect_to_connect';
    return 'unavailable';
  }
  if (parseReturnValues(hash) === null) return 'redirect_to_connect';
  if (!isDisconnectReady(DISCONNECT_CONFIG)) return 'unavailable';
  const session = checkReturnSession(safeSessionStore(), Math.floor(Date.now() / 1000));
  if (session === 'no_session') return 'redirect_to_connect';
  if (session === 'expired') return 'retry_confirm';
  return 'login';
}

const LOGIN_MESSAGE = {
  invalid: '아이디 또는 비밀번호를 확인해 주세요.',
  unavailable: '진행 중이에요. 잠시 후 로그인부터 다시 해 주세요.',
  failed: '요청을 처리하지 못했어요. 다시 시도해 주세요.',
} as const;

// ④ 이동 전 결과를 화면 상태로 바꾼다. 결과 화면은 OAuth 호스트가 맡는다.
function phaseOf(result: ResumeResult): Phase {
  if (result.kind === 'consume_navigating') return 'in_progress';
  if (result.kind === 'restart_required') {
    return result.reason === 'expired' ? 'retry_confirm' : 'redirect_to_connect';
  }
  // ② 503은 "진행 중"으로 안내하고, 사용자가 누를 때만 처음부터 다시 시작한다.
  if (result.kind === 'failed' && result.reason === 'unavailable') return 'busy_retry';
  return disconnectScreenOf(result);
}

export function DisconnectReturnPage() {
  // 상태 값은 state에, fragment 값은 ref에만 둔다(첫 렌더에서 한 번만 읽는다).
  const [phase, setPhase] = useState<Phase>(() => initialPhase(window.location.hash));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valuesRef = useRef<ReturnValues | null | undefined>(undefined);
  if (valuesRef.current === undefined) {
    valuesRef.current = phase === 'login' ? parseReturnValues(window.location.hash) : null;
  }
  const cleared = useRef(false);
  // 동기 잠금. state의 busy는 다시 그려지기 전 연속 제출을 막지 못한다.
  const submitting = useRef(false);

  // 주소의 fragment(#retry 포함)는 렌더링 직후 한 번 지운다.
  useEffect(() => {
    if (cleared.current) return;
    cleared.current = true;
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const clientId = DISCONNECT_CONFIG.clientId ?? '';

  // 사용자가 '다시 시도'를 누른 뒤에만 저장된 키로 ①을 시작한다.
  const confirmNow = () => {
    const result: StartResult | { kind: 'no_session' } = confirmRetry(
      flowDeps(),
      DISCONNECT_CONFIG,
      clientId,
    );
    if (result.kind === 'no_session') {
      setPhase('redirect_to_connect');
      return;
    }
    setPhase(disconnectScreenOf(result));
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = valuesRef.current;
    if (submitting.current || busy || phase !== 'login' || values == null) return;
    submitting.current = true;
    try {
      const form = event.currentTarget;
      const userId = String((form.elements.namedItem('userId') as HTMLInputElement).value);
      const passwordInput = form.elements.namedItem('password') as HTMLInputElement;
      const password = passwordInput.value;
      // 제출한 비밀번호는 바로 지운다.
      passwordInput.value = '';
      // 폼을 연 뒤 세션이 만료됐거나 사라졌으면 로그인 요청을 보내지 않는다(R-01).
      const session = checkReturnSession(safeSessionStore(), Math.floor(Date.now() / 1000));
      if (session !== 'ok') {
        valuesRef.current = null;
        setPhase(session === 'no_session' ? 'redirect_to_connect' : 'retry_confirm');
        return;
      }
      setBusy(true);
      setMessage(null);
      const login = await loginForDisconnect({
        fetch: (url, init) => fetch(url, init),
        approvedHandoffOrigin: DISCONNECT_CONFIG.handoffOrigin,
        userId,
        password,
      });
      if (login.kind !== 'ok') {
        setBusy(false);
        setMessage(LOGIN_MESSAGE[login.kind]);
        return;
      }
      // 토큰은 이 호출 안에서만 쓴다. 한 번 쓴 fragment 값은 비운다.
      valuesRef.current = null;
      const transport = createHandoffTransport({
        fetch: (url, init) => fetch(url, init),
        accessToken: login.accessToken,
        approvedHandoffOrigin: DISCONNECT_CONFIG.handoffOrigin,
      });
      const result = await resumeDisconnect(flowDeps(), DISCONNECT_CONFIG, clientId, transport, {
        pathname: window.location.pathname,
        search: '',
        hash: `#interactionUid=${values.interactionUid}&bindingHash=${values.bindingHash}`,
      });
      setBusy(false);
      setPhase(phaseOf(result));
    } catch {
      // 예외(예: 저장소 접근 실패)도 실패 문구로 안내한다. 값은 메시지에 담지 않는다.
      setBusy(false);
      if (valuesRef.current == null) {
        setPhase('retry_confirm');
      } else {
        setMessage(LOGIN_MESSAGE.failed);
      }
    } finally {
      // 성공·실패·예외 모든 경로에서 잠금을 푼다.
      submitting.current = false;
    }
  };

  if (phase === 'redirect_to_connect') {
    return <Navigate to={buildConnectSectionPath('disconnect')} replace />;
  }
  if (phase === 'login') {
    return (
      <section className="beta-section" aria-labelledby="disconnect-return-title">
        <h1 id="disconnect-return-title" className="beta-h2">
          연결 해제
        </h1>
        <p className="beta-lead">연결 해제를 계속하려면 로그인해 주세요.</p>
        <form className="beta-form" aria-label="연결 해제 로그인" onSubmit={onSubmit}>
          <div className="beta-field">
            <label className="beta-label" htmlFor="disconnect-login-id">
              아이디
            </label>
            <input
              id="disconnect-login-id"
              name="userId"
              className="beta-input"
              autoComplete="username"
              required
              disabled={busy}
            />
          </div>
          <div className="beta-field">
            <label className="beta-label" htmlFor="disconnect-login-password">
              비밀번호
            </label>
            <input
              id="disconnect-login-password"
              name="password"
              type="password"
              className="beta-input"
              autoComplete="current-password"
              required
              disabled={busy}
            />
          </div>
          <button type="submit" className="beta-btn beta-btn-primary" disabled={busy}>
            로그인
          </button>
          {message !== null ? (
            <p className="beta-note" role="status">
              {message}
            </p>
          ) : null}
        </form>
      </section>
    );
  }
  if (phase === 'busy_retry') {
    return (
      <section className="beta-section" aria-labelledby="disconnect-return-title">
        <h1 id="disconnect-return-title" className="beta-h2">
          연결 해제
        </h1>
        <p className="beta-lead" role="status">
          진행 중이에요. 버튼을 누르면 처음부터 다시 시작해요.
        </p>
        <button type="button" className="beta-btn beta-btn-primary" onClick={confirmNow}>
          다시 시작
        </button>
      </section>
    );
  }
  if (phase === 'retry_confirm') {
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
        {DISCONNECT_SCREEN_COPY[phase]}
      </p>
    </section>
  );
}
