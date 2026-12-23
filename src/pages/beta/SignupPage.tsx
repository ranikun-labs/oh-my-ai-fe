import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { GoogleLoginButton } from '@/components/beta/GoogleLoginButton';
import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { useGatedSubmit, type SubmitFn } from '@/components/beta/useGatedSubmit';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { SIGNUP_SUBMIT_TARGET } from '@/constants/beta-api';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 가입 입력은 비밀번호 두 칸뿐이다. 이메일·이름은 받지 않는다.
// 초대 수락 뒤 가입 티켓은 HttpOnly 쿠키로만 전달되므로 이 화면은 티켓을 읽거나 저장하거나 URL에 두지 않는다.
export interface SignupInput {
  password: string;
}

interface SignupPageProps {
  submitTarget?: string | null;
  submit?: SubmitFn<SignupInput>;
}

// `/beta/signup` 초대받은 사용자의 가입 화면. 제출 경로가 null인 동안 요청을 만들지 않는다.
// 클라이언트 검증은 입력 여부와 두 칸 일치만 본다. 비밀번호 규칙은 가입 서비스가 정한다(미확정).
export function SignupPage({ submitTarget = SIGNUP_SUBMIT_TARGET, submit }: SignupPageProps = {}) {
  const { phase, run, ready, busy } = useGatedSubmit<SignupInput>(submitTarget, submit);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [attempted, setAttempted] = useState(false);

  const emptyError = attempted && password === '';
  const mismatchError = attempted && password !== '' && password !== confirm;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (password === '' || password !== confirm) return;
    void run({ password });
  }

  return (
    <div className="beta-section">
      <JourneyStepper current={3} />
      <section aria-labelledby="signup-title" className="beta-panel">
        <p className="beta-state">
          <strong>현재 상태: {ready ? '가입 입력 중' : '가입 준비 중'}</strong>
          다음 행동:{' '}
          {ready
            ? '비밀번호를 두 번 입력하고 가입해요.'
            : '가입 연결이 열리면 비밀번호를 입력해요. 지금은 입력만 가능해요.'}
        </p>
        <span className="beta-pill">초대받은 분</span>
        <h1 id="signup-title" className="beta-h2">
          계정 만들기
        </h1>
        <p className="beta-lead">초대 수락 뒤 이어지는 가입 화면이에요. 비밀번호를 정해 주세요.</p>

        <GoogleLoginButton />

        <form
          method="post"
          className="beta-form"
          aria-labelledby="signup-title"
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="beta-field">
            <label htmlFor="signup-password" className="beta-label">
              비밀번호
            </label>
            <PasswordInput
              id="signup-password"
              name="password"
              type="password"
              className="beta-input"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={emptyError ? true : undefined}
              aria-describedby={emptyError ? 'signup-password-error' : 'signup-password-hint'}
            />
            <p id="signup-password-hint" className="beta-note">
              비밀번호 규칙은 가입 서비스에서 정한 기준을 따라요.
            </p>
            {emptyError ? (
              <p id="signup-password-error" className="beta-note" role="alert">
                비밀번호를 입력해 주세요.
              </p>
            ) : null}
          </div>
          <div className="beta-field">
            <label htmlFor="signup-password-confirm" className="beta-label">
              비밀번호 확인
            </label>
            <PasswordInput
              id="signup-password-confirm"
              name="passwordConfirm"
              type="password"
              className="beta-input"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              aria-invalid={mismatchError ? true : undefined}
              aria-describedby={mismatchError ? 'signup-confirm-error' : undefined}
            />
            {mismatchError ? (
              <p id="signup-confirm-error" className="beta-note" role="alert">
                비밀번호가 서로 달라요. 같은 비밀번호를 두 번 입력해 주세요.
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            className="beta-btn beta-btn-primary"
            disabled={!ready || busy}
            aria-busy={busy || undefined}
          >
            {!ready ? '가입 준비 중' : busy ? '확인 중' : '가입하기'}
          </button>
        </form>

        {phase === 'submitting' ? (
          <p className="beta-note" role="status">
            확인 중이에요. 잠시만 기다려 주세요.
          </p>
        ) : null}
        {phase === 'failed' ? (
          <p className="beta-alert beta-alert-danger" role="alert">
            가입을 완료하지 못했어요. 입력을 확인하고 다시 시도해 주세요.
          </p>
        ) : null}
        {phase === 'expired' ? <AuthStatusGuidance kind="link_expired" /> : null}
        {phase === 'network' ? <AuthStatusGuidance kind="error" /> : null}
        {phase === 'preparing' ? (
          <p className="beta-note" role="status">
            가입 연결 주소가 아직 정해지지 않아서 지금은 제출할 수 없어요.
          </p>
        ) : null}
      </section>

      <section aria-labelledby="signup-next-title" className="beta-panel">
        <h2 id="signup-next-title" className="beta-h3">
          이미 가입하셨나요?
        </h2>
        <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
          로그인 화면으로 이동
        </Link>
      </section>
    </div>
  );
}
