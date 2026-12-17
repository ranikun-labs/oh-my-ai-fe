import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';

import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { useGatedSubmit, type SubmitFn } from '@/components/beta/useGatedSubmit';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { Input } from '@/components/ui/input';
import { LOGIN_AVAILABILITY } from '@/constants/availability';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { parseConsentEntry } from '@/lib/beta-api/consent-entry';
import { SHARED_IDENTITY_AUTH_URL } from '@/lib/beta-api';

export interface LoginInput {
  email: string;
  password: string;
}

interface LoginPageProps {
  // 제출 대상. 기본값은 Identity 주소 설정값이다. 지금은 null이라 요청을 만들지 않는다.
  submitTarget?: string | null;
  // 실제 제출 함수가 들어갈 자리(인증 연결 PR에서 채운다). 없으면 요청을 보내지 않는다.
  submit?: SubmitFn<LoginInput>;
}

const defaultSubmitTarget = LOGIN_AVAILABILITY === 'available' ? SHARED_IDENTITY_AUTH_URL : null;

// `/login` 가입·로그인 입구. 제출 경로가 정해지기 전에는 입력은 받되 제출은 '준비 중'으로 막는다.
// 로그인 성공 처리와 세션 발급은 없다(인증 연동 전).
export function LoginPage({ submitTarget = defaultSubmitTarget, submit }: LoginPageProps = {}) {
  const { phase, run, ready, busy } = useGatedSubmit<LoginInput>(submitTarget, submit);
  // G3 진입 쿼리 검사. 값은 화면에 보이지 않고, 통과한 값만 라우터 state로 동의 화면에 넘긴다.
  const entry = parseConsentEntry(useLocation().search);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [missing, setMissing] = useState<'email' | 'password' | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (email.trim() === '') {
      setMissing('email');
      return;
    }
    if (password === '') {
      setMissing('password');
      return;
    }
    setMissing(null);
    void run({ email: email.trim(), password });
  }

  return (
    <div className="beta-section">
      <section aria-labelledby="login-title" className="beta-panel">
        <span className="beta-pill">계정</span>
        <h1 id="login-title" className="beta-page-title">
          로그인
        </h1>
        <p className="beta-lead">
          계정 가입과 로그인은 공용 계정 서비스에서 처리해요. 이 화면은 그곳으로 가는 입구예요.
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
            AI 연결 요청을 받았어요. 연결 허용은 로그인 뒤 허용 화면에서 정해요.{' '}
            <Link
              className="beta-link"
              to={BETA_ROUTE_PATHS.oauthConsent}
              state={{ consentEntry: entry.entry }}
              replace
            >
              허용 화면으로 이동
            </Link>
          </p>
        ) : null}

        <form
          method="post"
          className="beta-form"
          aria-labelledby="login-title"
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="beta-field">
            <label htmlFor="login-email" className="beta-label">
              이메일
            </label>
            <Input
              id="login-email"
              name="email"
              type="email"
              className="beta-input"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={missing === 'email' ? true : undefined}
              aria-describedby={missing === 'email' ? 'login-missing' : undefined}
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
              {missing === 'email' ? '이메일을 입력해 주세요.' : '비밀번호를 입력해 주세요.'}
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
        {phase === 'failed' ? (
          <p className="beta-alert beta-alert-danger" role="alert">
            이메일 또는 비밀번호가 맞지 않아요. 다시 입력해 주세요.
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

      <p className="beta-note" role="status">
        아직 연결 준비 중이에요. 연결이 열리면 이 화면에서 로그인할 수 있어요.
      </p>

      <section aria-labelledby="login-next-title" className="beta-panel">
        <h2 id="login-next-title" className="beta-h3">
          로그인 전에 할 수 있는 일
        </h2>
        <div className="beta-row">
          <Link className="beta-link" to={BETA_ROUTE_PATHS.beta}>
            무료 베타 신청 안내
          </Link>
          <Link className="beta-link" to={BETA_ROUTE_PATHS.connect}>
            AI 연결 안내
          </Link>
        </div>
      </section>
    </div>
  );
}
