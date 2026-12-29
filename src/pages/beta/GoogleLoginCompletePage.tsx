import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { DisconnectAppPicker } from '@/components/beta/DisconnectAppPicker';
import { GoogleDisconnectStart } from '@/components/beta/GoogleDisconnectStart';
import { GoogleRelogin } from '@/components/beta/GoogleDisconnectConfirm';
import { SignedInPanel } from '@/components/beta/SignedInPanel';
import { BETA_ROUTE_PATHS, buildConnectSectionPath } from '@/constants/routes';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import { parseConsentEntry, reauthState } from '@/lib/beta-api/consent-entry';
import {
  STORAGE_BLOCKED_COPY,
  StorageBlockedError,
  startFlowDeps,
} from '@/lib/beta-api/disconnect-browser';
import { OFFICIAL_APPS_COPY, disconnectAppName } from '@/constants/official-apps-copy';
import { DISCONNECT_CONFIG, startDisconnect } from '@/lib/beta-api/disconnect-handoff';
import {
  clearGoogleDisconnect,
  clearGoogleDisconnectQuietly,
  readGoogleDisconnect,
  readGoogleDisconnectApp,
  setGoogleDisconnect,
} from '@/lib/beta-api/google-disconnect';
import { googleLoginAvailable } from '@/lib/beta-api/google-login';
import { rateLimitTextOf, TEMPORARY_TEXT } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';

type Outcome =
  | 'checking'
  | 'signed_in'
  | 'later'
  | 'disconnect'
  | 'disconnect_unknown'
  | 'email_in_use'
  | 'not_granted'
  | 'error'
  | 'invalid'
  | 'unavailable';

// 복구 요청 없이 끝나는 경우(꺼짐, 실패 코드, 잘못된 쿼리)를 먼저 가린다. null이면 복구를 해야 한다.
function syncOutcome(search: string, available: boolean): Outcome | null {
  if (!available) return 'unavailable';
  const params = new URLSearchParams(search);
  const code = params.get('error');
  if (code !== null) {
    if (code === 'email_in_use') return 'email_in_use';
    if (code === 'not_granted') return 'not_granted';
    return 'error';
  }
  const rest = params.toString();
  return parseConsentEntry(rest === '' ? '' : `?${rest}`).kind === 'invalid' ? 'invalid' : null;
}

interface GoogleLoginCompletePageProps {
  // 서버 refresh 쿠키로 Access를 받는다. 테스트에서 바꿔 끼운다.
  restore?: () => Promise<boolean>;
  // 기능 켜짐 여부. 꺼져 있으면 복구 요청을 보내지 않는다.
  available?: boolean;
}

// 서버가 Google 인증을 마치고 302로 돌려보내는 완료 화면(`/login/google/complete`). RPL-557.
// 쿼리는 동의 진입값(성공) 또는 error 코드(실패)만 온다. error 값은 고정 문구로만 바꿔 보여 준다(원문을 그대로 쓰지 않는다).
// 성공하면 Access는 메모리에만 두고, 동의 진입값이 있으면 기존 동의 화면으로, 없으면 로그인 완료 안내를 보인다.
export function GoogleLoginCompletePage({
  restore = () => devAiAuth.restoreSession(),
  available = googleLoginAvailable(),
}: GoogleLoginCompletePageProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  // 동기 판정은 첫 렌더에서 정하고, 복구 결과만 비동기로 바꾼다.
  const [outcome, setOutcome] = useState<Outcome>(
    () => syncOutcome(location.search, available) ?? 'checking',
  );
  const started = useRef(false);
  // 연결을 끊으려고 새로 로그인하고 돌아온 경우인지. 로그인이 실패·취소되면 이어 가지 않는다.
  const [disconnecting] = useState(() => readGoogleDisconnect() === 'login');
  // 로그인하러 가기 전에 고른 앱. 표시를 지우기 전에 읽어 둔다.
  const [app] = useState(() =>
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
      ? (readGoogleDisconnectApp() ?? undefined)
      : undefined,
  );
  const [account, setAccount] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  function check() {
    const rest = new URLSearchParams(location.search).toString();
    const parsed = parseConsentEntry(rest === '' ? '' : `?${rest}`);
    if (disconnecting && parsed.kind === 'none') {
      devAiAuth.restoreGoogleSession().then(
        (maskedEmail) => {
          const issue = maskedEmail === null ? devAiAuth.getRefreshIssue() : null;
          setNotice(issue === null ? null : (rateLimitTextOf(issue) ?? TEMPORARY_TEXT));
          setAccount(maskedEmail ?? '');
          setOutcome(maskedEmail === null ? 'disconnect_unknown' : 'disconnect');
        },
        () => setOutcome('disconnect_unknown'),
      );
      return;
    }
    restore().then(
      (ok) => {
        if (!ok) {
          // 확인이 잠시 안 되는 것이면 로그인에 실패했다고 말하지 않고, 누를 때만 다시 확인한다.
          const issue = devAiAuth.getRefreshIssue();
          setNotice(issue === null ? null : (rateLimitTextOf(issue) ?? TEMPORARY_TEXT));
          setOutcome(issue === null ? 'error' : 'later');
          return;
        }
        if (parsed.kind === 'ok') {
          void navigate(BETA_ROUTE_PATHS.oauthConsent, {
            replace: true,
            // 방금 Google로 로그인했다. 그래도 거절되면 다시 로그인을 또 권하지 않는다.
            state: { consentEntry: parsed.entry, ...reauthState(parsed.entry) },
          });
          return;
        }
        setOutcome('signed_in');
      },
      () => setOutcome('error'),
    );
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (disconnecting) clearGoogleDisconnect();
    if (outcome === 'checking') check();
    // 완료 쿼리는 마운트 시 한 번만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (outcome === 'signed_in') return <SignedInPanel />;

  return (
    <AuthFrame titleId="google-complete-title" title="Google 로그인">
      {outcome === 'checking' ? (
        <p className="auth-center" role="status">
          로그인을 확인하고 있어요. 잠시만 기다려 주세요.
        </p>
      ) : null}
      {outcome === 'disconnect' ? <DisconnectNext account={account} started={app} /> : null}
      {outcome === 'disconnect_unknown' ? <GoogleRelogin notice={notice} app={app} /> : null}
      {outcome === 'later' ? (
        <div className="beta-alert beta-alert-warn" role="alert">
          <p>
            <strong>로그인을 아직 확인하지 못했어요</strong>
          </p>
          <p>{notice}</p>
          <button
            type="button"
            className="beta-btn beta-btn-second"
            onClick={() => {
              setOutcome('checking');
              setNotice(null);
              check();
            }}
          >
            다시 확인하기
          </button>
        </div>
      ) : null}
      {disconnecting && ['email_in_use', 'not_granted', 'error'].includes(outcome) ? (
        <p className="beta-alert beta-alert-warn" role="status">
          연결은 끊기지 않았어요.{' '}
          <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
            연결 해제로 돌아가기
          </Link>
        </p>
      ) : null}
      {outcome === 'email_in_use' ? (
        <div className="beta-alert beta-alert-warn" role="alert">
          <p>
            <strong>이미 가입된 계정이 있습니다</strong>
          </p>
          <p>
            기존 방법으로 로그인하세요.{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인 화면으로
            </Link>
          </p>
        </div>
      ) : null}
      {outcome === 'not_granted' ? (
        <>
          <AuthStatusGuidance kind="DEV_AI_NOT_GRANTED" />
          {SIGNUP_OPEN ? (
            <p className="auth-center">
              <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
                이메일로 회원가입
              </Link>
            </p>
          ) : null}
        </>
      ) : null}
      {outcome === 'error' ? (
        // 취소·만료·가입 닫힘·지원하지 않는 이메일·서버 장애가 모두 여기로 온다. 원인을 단정하지 않는다.
        <div className="beta-alert beta-alert-danger" role="alert">
          <p>
            <strong>Google 로그인을 마치지 못했어요</strong>
          </p>
          <p>
            로그인 화면에서 다시 시도해 주세요. 계속 안 되면 지금 새 가입을 받지 않거나, 지원하지
            않는 이메일이거나, 일시적인 문제일 수 있어요.
          </p>
          <p>AI 앱에서 연결하던 중이었다면 AI 앱에서 연결을 처음부터 다시 시작해 주세요.</p>
          <div className="beta-row">
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인 화면으로
            </Link>
            {SIGNUP_OPEN ? (
              <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
                이메일로 회원가입
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
      {outcome === 'invalid' ? (
        <div className="beta-alert beta-alert-warn" role="alert">
          <p>
            <strong>연결 요청 정보가 올바르지 않아요</strong>
          </p>
          <p>AI 앱에서 연결을 처음부터 다시 시작해 주세요.</p>
        </div>
      ) : null}
      {outcome === 'unavailable' ? (
        <p className="auth-center" role="status">
          Google 로그인은 아직 열리지 않았어요.{' '}
          <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
            로그인 화면으로
          </Link>
        </p>
      ) : null}
    </AuthFrame>
  );
}

// 새 Google 로그인을 마친 뒤 해제를 시작한다. 이동하기 전에 어느 계정인지 먼저 보여 준다.
function DisconnectNext({ account, started }: { account: string; started?: string }) {
  // 고른 앱을 잃었으면 짐작하지 않고 다시 고르게 한다.
  const [picked, setPicked] = useState<string | null>(started ?? null);
  const app =
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
      ? picked
      : DISCONNECT_CONFIG.clientId;
  const [phase, setPhase] = useState<'idle' | 'moving' | 'failed' | 'blocked'>('idle');
  // 화면이 바뀌기 전의 연속 클릭도 한 번만 시작하게 한다.
  const moving = useRef(false);
  return (
    <>
      <p className="beta-alert" role="status">
        {account} 계정으로 로그인했어요.{' '}
        {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' && started === undefined
          ? OFFICIAL_APPS_COPY.accountPick
          : `이 계정의 ${import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' ? disconnectAppName(started) : 'AI'} 연결을 끊으려면 계속해 주세요. 아직 끊기지 않았어요.`}
      </p>
      {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' && started === undefined ? (
        <DisconnectAppPicker value={picked} onChange={setPicked} disabled={phase === 'moving'} />
      ) : null}
      <button
        type="button"
        className="beta-btn beta-btn-primary"
        disabled={phase === 'moving' || app === null}
        onClick={() => {
          if (moving.current) return;
          moving.current = true;
          let deps: ReturnType<typeof startFlowDeps> | undefined;
          try {
            deps = startFlowDeps();
            setGoogleDisconnect('google', deps.store);
            const result = startDisconnect(deps, DISCONNECT_CONFIG, app ?? '');
            moving.current = result.kind === 'navigating';
            if (!moving.current) clearGoogleDisconnectQuietly(deps.store);
          } catch (error) {
            // 저장이 막히면 이동하지 않는다. 앞서 저장한 Google 표시는 지워 다음 시도를 잘못 이끌지 않게 한다.
            moving.current = false;
            if (deps) clearGoogleDisconnectQuietly(deps.store);
            if (!(error instanceof StorageBlockedError)) throw error;
            setPhase('blocked');
            return;
          }
          setPhase(moving.current ? 'moving' : 'failed');
        }}
      >
        연결 해제 계속하기
      </button>
      <GoogleDisconnectStart
        label="다른 Google 계정으로 다시 로그인"
        app={
          import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
            ? (picked ?? undefined)
            : undefined
        }
      />
      <p className="auth-center">
        <Link className="beta-link" to={buildConnectSectionPath('disconnect')}>
          취소하고 연결 안내로 돌아가기
        </Link>
      </p>
      {phase === 'failed' || phase === 'blocked' ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          {phase === 'blocked'
            ? STORAGE_BLOCKED_COPY
            : '연결 끊기를 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.'}
        </p>
      ) : null}
    </>
  );
}
