import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { GoogleDisconnectConfirm, GoogleRelogin } from '@/components/beta/GoogleDisconnectConfirm';
import { GoogleTermsDisconnect } from '@/components/beta/GoogleTermsDisconnect';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { Input } from '@/components/ui/input';
import { OFFICIAL_APPS_COPY, disconnectAppName } from '@/constants/official-apps-copy';
import { LOGIN_FAILED_NOTICE, LOGIN_FAILED_VERIFY_LINK } from '@/constants/devai-auth-copy';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';
import { useServerWait } from '@/components/beta/useServerWait';
import { flowDeps, safeSessionStore } from '@/lib/beta-api/disconnect-browser';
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
  startedClientId,
  type DisconnectScreen,
  type ResumeResult,
  type StartResult,
} from '@/lib/beta-api/disconnect-handoff';
import { readGoogleDisconnect } from '@/lib/beta-api/google-disconnect';
import { rateLimitedText } from '@/lib/beta-api/rate-limit';
import { WAKE_FLOW_ENABLED, createWakeTransport } from '@/lib/beta-api/wake';
import { verifyLinkState } from '@/pages/beta/emailVerificationHandoff';

// waking: 서버 준비 대기 중. wake_retry·wake_rate_limited: 대기가 끝나 다시 시도를 누를 수 있는 상태.
type Phase =
  | 'redirect_to_connect'
  | 'retry_confirm'
  | 'busy_retry'
  | 'login'
  | 'google_relogin'
  | 'waking'
  | 'wake_retry'
  | 'wake_delayed'
  | 'wake_rate_limited'
  | 'app_refused'
  | DisconnectScreen;

const WAKE_READY_MESSAGE = '서버가 준비됐어요. 다시 로그인해 주세요.';
// 대기가 끝나 다시 시도를 누를 때의 안내. 준비 지연(9분 초과)과 기동 요청 실패를 구분한다.
const WAKE_RETRY_COPY = {
  rate: '요청이 많아요. 잠시 후 다시 시도해 주세요.',
  delay: '준비 지연: 서버 준비가 9분을 넘었어요. 다시 시도해 주세요.',
  fail: '서버를 깨우지 못했어요. 다시 시도해 주세요.',
} as const;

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
  invalid: LOGIN_FAILED_NOTICE,
  unavailable: '진행 중이에요. 잠시 후 로그인부터 다시 해 주세요.',
  failed: '요청을 처리하지 못했어요. 다시 시도해 주세요.',
  // CSRF·Origin 거부다. 계정 문제가 아니므로 계정 상태를 말하지 않는다. 서버 준비를 기다리지도 않는다.
  forbidden: '요청을 처리하지 못했어요. 다시 시도해 주세요.',
} as const;

// ④ 이동 전 결과를 화면 상태로 바꾼다. 결과 화면은 OAuth 호스트가 맡는다.
function phaseOf(result: ResumeResult): Phase {
  if (result.kind === 'consume_navigating') return 'in_progress';
  if (result.kind === 'restart_required') {
    return result.reason === 'expired' ? 'retry_confirm' : 'redirect_to_connect';
  }
  if (result.kind === 'failed' && result.reason === 'recent_login_required')
    return 'google_relogin';
  // 앱을 고르는 빌드에서 서버가 400으로 거부하면 이 앱은 지금 끊을 수 없다고 알린다.
  if (
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' &&
    result.kind === 'failed' &&
    result.reason === 'invalid_request'
  )
    return 'app_refused';
  // ② 503은 "진행 중"으로 안내하고, 사용자가 누를 때만 처음부터 다시 시작한다.
  if (result.kind === 'failed' && result.reason === 'unavailable') return 'busy_retry';
  return disconnectScreenOf(result);
}

// 실패 화면에서 연결 관리(/connect#disconnect)로 나가는 링크. 키보드로 Tab 이동이 된다.
function ConnectExitLink() {
  return (
    <p className="auth-center">
      <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
        연결 관리로 돌아가기
      </Link>
    </p>
  );
}

export function DisconnectReturnPage() {
  // 상태 값은 state에, fragment 값은 ref에만 둔다(첫 렌더에서 한 번만 읽는다).
  const [phase, setPhase] = useState<Phase>(() => initialPhase(window.location.hash));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Google로 시작한 해제인지. 표시가 없으면 이메일 이용자의 절차이고 갱신을 부르지 않는다.
  const [googleStep] = useState(readGoogleDisconnect);
  // 로그인 실패 뒤 이메일 인증 화면으로 넘길 아이디. 라우터 state로만 넘기고 저장하지 않는다.
  const [loginId, setLoginId] = useState('');
  // 빈 칸 안내. 실패 문구와 따로 둬서, 빈 칸일 때는 인증 링크를 보이지 않는다.
  const [missing, setMissing] = useState<'userId' | 'password' | null>(null);
  const valuesRef = useRef<ReturnValues | null | undefined>(undefined);
  // 서버 준비(ready=true)를 기다린 흐름이면 true다. 이 뒤의 ② 호출만 5xx·네트워크 오류를 1회 재시도한다.
  const gatedRef = useRef(false);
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

  // 앱을 고르는 빌드에서는 해제를 시작할 때 저장한 앱을 쓴다. 첫 렌더의 앱으로 고정해, 도중에 저장값이 바뀌면 거부되게 한다.
  const [startedApp] = useState(() =>
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
      ? startedClientId(safeSessionStore())
      : null,
  );
  const clientId = startedApp ?? DISCONNECT_CONFIG.clientId ?? '';
  const app = startedApp ?? undefined;
  const appName =
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
      ? disconnectAppName(startedApp)
      : null;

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

  const { run } = useServerWait();

  // 기능이 꺼져 있거나 Origin이 비어 있으면 null이다. 그때는 요청을 보내지 않는다.
  const wakeTransport = () =>
    createWakeTransport({
      fetch: (url, init) => fetch(url, init),
      approvedOrigin: DISCONNECT_CONFIG.handoffOrigin,
      enabled: WAKE_FLOW_ENABLED,
    });

  // 준비된 뒤에도 해제 세션이 살아 있을 때만 다시 로그인 폼을 보인다. 만료되면 처음부터 다시 시도로 보낸다.
  const afterServerReady = () => {
    const session = checkReturnSession(safeSessionStore(), Math.floor(Date.now() / 1000));
    if (session === 'no_session') {
      setPhase('redirect_to_connect');
    } else if (session === 'expired') {
      setPhase('retry_confirm');
    } else {
      setMessage(WAKE_READY_MESSAGE);
      setPhase('login');
    }
  };

  const waitForServer = async () => {
    const transport = wakeTransport();
    if (transport === null) {
      setPhase('login');
      return;
    }
    const outcome = await run(transport);
    if (outcome === null || outcome.kind === 'cancelled') return;
    if (outcome.kind === 'rate_limited') {
      setPhase('wake_rate_limited');
    } else if (outcome.kind === 'timeout') {
      // 9분을 넘으면 자동으로 더 기다리지 않고 '준비 지연'을 안내한다.
      setPhase('wake_delayed');
    } else if (outcome.kind === 'retry') {
      setPhase('wake_retry');
    } else {
      gatedRef.current = true;
      afterServerReady();
    }
  };

  // '다시 시도'는 세션을 다시 확인한 뒤 ready부터 다시 한다. wake는 이 대기에서 1회만 보낸다.
  const retryWake = () => {
    const session = checkReturnSession(safeSessionStore(), Math.floor(Date.now() / 1000));
    if (session !== 'ok') {
      setPhase(session === 'no_session' ? 'redirect_to_connect' : 'retry_confirm');
      return;
    }
    setPhase('waking');
    void waitForServer();
  };

  // 받은 토큰으로 ②를 보내고 이동한다. 토큰은 이 호출 안에서만 쓴다. 한 번 쓴 fragment 값은 비운다.
  const resumeWith = async (accessToken: string, values: ReturnValues) => {
    valuesRef.current = null;
    const transport = createHandoffTransport({
      fetch: (url, init) => fetch(url, init),
      accessToken,
      approvedHandoffOrigin: DISCONNECT_CONFIG.handoffOrigin,
      retryTransient: gatedRef.current,
    });
    const result = await resumeDisconnect(flowDeps(), DISCONNECT_CONFIG, clientId, transport, {
      pathname: window.location.pathname,
      search: '',
      hash: `#interactionUid=${values.interactionUid}&bindingHash=${values.bindingHash}`,
    });
    setBusy(false);
    setPhase(phaseOf(result));
  };

  // Google로 시작한 해제. 비밀번호 로그인 대신 새 Google 로그인의 토큰이나 해제 전용 토큰을 쓴다.
  const onGoogleAccess = async (accessToken: string) => {
    const values = valuesRef.current;
    if (submitting.current || phase !== 'login' || values == null) return;
    const session = checkReturnSession(safeSessionStore(), Math.floor(Date.now() / 1000));
    if (session !== 'ok') {
      valuesRef.current = null;
      setPhase(session === 'no_session' ? 'redirect_to_connect' : 'retry_confirm');
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      await resumeWith(accessToken, values);
    } catch {
      setBusy(false);
      setPhase('retry_confirm');
    } finally {
      submitting.current = false;
    }
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = valuesRef.current;
    if (submitting.current || busy || phase !== 'login' || values == null) return;
    submitting.current = true;
    try {
      const form = event.currentTarget;
      // 앞뒤 공백은 보내기 전에 지운다.
      const userId = String((form.elements.namedItem('userId') as HTMLInputElement).value).trim();
      const passwordInput = form.elements.namedItem('password') as HTMLInputElement;
      const password = passwordInput.value;
      // 빈 칸은 서버로 보내지 않고 로그인 화면과 같은 안내를 보인다.
      if (userId === '' || password === '') {
        setMessage(null);
        setMissing(userId === '' ? 'userId' : 'password');
        document
          .getElementById(userId === '' ? 'disconnect-login-id' : 'disconnect-login-password')
          ?.focus();
        return;
      }
      setMissing(null);
      setLoginId(userId);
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
        // 요청 과다는 서버가 깨어 있다는 뜻이다. 기다리지 않고 언제 다시 할지 알린다.
        if (login.kind === 'rate_limited') {
          setMessage(rateLimitedText(login.retryAfter));
          return;
        }
        // 503·5xx·네트워크 실패는 서버가 아직 깨어나는 중일 수 있다. 준비를 기다린 뒤에만 다시 로그인을 안내한다.
        // 잘못된 아이디·비밀번호는 기다리지 않는다. 비밀번호는 저장하지 않고 다시 보내지도 않는다.
        if (login.kind !== 'invalid' && login.kind !== 'forbidden' && wakeTransport() !== null) {
          setMessage(null);
          setPhase('waking');
          void waitForServer();
          return;
        }
        setMessage(LOGIN_MESSAGE[login.kind]);
        return;
      }
      await resumeWith(login.accessToken, values);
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
  if (phase === 'google_relogin') {
    return (
      <AuthFrame titleId="disconnect-return-title" title="연결 해제">
        <GoogleRelogin app={app} />
      </AuthFrame>
    );
  }
  if (phase === 'login' && (googleStep === 'google' || googleStep === 'terms')) {
    return (
      <AuthFrame titleId="disconnect-return-title" title="연결 해제">
        {googleStep === 'google' ? (
          <GoogleDisconnectConfirm onAccess={onGoogleAccess} app={app} />
        ) : (
          <GoogleTermsDisconnect disabled={busy} onAccess={onGoogleAccess} app={app} />
        )}
      </AuthFrame>
    );
  }
  if (phase === 'login') {
    return (
      <AuthFrame
        titleId="disconnect-return-title"
        title="연결 해제"
        lead={
          import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' && appName !== null
            ? appName + OFFICIAL_APPS_COPY.login
            : '연결 해제를 계속하려면 로그인해 주세요.'
        }
      >
        {/* type=email이어도 예전 아이디가 브라우저 검사로 막히지 않게 noValidate를 쓴다. 빈 입력은 onSubmit에서 로그인 화면과 같은 안내로 막는다. */}
        <form className="beta-form" aria-label="연결 해제 로그인" noValidate onSubmit={onSubmit}>
          <div className="beta-field">
            <label className="beta-label" htmlFor="disconnect-login-id">
              이메일
            </label>
            <Input
              id="disconnect-login-id"
              name="userId"
              type="email"
              inputMode="email"
              className="beta-input"
              autoComplete="username"
              onChange={(event) => setLoginId(event.target.value)}
              disabled={busy}
              aria-invalid={missing === 'userId' ? true : undefined}
              aria-describedby={
                missing === 'userId'
                  ? 'disconnect-login-id-note disconnect-login-missing'
                  : 'disconnect-login-id-note'
              }
            />
            <p id="disconnect-login-id-note" className="beta-note">
              예전에 만든 아이디로도 로그인할 수 있어요.
            </p>
          </div>
          <div className="beta-field">
            <label className="beta-label" htmlFor="disconnect-login-password">
              비밀번호
            </label>
            <PasswordInput
              id="disconnect-login-password"
              name="password"
              className="beta-input"
              autoComplete="current-password"
              required
              disabled={busy}
              aria-invalid={missing === 'password' ? true : undefined}
              aria-describedby={missing === 'password' ? 'disconnect-login-missing' : undefined}
            />
          </div>
          {missing !== null ? (
            <p id="disconnect-login-missing" className="beta-note" role="alert">
              {missing === 'userId'
                ? '이메일 또는 아이디를 입력해 주세요.'
                : '비밀번호를 입력해 주세요.'}
            </p>
          ) : null}
          <button type="submit" className="beta-btn beta-btn-primary" disabled={busy}>
            로그인
          </button>
          {message !== null ? (
            <p
              className={
                message === WAKE_READY_MESSAGE ? 'beta-alert' : 'beta-alert beta-alert-danger'
              }
              role="status"
            >
              {message}
            </p>
          ) : null}
          {message !== null && message !== WAKE_READY_MESSAGE ? (
            <p className="beta-note">
              <Link
                className="beta-link"
                to={BETA_ROUTE_PATHS.emailVerification}
                state={verifyLinkState(loginId)}
              >
                {LOGIN_FAILED_VERIFY_LINK}
              </Link>
            </p>
          ) : null}
        </form>
      </AuthFrame>
    );
  }
  if (phase === 'waking') {
    return (
      <AuthFrame
        titleId="disconnect-return-title"
        title="연결 해제"
        leadRole="status"
        lead="서버를 깨우는 중입니다. 최대 약 10분 걸릴 수 있어요. 준비되면 다시 로그인하도록 안내해요."
      />
    );
  }
  if (phase === 'wake_retry' || phase === 'wake_delayed' || phase === 'wake_rate_limited') {
    return (
      <AuthFrame
        titleId="disconnect-return-title"
        title="연결 해제"
        leadRole="status"
        lead={
          WAKE_RETRY_COPY[
            phase === 'wake_rate_limited' ? 'rate' : phase === 'wake_delayed' ? 'delay' : 'fail'
          ]
        }
      >
        <button type="button" className="beta-btn beta-btn-primary" onClick={retryWake}>
          다시 시도
        </button>
        <ConnectExitLink />
      </AuthFrame>
    );
  }
  if (phase === 'busy_retry') {
    return (
      <AuthFrame
        titleId="disconnect-return-title"
        title="연결 해제"
        leadRole="status"
        lead="진행 중이에요. 버튼을 누르면 처음부터 다시 시작해요."
      >
        <button type="button" className="beta-btn beta-btn-primary" onClick={confirmNow}>
          다시 시작
        </button>
      </AuthFrame>
    );
  }
  if (phase === 'retry_confirm') {
    return (
      <AuthFrame
        titleId="disconnect-return-title"
        title="연결 해제"
        lead={`${import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' ? (appName ?? '이전') : '이전'} 연결 해제를 다시 시도할까요? 버튼을 누르면 시작해요.`}
      >
        <button type="button" className="beta-btn beta-btn-primary" onClick={confirmNow}>
          다시 시도
        </button>
      </AuthFrame>
    );
  }
  if (phase === 'app_refused') {
    return (
      <AuthFrame
        titleId="disconnect-return-title"
        title="연결 해제"
        leadRole="status"
        lead={
          import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
            ? OFFICIAL_APPS_COPY.refused
            : undefined
        }
      >
        <ConnectExitLink />
      </AuthFrame>
    );
  }
  // 진행 중(in_progress) 화면은 이동 중이라 나가는 링크를 두지 않는다. 실패 화면(restart·unavailable)만 링크를 둔다.
  return (
    <AuthFrame
      titleId="disconnect-return-title"
      title="연결 해제"
      leadRole="status"
      lead={DISCONNECT_SCREEN_COPY[phase]}
    >
      {phase === 'in_progress' ? null : <ConnectExitLink />}
    </AuthFrame>
  );
}
