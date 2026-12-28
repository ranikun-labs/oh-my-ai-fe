import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { ConnectMark } from '@/components/beta/ConnectMark';
import { GoogleLoginButton } from '@/components/beta/GoogleLoginButton';
import { SignedInPanel } from '@/components/beta/SignedInPanel';
import { useGatedSubmit, type SubmitFn } from '@/components/beta/useGatedSubmit';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { Input } from '@/components/ui/input';
import { LOGIN_AVAILABILITY } from '@/constants/availability';
import { LOGIN_URL } from '@/constants/beta-api';
import { LOGIN_FAILED_NOTICE, LOGIN_FAILED_VERIFY_LINK } from '@/constants/devai-auth-copy';
import { PASSWORD_RESET_OPEN } from '@/constants/password-reset-open';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import {
  isConsentEntry,
  isReauthFor,
  parseConsentEntry,
  reauthState,
} from '@/lib/beta-api/consent-entry';
import { DEVAI_LOGIN_TARGET, loginViaDevAi } from '@/lib/beta-api/auth-session';
import { googleButtonVisible } from '@/lib/beta-api/google-login';
import { createLoginApi, type LoginFailure } from '@/lib/beta-api/login';
import { rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { clearAccessToken, setAccessToken } from '@/lib/beta-api/session';
import { pendingRestore, restoreQuietly, useSignedIn } from '@/lib/beta-api/signed-in';
import { verifyLinkState } from '@/pages/beta/emailVerificationHandoff';

export interface LoginInput {
  userId: string;
  password: string;
}

interface LoginPageProps {
  // 제출 대상. 기본값은 LOGIN_URL이다. 지금은 null이라 요청을 만들지 않는다.
  submitTarget?: string | null;
  // 제출 함수 교체 자리(테스트용). 없으면 Identity 로그인 API 클라이언트를 쓴다.
  submit?: SubmitFn<LoginInput>;
}

// Dev AI 인증 연결이 켜져 있고 호출 가능하면 새 클라이언트 경로를 쓴다. 꺼짐(기본)에서는 DEVAI_LOGIN_TARGET이 null이라 기존 동작 그대로다.
const defaultSubmitTarget =
  DEVAI_LOGIN_TARGET ?? (LOGIN_AVAILABILITY === 'available' ? LOGIN_URL : null);

// 화면 준비 여부. 미리 만든 HTML과 그것을 이어받는 첫 그리기는 false, 그 뒤와 앱 안에서 이동해 온 경우는 true다.
const noSubscription = () => () => {};
const usePageReady = () =>
  useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );

const FAILURE_MESSAGE: Partial<Record<LoginFailure, string>> = {
  invalid_input: '아이디와 비밀번호 입력을 확인해 주세요.',
  bad_credentials: LOGIN_FAILED_NOTICE,
  server: '로그인을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  malformed: '로그인을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  failed: '로그인을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
};

// `/login` 가입·로그인 입구. 제출 경로가 정해지기 전에는 입력은 받되 제출은 '준비 중'으로 막는다.
// 로그인 성공 시 access token은 메모리(session.ts)에만 두고, 유효한 G3 진입값이 있으면 동의 화면으로 넘긴다.
export function LoginPage(props: LoginPageProps = {}) {
  // 메뉴나 '다시 로그인'으로 같은 주소를 다시 열면 처음부터 시작한다. 로그인 여부를 다시 확인할 수 있게 한다.
  // `#`만 바뀐 이동(본문으로 건너뛰기, 거기서 뒤로 가기)은 같은 화면이라 친 값을 지우지 않는다.
  const location = useLocation();
  const type = useNavigationType();
  const [shown, setShown] = useState({ location, screen: location.key });
  let { screen } = shown;
  if (location !== shown.location) {
    const before = shown.location;
    const sameScreen =
      location.pathname === before.pathname &&
      location.search === before.search &&
      location.hash !== before.hash &&
      (location.hash !== '' || type === 'POP');
    if (!sameScreen) screen = location.key;
    setShown({ location, screen });
  }
  return <LoginScreen key={screen} {...props} />;
}

function LoginScreen({ submitTarget = defaultSubmitTarget, submit }: LoginPageProps) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState<'userId' | 'password' | null>(null);
  // 아이디 칸에 @가 있으면 이메일을 넣은 것이다. 서버로 보내지 않고 아이디 칸 아래에 안내한다(계정 존재는 알리지 않는다).
  const [emailInId, setEmailInId] = useState(false);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [limited, setLimited] = useState<string | null>(null);
  const pageReady = usePageReady();
  const { search, state: routerState } = useLocation();
  // G3 진입 쿼리 검사. 값은 화면에 보이지 않고, 통과한 값만 라우터 state로 동의 화면에 넘긴다.
  // 미리 만든 HTML은 쿼리를 모른다. 준비 전에 쿼리대로 그리면 불일치로 화면을 새로 그리면서 이미 친 입력이 지워진다(RPL-547).
  const entry = parseConsentEntry(pageReady ? search : '');
  const signedIn = useSignedIn();
  // 직접 친 입력이 있으면 복구가 끝나도 입력칸을 치우지 않는다. 비밀번호 관리자가 채운 값은 친 것으로 보지 않는다.
  const [typed, setTyped] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const restoreStarted = useRef(false);
  const plain = pageReady && entry.kind === 'none';
  const usesDevAi = DEVAI_LOGIN_TARGET !== null && submitTarget === DEVAI_LOGIN_TARGET;

  // 연결 요청 없이 열었을 때만 남아 있는 로그인을 한 번 확인한다. 실패하면 아무 말 없이 입력칸을 그대로 둔다.
  useEffect(() => {
    if (!plain || !usesDevAi || restoreStarted.current) return;
    restoreStarted.current = true;
    void restoreQuietly();
  }, [plain, usesDevAi]);

  const gatedSubmit: SubmitFn<LoginInput> = async (target, input) => {
    setFailure(null);
    setLimited(null);
    const pending = pendingRestore();
    if (pending !== null) await pending;
    // 새 로그인을 시작하면 이전 토큰을 먼저 버린다. 실패·유실 뒤에 옛 Bearer가 남아 쓰이지 않게 한다.
    clearAccessToken();
    if (submit !== undefined) {
      const outcome = await submit(target, input);
      if (outcome === 'done') setPassword('');
      return outcome;
    }
    const viaDevAi = DEVAI_LOGIN_TARGET !== null && target === DEVAI_LOGIN_TARGET;
    const result = viaDevAi
      ? await loginViaDevAi(input, entry.kind === 'ok' ? entry.entry.interactionUid : undefined)
      : await createLoginApi({ url: target }).login(input);
    if (result.kind === 'ok') {
      // 새 클라이언트 경로는 Access를 클라이언트 메모리에 이미 두었다. 기존 보관소에는 쓰지 않는다.
      if (!viaDevAi) setAccessToken(result.accessToken);
      setPassword('');
      return 'done';
    }
    if (result.kind === 'unavailable') return 'failed';
    if (result.reason === 'network') return 'network';
    setFailure(result.reason);
    setLimited(rateLimitTextOf(result));
    return 'failed';
  };
  const { phase, run, ready, busy } = useGatedSubmit<LoginInput>(submitTarget, gatedSubmit);
  const navigate = useNavigate();

  // 성공 뒤 이동. entry는 다시 검증하며 인증 근거로 쓰지 않는다. 값은 라우터 state(메모리)로만 넘긴다.
  useEffect(() => {
    if (phase !== 'done') return;
    if (entry.kind === 'ok' && isConsentEntry(entry.entry)) {
      // 허용 화면이 '다시 로그인'으로 보낸 같은 연결 요청이면 그 사실을 이어 넘긴다. 허용 화면이 같은 안내를 되풀이하지 않게 한다.
      const again = isReauthFor(routerState, entry.entry.interactionUid);
      void navigate(BETA_ROUTE_PATHS.oauthConsent, {
        state: { consentEntry: entry.entry, ...(again ? reauthState(entry.entry) : {}) },
      });
    }
    // entry는 phase가 done이 된 시점의 값만 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // 한 번 보인 로그인된 화면은 로그아웃 결과까지 이어서 보인다. 연결 요청이 있으면 허용 화면으로 가므로 보이지 않는다.
  const showPanel =
    entry.kind !== 'ok' &&
    (phase === 'done' || (plain && usesDevAi && signedIn && !typed && phase === 'idle'));
  if (showPanel && !panelOpen) setPanelOpen(true);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (userId.includes('@')) {
      setEmailInId(true);
      setMissing(null);
      document.getElementById('login-user-id')?.focus();
      return;
    }
    setEmailInId(false);
    if (userId.trim() === '') {
      setMissing('userId');
      return;
    }
    if (password === '') {
      setMissing('password');
      return;
    }
    setMissing(null);
    void run({ userId: userId.trim(), password });
  }

  // Claude에서 연결하려고 넘어온 화면이면 무엇을 어디에 연결하는지 먼저 보인다. 연결을 받는 앱은 Claude뿐이다.
  const connecting = entry.kind === 'ok';
  const lead = connecting
    ? ready
      ? '로그인하면 연결을 허용할지 물어봐요.'
      : '아직 준비 중이에요. 로그인이 열리면 이 화면에서 연결할 수 있어요.'
    : ready
      ? '가입할 때 정한 아이디와 비밀번호로 로그인해 주세요.'
      : '계정 가입과 로그인은 공용 계정 서비스에서 처리해요. 이 화면은 그곳으로 가는 입구예요.';

  if (showPanel || panelOpen) return <SignedInPanel />;

  return (
    <AuthFrame
      titleId="login-title"
      // 좁은 화면에서 'Dev AI'가 두 줄로 갈라지지 않게 붙임 공백을 쓴다.
      title={connecting ? 'Claude에 Dev\u00a0AI 연결하기' : '로그인'}
      step={connecting ? <ConnectMark app="Claude" /> : null}
      lead={lead}
      // 화면이 준비된 뒤 연결 안내로 바뀌는 것을 읽어 주도록 처음부터 알림 구역으로 둔다.
      leadRole="status"
      below={
        <>
          {ready || connecting ? null : (
            <p className="auth-center" role="status">
              아직 연결 준비 중이에요. 연결이 열리면 이 화면에서 로그인할 수 있어요.
            </p>
          )}
          {SIGNUP_OPEN ? (
            <p className="auth-center">
              아직 계정이 없으신가요?
              <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
                회원가입
              </Link>
            </p>
          ) : (
            <p className="auth-center">
              <span className="beta-status beta-status-preparing">가입 준비 중</span>
              <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
                AI 연결 안내
              </Link>
            </p>
          )}
        </>
      }
    >
      {entry.kind === 'invalid' ? (
        <div className="beta-alert beta-alert-warn" role="alert">
          <p>
            <strong>연결 요청 정보가 올바르지 않아요</strong>
          </p>
          <p>AI 앱에서 연결을 처음부터 다시 시작해 주세요.</p>
        </div>
      ) : null}

      {/* 입력하는 동안 로그인된 것이 확인되면 친 값을 지우지 않고 알리기만 한다. */}
      {plain && usesDevAi && signedIn && !busy ? (
        <div className="beta-alert" role="status">
          <p>이미 로그인돼 있어요. 다른 계정을 쓰려면 이어서 입력해 주세요.</p>
          <button
            type="button"
            className="beta-btn beta-btn-second"
            onClick={() => setPanelOpen(true)}
          >
            지금 계정으로 계속하기
          </button>
        </div>
      ) : null}

      {/* 준비 전 주소에는 진입값이 없다. 그때 누르면 AI 연결이 끊기므로 준비 뒤에만 그린다. */}
      {pageReady && entry.kind !== 'invalid' && googleButtonVisible() ? (
        <>
          <GoogleLoginButton entry={entry} />
          <p className="auth-or">또는 아이디로 로그인</p>
        </>
      ) : null}

      <form
        method="post"
        className="beta-form"
        aria-labelledby="login-title"
        noValidate
        onSubmit={handleSubmit}
        onInput={(event) => {
          const { inputType } = event.nativeEvent as InputEvent;
          if (inputType && inputType !== 'insertReplacementText') setTyped(true);
        }}
      >
        <div className="beta-field">
          <label htmlFor="login-user-id" className="beta-label">
            아이디
          </label>
          <Input
            id="login-user-id"
            name="userId"
            type="text"
            className="beta-input"
            autoComplete="username"
            disabled={!pageReady}
            value={userId}
            onChange={(event) => {
              setUserId(event.target.value);
              setEmailInId(false);
            }}
            aria-invalid={missing === 'userId' || emailInId ? true : undefined}
            aria-describedby={
              emailInId ? 'login-id-hint' : missing === 'userId' ? 'login-missing' : undefined
            }
          />
          {emailInId ? (
            <p id="login-id-hint" className="beta-note" role="alert">
              이메일이 아니라 가입할 때 정한 아이디를 넣어 주세요. Google로 가입했다면 'Google로
              계속하기'를 눌러 주세요. 아이디가 기억나지 않으면 비밀번호 재설정 코드 메일에서 볼 수
              있어요.
            </p>
          ) : null}
        </div>
        <div className="beta-field">
          <label htmlFor="login-password" className="beta-label">
            비밀번호
          </label>
          <PasswordInput
            id="login-password"
            name="password"
            type="password"
            className="beta-input"
            autoComplete="current-password"
            disabled={!pageReady}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={missing === 'password' ? true : undefined}
            aria-describedby={missing === 'password' ? 'login-missing' : undefined}
          />
        </div>
        {missing !== null ? (
          <p id="login-missing" className="beta-note" role="alert">
            {missing === 'userId' ? '아이디를 입력해 주세요.' : '비밀번호를 입력해 주세요.'}
          </p>
        ) : null}

        <button
          type="submit"
          className="beta-btn beta-btn-primary"
          disabled={!pageReady || !ready || busy}
          aria-busy={busy || undefined}
        >
          {!ready ? '로그인 준비 중' : busy ? '확인 중' : '로그인'}
        </button>
      </form>
      {PASSWORD_RESET_OPEN ? (
        <p className="auth-center">
          <Link className="beta-link" to={BETA_ROUTE_PATHS.passwordReset}>
            비밀번호를 잊으셨나요?
          </Link>
        </p>
      ) : null}

      {phase === 'submitting' ? (
        <p className="beta-note" role="status">
          확인 중이에요. 잠시만 기다려 주세요.
        </p>
      ) : null}
      {phase === 'failed' ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          {limited ??
            (failure !== null ? FAILURE_MESSAGE[failure] : undefined) ??
            LOGIN_FAILED_NOTICE}
        </p>
      ) : null}
      {phase === 'expired' ? <AuthStatusGuidance kind="session_expired" /> : null}
      {phase === 'network' ? <AuthStatusGuidance kind="error" /> : null}
      {phase === 'failed' || phase === 'network' ? (
        // 실패 종류와 관계없이 같은 링크를 보인다. 아이디 형식인 입력만 라우터 state로 넘긴다.
        <p className="beta-note">
          <Link
            className="beta-link"
            to={BETA_ROUTE_PATHS.emailVerification}
            state={verifyLinkState(userId)}
          >
            {LOGIN_FAILED_VERIFY_LINK}
          </Link>
        </p>
      ) : null}
      {phase === 'preparing' ? (
        <p className="beta-note" role="status">
          로그인 연결 주소가 아직 정해지지 않아서 지금은 제출할 수 없어요. 임시 계정이나 로그인
          정보를 만들지 않아요.
        </p>
      ) : null}
    </AuthFrame>
  );
}
