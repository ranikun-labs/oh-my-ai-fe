import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { DisconnectAppPicker } from '@/components/beta/DisconnectAppPicker';
import { AuthFrame } from '@/components/beta/AuthFrame';
import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { GoogleLoginButton } from '@/components/beta/GoogleLoginButton';
import { SignedInPanel } from '@/components/beta/SignedInPanel';
import { SIGNUP_AGE_ID, SIGNUP_TERMS_ID, SignupNotice } from '@/components/beta/SignupNotice';
import { TermsChangedNotice } from '@/components/beta/TermsChangedNotice';
import { OFFICIAL_APPS_COPY } from '@/constants/official-apps-copy';
import { CLAUDE_CONNECTORS_URL } from '@/constants/claude-links';
import { PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { GOOGLE_SIGNUP_NOTICE_ITEMS } from '@/constants/signup-notice';
import { TERMS_VERSION } from '@/constants/terms-version';
import { usePrivacyVersionAtOpen } from '@/lib/privacy-version-at-open';
import { buildLoginPath, reauthState, type ConsentEntry } from '@/lib/beta-api/consent-entry';
import {
  STORAGE_BLOCKED_COPY,
  StorageBlockedError,
  startFlowDeps,
} from '@/lib/beta-api/disconnect-browser';
import {
  DISCONNECT_CONFIG,
  isDisconnectReady,
  startDisconnect,
} from '@/lib/beta-api/disconnect-handoff';
import {
  clearGoogleDisconnectQuietly,
  readGoogleDisconnect,
  readGoogleDisconnectApp,
  setGoogleDisconnect,
} from '@/lib/beta-api/google-disconnect';
import { googleButtonVisible, googleLoginAvailable } from '@/lib/beta-api/google-login';
import { rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';
import type { DevAiAuthFailure, GoogleSignupView } from '@/lib/devai-auth/client';

// 더 진행할 수 없는 끝 상태. form은 확인을 기다리는 상태다.
type Stage =
  | 'checking'
  | 'form'
  | 'signed_in'
  | 'restart'
  | 'account_changed'
  | 'terms_changed'
  | 'email_in_use'
  | 'not_granted'
  | 'error'
  | 'load_failed'
  | 'unavailable';

const RESULTS: readonly (string | null)[] = ['signup_confirm', 'terms_confirm'];

const FORM_MESSAGE: Partial<Record<DevAiAuthFailure, string>> = {
  consent_required: '필요한 확인이 빠졌어요. 확인란을 모두 확인하고 다시 눌러 주세요.',
  invalid_input: '확인 내용을 처리하지 못했어요. 확인란을 다시 확인하고 눌러 주세요.',
  network: '응답을 받지 못했어요. 이미 처리됐을 수 있어요. 다시 눌러 확인해 주세요.',
  malformed: '응답을 확인하지 못했어요. 이미 처리됐을 수 있어요. 다시 눌러 확인해 주세요.',
};
const LATER =
  '지금은 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요. 계속 안 되면 로그인 화면에서 Google로 다시 시작해 주세요.';

// Google 신규 가입 확인과 약관 재동의(`/login/google/confirm`, 인증 계약 부록 O).
// 주소에는 result 하나만 온다. 이메일은 서버가 가린 값만 보이고, 어떤 값도 주소·저장소에 남기지 않는다.
export function GoogleSignupConfirmPage() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const open = googleLoginAvailable();
  const validResult = RESULTS.includes(new URLSearchParams(search).get('result'));
  const [stage, setStage] = useState<Stage>(
    !open ? 'unavailable' : validResult ? 'checking' : 'restart',
  );
  const [view, setView] = useState<GoogleSignupView | null>(null);
  // 확인 화면을 연 순간의 적용 버전(RPL-673). 전송할 때 다시 계산하지 않는다.
  const privacyVersion = usePrivacyVersionAtOpen();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [loadLimited, setLoadLimited] = useState<string | null>(null);
  const [loginEntry, setLoginEntry] = useState<ConsentEntry | null>(null);
  const inFlight = useRef(false);
  const started = useRef(false);

  async function load() {
    setStage('checking');
    const result = await devAiAuth.getGoogleSignup();
    if (result.kind === 'ok') {
      setView(result.view);
      // 이 화면이 보여 줄 약관이 현재 약관이 아니면 동의를 받지 않는다.
      setStage(result.view.termsVersion === TERMS_VERSION ? 'form' : 'terms_changed');
      return;
    }
    setLoadLimited(rateLimitTextOf(result));
    const reason = result.kind === 'error' ? result.reason : 'failed';
    setStage(reason === 'expired' || reason === 'forbidden' ? 'restart' : 'load_failed');
  }

  useEffect(() => {
    if (started.current || stage !== 'checking') return;
    started.current = true;
    void load();
    // 처음 한 번만 조회한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 이미 처리됐을 때(두 번 누름, 응답 유실). 화면에 보인 계정과 같은 로그인일 때만 끝난 것으로 본다.
  async function finishExpired(shown: GoogleSignupView) {
    if (await devAiAuth.restoreSessionFor(shown.maskedEmail)) return setStage('signed_in');
    // 확인이 잠시 안 되는 것이면 끝났다고 말하지 않고 다시 누르게 한다.
    const issue = devAiAuth.getRefreshIssue();
    if (issue !== null) return setMessage(rateLimitTextOf(issue) ?? LATER);
    return setStage('restart');
  }

  async function confirm(shown: GoogleSignupView) {
    // 다른 창에서 다른 Google 계정으로 다시 시작했을 수 있다. 확정 직전에 같은 계정인지 다시 본다.
    const latest = await devAiAuth.getGoogleSignup();
    if (latest.kind === 'error' && latest.reason === 'expired') return finishExpired(shown);
    if (latest.kind === 'error' && latest.reason === 'forbidden') return setStage('restart');
    if (latest.kind !== 'ok') return setMessage(rateLimitTextOf(latest) ?? LATER);
    const now = latest.view;
    if (
      now.maskedEmail !== shown.maskedEmail ||
      now.kind !== shown.kind ||
      now.ageRequired !== shown.ageRequired
    )
      return setStage('account_changed');
    if (now.termsVersion !== TERMS_VERSION) return setStage('terms_changed');

    const result = await devAiAuth.confirmGoogleSignup({
      ...(shown.ageRequired ? { ageConfirmed } : {}),
      termsAgreed,
      termsVersion: TERMS_VERSION,
      // 신규 가입 확인에서만 처리방침 버전을 보낸다. 재동의는 보내지 않는다.
      ...(shown.kind === 'signup' ? { privacyNoticeVersion: privacyVersion } : {}),
    });
    if (result.kind === 'ok') {
      if (result.entry === undefined) return setStage('signed_in');
      // 허용 화면에 어느 계정인지 보이도록 한 번만 채운다. 실패해도 그대로 넘어간다.
      await devAiAuth.loadGoogleAccount();
      void navigate(BETA_ROUTE_PATHS.oauthConsent, {
        replace: true,
        // 방금 Google로 로그인했다. 그래도 거절되면 다시 로그인을 또 권하지 않는다.
        state: { consentEntry: result.entry, ...reauthState(result.entry) },
      });
      return undefined;
    }
    const reason = result.kind === 'error' ? result.reason : 'failed';
    switch (reason) {
      case 'expired':
        return finishExpired(shown);
      case 'forbidden':
        return setStage('restart');
      case 'terms_changed':
      case 'not_granted':
        return setStage(reason);
      case 'email_in_use':
        setLoginEntry(result.kind === 'error' ? (result.entry ?? null) : null);
        return setStage('email_in_use');
      case 'failed':
        return setStage('error');
      default:
        return setMessage(rateLimitTextOf(result) ?? FORM_MESSAGE[reason] ?? LATER);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || view === null) return;
    setAttempted(true);
    if ((view.ageRequired && !ageConfirmed) || !termsAgreed) {
      const id = view.ageRequired && !ageConfirmed ? SIGNUP_AGE_ID : SIGNUP_TERMS_ID;
      document.getElementById(id)?.focus();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await confirm(view);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const isTerms = view !== null && view.kind === 'terms';
  if (stage === 'signed_in') return <SignedInPanel account={view?.maskedEmail} />;

  return (
    <AuthFrame
      titleId="google-confirm-title"
      title={
        stage !== 'form'
          ? 'Google 로그인'
          : isTerms
            ? '이용약관에 다시 동의해 주세요'
            : 'Google로 계정 만들기'
      }
    >
      {stage === 'checking' ? (
        <p className="auth-center" role="status">
          Google 계정을 확인하고 있어요. 잠시만 기다려 주세요.
        </p>
      ) : null}

      {stage === 'form' && view !== null ? (
        <>
          <dl className="beta-kv">
            <dt>Google 계정</dt>
            <dd>{view.maskedEmail}</dd>
          </dl>
          <p className="beta-note">
            본인 계정이 맞는지 확인해 주세요. 이 화면은{' '}
            {Math.max(1, Math.ceil(view.expiresIn / 60))}분 안에 마쳐야 해요.
          </p>
          {!isTerms && readGoogleDisconnect() === 'login' ? (
            <p className="beta-alert beta-alert-warn" role="status">
              이 Google 계정으로는 아직 가입하지 않았어요. 연결은 끊기지 않았어요. 가입할 때 쓴 다른
              계정이 있으면 가입하지 말고 다시 로그인해 주세요.
            </p>
          ) : null}
          <form
            method="post"
            className="beta-form"
            aria-labelledby="google-confirm-title"
            noValidate
            onSubmit={(event) => void handleSubmit(event)}
          >
            <SignupNotice
              title={isTerms ? '동의 전에 확인해 주세요' : undefined}
              items={GOOGLE_SIGNUP_NOTICE_ITEMS}
              askAge={view.ageRequired}
              ageConfirmed={ageConfirmed}
              termsAgreed={termsAgreed}
              ageError={attempted && !ageConfirmed}
              termsError={attempted && !termsAgreed}
              onAgeChange={setAgeConfirmed}
              onTermsChange={setTermsAgreed}
            />
            <button
              type="submit"
              className="beta-btn beta-btn-primary"
              disabled={busy}
              aria-busy={busy || undefined}
            >
              {busy ? '확인 중' : isTerms ? '동의하고 로그인하기' : '가입하기'}
            </button>
          </form>
          {message !== null ? (
            <p className="beta-alert beta-alert-danger" role="alert">
              {message}
            </p>
          ) : null}
          {isTerms ? <DeclineTerms /> : <RestartLinks lead="본인 계정이 아니면" />}
        </>
      ) : null}

      {stage === 'restart' ? (
        <StopNotice title="Google로 다시 시작해 주세요">
          확인 시간이 지났거나 이미 처리된 요청이에요.
          {googleButtonVisible()
            ? ' 이미 가입됐다면 Google로 계속하기를 눌러 로그인할 수 있어요.'
            : null}
        </StopNotice>
      ) : null}
      {stage === 'account_changed' ? (
        <StopNotice title="Google 계정이 바뀌어 멈췄어요">
          처음에 보여 드린 계정과 지금 확인 중인 계정이 달라요. 이 화면에서는 아무것도 처리하지
          않았어요. 쓸 계정으로 다시 시작해 주세요.
        </StopNotice>
      ) : null}
      {stage === 'terms_changed' ? <TermsChangedNotice /> : null}
      {stage === 'email_in_use' ? (
        <div className="beta-alert beta-alert-warn" role="alert">
          <p>
            <strong>이미 가입된 계정이 있습니다</strong>
          </p>
          <p>
            기존 방법으로 로그인하세요.{' '}
            <Link
              className="beta-link"
              to={loginEntry === null ? BETA_ROUTE_PATHS.login : buildLoginPath(loginEntry)}
            >
              로그인 화면으로
            </Link>
          </p>
        </div>
      ) : null}
      {stage === 'not_granted' ? <AuthStatusGuidance kind="DEV_AI_NOT_GRANTED" /> : null}
      {stage === 'error' ? (
        <StopNotice title="Google 로그인을 마치지 못했어요">
          처리하지 못했어요. 다시 시작해도 안 되면 {PRIVACY_NOTICE.generalContactChannel}으로 문의해
          주세요.
        </StopNotice>
      ) : null}
      {stage === 'load_failed' ? (
        <div className="beta-alert beta-alert-danger" role="alert">
          <p>
            <strong>Google 계정을 확인하지 못했어요</strong>
          </p>
          <p>{loadLimited ?? '일시적인 문제일 수 있어요. 잠시 뒤 다시 시도해 주세요.'}</p>
          <button type="button" className="beta-btn beta-btn-second" onClick={() => void load()}>
            다시 확인하기
          </button>
        </div>
      ) : null}
      {stage === 'unavailable' ? (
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

function RestartLinks({ lead }: { lead: string }) {
  return (
    <p className="auth-center">
      {lead}{' '}
      <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
        로그인 화면에서 다시 시작
      </Link>
    </p>
  );
}

// 이 대기로는 더 진행할 수 없는 경우. 연결 요청 정보는 남아 있지 않으므로 연결 중이었다면 Claude에서 새로 시작한다.
function StopNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <div className="beta-alert beta-alert-warn" role="alert">
        <p>
          <strong>{title}</strong>
        </p>
        <p>{children}</p>
        <p>Claude에서 연결하던 중이었다면 Claude에서 연결을 처음부터 다시 시작해 주세요.</p>
      </div>
      <GoogleLoginButton />
      <p className="auth-center">
        <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
          로그인 화면으로
        </Link>
      </p>
    </>
  );
}

// 다시 동의하지 않을 때의 안내. 연결 끊기 버튼은 해제 기능을 연 빌드(VITE_DEVAI_DISCONNECT_ENABLED)에서만 나온다.
function DeclineTerms() {
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [moving, setMoving] = useState(false);
  // 화면이 바뀌기 전의 연속 클릭도 한 번만 시작하게 한다.
  const started = useRef(false);
  const ready = isDisconnectReady(DISCONNECT_CONFIG);
  // 연결을 끊으려고 로그인하다 이 화면에 왔으면 그때 고른 앱으로 시작한다. 아니면 직접 고르게 한다.
  const [picked, setPicked] = useState<string | null>(() =>
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' ? readGoogleDisconnectApp() : null,
  );
  const app =
    import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
      ? picked
      : DISCONNECT_CONFIG.clientId;
  return (
    <section className="signup-notice" aria-labelledby="google-decline-title">
      <h2 id="google-decline-title" className="beta-label">
        동의하지 않으려면
      </h2>
      <p>
        {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
          ? OFFICIAL_APPS_COPY.declineKeep
          : '이 화면을 닫으면 돼요. 새로 로그인할 수는 없지만, 계정과 이미 연결된 Claude는 자동으로 지워지거나 끊기지 않아요.'}
      </p>
      <p>계정 삭제는 {PRIVACY_NOTICE.generalContactChannel}으로 요청해 주세요.</p>
      {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' && ready ? (
        <DisconnectAppPicker value={picked} onChange={setPicked} disabled={moving} />
      ) : null}
      {ready ? (
        <button
          type="button"
          className="beta-btn beta-btn-second"
          disabled={moving || app === null}
          onClick={() => {
            if (started.current) return;
            started.current = true;
            let deps: ReturnType<typeof startFlowDeps> | undefined;
            try {
              deps = startFlowDeps();
              setGoogleDisconnect('terms', deps.store);
              setBlocked(false);
              const result = startDisconnect(deps, DISCONNECT_CONFIG, app ?? '');
              started.current = result.kind === 'navigating';
              if (!started.current) clearGoogleDisconnectQuietly(deps.store);
            } catch (error) {
              // 저장이 막히면 이동하지 않는다. 앞서 저장한 Google 표시는 지워 다음 시도를 잘못 이끌지 않게 한다.
              started.current = false;
              if (deps) clearGoogleDisconnectQuietly(deps.store);
              if (!(error instanceof StorageBlockedError)) throw error;
              setBlocked(true);
              return;
            }
            setMoving(started.current);
            setFailed(!started.current);
          }}
        >
          AI 연결 끊기
        </button>
      ) : (
        <p>
          연결은{' '}
          <a className="beta-link" href={CLAUDE_CONNECTORS_URL} target="_blank" rel="noreferrer">
            Claude 커넥터 설정(새 탭)
          </a>
          에서 Dev AI를 제거해 끊을 수 있어요.
        </p>
      )}
      {blocked ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          {STORAGE_BLOCKED_COPY}
        </p>
      ) : failed ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          연결 끊기를 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.
        </p>
      ) : null}
    </section>
  );
}
