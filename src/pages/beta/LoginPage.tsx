import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { GoogleLoginButton } from '@/components/beta/GoogleLoginButton';
import { useGatedSubmit, type SubmitFn } from '@/components/beta/useGatedSubmit';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { Input } from '@/components/ui/input';
import { LOGIN_AVAILABILITY } from '@/constants/availability';
import { LOGIN_URL } from '@/constants/beta-api';
import { PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { isConsentEntry, parseConsentEntry } from '@/lib/beta-api/consent-entry';
import { DEVAI_LOGIN_TARGET, loginViaDevAi } from '@/lib/beta-api/auth-session';
import { createLoginApi, type LoginFailure } from '@/lib/beta-api/login';
import { clearAccessToken, setAccessToken } from '@/lib/beta-api/session';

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

// 가입 화면은 Dev AI 인증 클라이언트를 쓸 수 있을 때만 제출할 수 있다. 그때만 가입으로 연결한다.
const SIGNUP_READY = DEVAI_LOGIN_TARGET !== null;

const FAILURE_MESSAGE: Partial<Record<LoginFailure, string>> = {
  invalid_input: '아이디와 비밀번호 입력을 확인해 주세요.',
  bad_credentials: '아이디 또는 비밀번호가 맞지 않아요. 다시 입력해 주세요.',
  server: '로그인을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  malformed: '로그인을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  failed: '로그인을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
};

// `/login` 가입·로그인 입구. 제출 경로가 정해지기 전에는 입력은 받되 제출은 '준비 중'으로 막는다.
// 로그인 성공 시 access token은 메모리(session.ts)에만 두고, 유효한 G3 진입값이 있으면 동의 화면으로 넘긴다.
export function LoginPage({ submitTarget = defaultSubmitTarget, submit }: LoginPageProps = {}) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState<'userId' | 'password' | null>(null);
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const gatedSubmit: SubmitFn<LoginInput> = async (target, input) => {
    setFailure(null);
    // 새 로그인을 시작하면 이전 토큰을 먼저 버린다. 실패·유실 뒤에 옛 Bearer가 남아 쓰이지 않게 한다.
    clearAccessToken();
    if (submit !== undefined) {
      const outcome = await submit(target, input);
      if (outcome === 'done') setPassword('');
      return outcome;
    }
    const viaDevAi = DEVAI_LOGIN_TARGET !== null && target === DEVAI_LOGIN_TARGET;
    const result = viaDevAi
      ? await loginViaDevAi(input)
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
    return 'failed';
  };
  const { phase, run, ready, busy } = useGatedSubmit<LoginInput>(submitTarget, gatedSubmit);
  const navigate = useNavigate();
  // G3 진입 쿼리 검사. 값은 화면에 보이지 않고, 통과한 값만 라우터 state로 동의 화면에 넘긴다.
  const entry = parseConsentEntry(useLocation().search);

  // 성공 뒤 이동. entry는 다시 검증하며 인증 근거로 쓰지 않는다. 값은 라우터 state(메모리)로만 넘긴다.
  useEffect(() => {
    if (phase !== 'done') return;
    if (entry.kind === 'ok' && isConsentEntry(entry.entry)) {
      void navigate(BETA_ROUTE_PATHS.oauthConsent, { state: { consentEntry: entry.entry } });
    }
    // entry는 phase가 done이 된 시점의 값만 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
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

  return (
    <div className="beta-section">
      <section aria-labelledby="login-title" className="beta-panel">
        <span className="beta-pill">계정</span>
        <h1 id="login-title" className="beta-page-title">
          로그인
        </h1>
        <p className="beta-lead">
          {ready
            ? '가입할 때 정한 아이디와 비밀번호로 로그인해 주세요.'
            : '계정 가입과 로그인은 공용 계정 서비스에서 처리해요. 이 화면은 그곳으로 가는 입구예요.'}
        </p>

        {entry.kind === 'invalid' ? (
          <div className="beta-alert beta-alert-warn" role="alert">
            <p>
              <strong>연결 요청 정보가 올바르지 않아요</strong>
            </p>
            <p>AI 앱에서 연결을 처음부터 다시 시작해 주세요.</p>
          </div>
        ) : null}
        {entry.kind === 'ok' ? (
          <p className="beta-note" role="status">
            {ready
              ? 'AI 연결 요청을 받았어요. 로그인하면 이어서 연결 허용 화면으로 안내해요.'
              : 'AI 연결 요청을 받았어요. 로그인이 열리면 이어서 연결 허용 화면으로 안내해요.'}
          </p>
        ) : null}

        <GoogleLoginButton entry={entry} />

        <form
          method="post"
          className="beta-form"
          aria-labelledby="login-title"
          noValidate
          onSubmit={handleSubmit}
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
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
              aria-invalid={missing === 'userId' ? true : undefined}
              aria-describedby={missing === 'userId' ? 'login-missing' : undefined}
            />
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
            disabled={!ready || busy}
            aria-busy={busy || undefined}
          >
            {!ready ? '로그인 준비 중' : busy ? '확인 중' : '로그인'}
          </button>
        </form>

        {phase === 'submitting' ? (
          <p className="beta-note" role="status">
            확인 중이에요. 잠시만 기다려 주세요.
          </p>
        ) : null}
        {phase === 'failed' && failure !== 'not_granted' ? (
          <p className="beta-alert beta-alert-danger" role="alert">
            {(failure !== null ? FAILURE_MESSAGE[failure] : undefined) ??
              '아이디 또는 비밀번호가 맞지 않아요. 다시 입력해 주세요.'}
          </p>
        ) : null}
        {phase === 'done' && entry.kind !== 'ok' ? (
          <p className="beta-note" role="status">
            로그인했어요. 연결을 이어가려면 AI 앱에서 연결을 처음부터 다시 시작해 주세요.
          </p>
        ) : null}
        {phase === 'failed' && failure === 'not_granted' ? (
          // 서버(403 DEV_AI_NOT_GRANTED)는 미인증 계정과 이용이 제한된 계정을 구분해 주지 않는다. 그래서 어느 쪽인지 단정하지 않는다.
          <section className="beta-alert beta-alert-warn" role="status" aria-label="로그인 안내">
            <p>
              <strong>아직 로그인할 수 없어요</strong>
            </p>
            <p>
              이메일 인증을 아직 마치지 않았다면 먼저 인증해 주세요. 아래 링크에서 인증 화면으로 갈
              수 있어요.
            </p>
            <p>
              이메일 인증을 마쳤는데도 로그인할 수 없다면 이용이 제한된 계정일 수 있어요.{' '}
              {PRIVACY_NOTICE.generalContactChannel ?? '문의 채널'}로 문의해 주세요.
            </p>
          </section>
        ) : null}
        {phase === 'failed' ? (
          <p className="beta-note">
            <Link className="beta-link" to={BETA_ROUTE_PATHS.emailVerification}>
              이메일 인증을 아직 마치지 않았나요?
            </Link>
          </p>
        ) : null}
        {phase === 'expired' ? <AuthStatusGuidance kind="session_expired" /> : null}
        {phase === 'network' ? <AuthStatusGuidance kind="error" /> : null}
        {phase === 'preparing' ? (
          <p className="beta-note" role="status">
            로그인 연결 주소가 아직 정해지지 않아서 지금은 제출할 수 없어요. 임시 계정이나 로그인
            정보를 만들지 않아요.
          </p>
        ) : null}
      </section>

      {ready ? null : (
        <p className="beta-note" role="status">
          아직 연결 준비 중이에요. 연결이 열리면 이 화면에서 로그인할 수 있어요.
        </p>
      )}

      <section aria-labelledby="login-next-title" className="beta-panel">
        <h2 id="login-next-title" className="beta-h3">
          {SIGNUP_READY ? '아직 계정이 없나요?' : '로그인 전에 할 수 있는 일'}
        </h2>
        <div className="beta-row">
          {SIGNUP_READY ? (
            <Link className="beta-link" to={BETA_ROUTE_PATHS.signup}>
              회원가입
            </Link>
          ) : (
            <span className="beta-status beta-status-preparing">가입 준비 중</span>
          )}
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            AI 연결 안내
          </Link>
        </div>
      </section>
    </div>
  );
}
