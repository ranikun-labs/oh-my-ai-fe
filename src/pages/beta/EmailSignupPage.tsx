import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';

import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { GoogleLoginButton } from '@/components/beta/GoogleLoginButton';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { SIGNUP_AGE_ID, SIGNUP_TERMS_ID, SignupNotice } from '@/components/beta/SignupNotice';
import { useGatedSubmit, type SubmitFn } from '@/components/beta/useGatedSubmit';
import { Input } from '@/components/ui/input';
import { DEVAI_LOGIN_ID_PATTERN, DEVAI_SIGNUP_RULES } from '@/constants/devai-auth';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { googleLoginAvailable } from '@/lib/beta-api/google-login';
import { devAiAuth } from '@/lib/devai-auth';
import type { SignupInput } from '@/lib/devai-auth/client';
import type { InitialVerificationSend } from '@/pages/beta/emailVerificationHandoff';

// 공개 웹 가입 화면(`/beta/signup`, DEC-176). 입력은 loginId·이메일·비밀번호뿐이다.
// 가입 성공(서버 201 verification_required)은 계정 생성일 뿐이다. 이메일 인증을 마쳐야 로그인할 수 있다(Open Beta, 운영자 승인 단계 없음).
// 가입 성공 뒤 첫 인증번호 요청을 이 제출 흐름에서 정확히 1번 보낸다(effect로 보내지 않아 StrictMode·재렌더에서 중복되지 않는다).
// 요청이 실패해도 가입은 성공이므로 인증 화면으로 가고, 결과(accepted·failed)만 넘겨 화면이 안내하게 한다.
// 비밀번호·인증 코드는 URL·라우터 state·저장소·로그에 남기지 않는다. 다음 화면에는 loginId와 요청 결과만 넘긴다.
// 초대 티켓(beta_signup_ticket) 경로는 이 화면이 읽지 않는다. 기존 초대 가입 화면은 SignupPage.tsx에 남겨 두었다.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIGNUP_TARGET: string | null = devAiAuth.isAvailable() ? 'devai-auth:signup' : null;

type SignupReason = 'invalid' | 'rate_limited' | 'network' | 'failed';

// 가입 성공 뒤 첫 인증번호 요청. 응답이 실패하거나 예외가 나도 가입 결과는 바꾸지 않는다.
// 시각은 응답을 받은 뒤에 찍는다(서버 발급 이후 기준으로 재발송 잠금을 세기 위해).
async function requestFirstVerification(loginId: string): Promise<InitialVerificationSend> {
  try {
    const result = await devAiAuth.requestEmailVerification(loginId);
    return { outcome: result.kind === 'ok' ? 'accepted' : 'failed', at: Date.now() };
  } catch {
    return { outcome: 'failed', at: Date.now() };
  }
}

export interface EmailSignupPageProps {
  submitTarget?: string | null;
  submit?: SubmitFn<SignupInput>;
}

export function EmailSignupPage({
  submitTarget = SIGNUP_TARGET,
  submit,
}: EmailSignupPageProps = {}) {
  const navigate = useNavigate();
  const [reason, setReason] = useState<SignupReason | null>(null);
  const submittedLoginId = useRef('');
  const firstSend = useRef<InitialVerificationSend | null>(null);

  const gatedSubmit: SubmitFn<SignupInput> = async (target, input) => {
    setReason(null);
    submittedLoginId.current = input.loginId;
    firstSend.current = null;
    if (submit !== undefined) return submit(target, input);
    const result = await devAiAuth.signup(input);
    if (result.kind === 'ok') {
      firstSend.current = await requestFirstVerification(input.loginId);
      return 'done';
    }
    if (result.kind === 'unavailable') return 'failed';
    switch (result.reason) {
      case 'network':
      case 'temporarily_unavailable':
        return 'network';
      case 'rate_limited':
        setReason('rate_limited');
        return 'failed';
      case 'invalid_input':
        setReason('invalid');
        return 'failed';
      default:
        setReason('failed');
        return 'failed';
    }
  };
  const { phase, run, ready, busy } = useGatedSubmit<SignupInput>(submitTarget, gatedSubmit);

  const [loginId, setLoginId] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  // 필수 확인 2개. 처음에는 해제 상태이고, 화면 안에서만 쓴다(서버로 보내거나 저장하지 않는다).
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const loginIdOk = DEVAI_LOGIN_ID_PATTERN.test(loginId.trim());
  const emailOk = EMAIL_PATTERN.test(email.trim());
  const passwordBytes = new TextEncoder().encode(password).length;
  const passwordOk =
    password.length >= DEVAI_SIGNUP_RULES.passwordMinChars &&
    passwordBytes <= DEVAI_SIGNUP_RULES.passwordMaxBytes;
  const confirmOk = password !== '' && password === confirm;

  // 가입 성공이면 인증 화면으로 간다. 넘기는 값은 loginId와 첫 요청 결과(accepted·failed)뿐이다.
  useEffect(() => {
    if (phase !== 'done') return;
    const send = firstSend.current;
    void navigate(BETA_ROUTE_PATHS.emailVerification, {
      state: send
        ? { loginId: submittedLoginId.current, initialSend: send }
        : { loginId: submittedLoginId.current },
    });
  }, [phase, navigate]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    // 화면 순서대로 처음 틀린 칸으로 초점을 옮긴다.
    const checks: [boolean, string][] = [
      [loginIdOk, 'signup-login-id'],
      [emailOk, 'signup-email'],
      [passwordOk, 'signup-password'],
      [confirmOk, 'signup-password-confirm'],
      [ageConfirmed, SIGNUP_AGE_ID],
      [termsAgreed, SIGNUP_TERMS_ID],
    ];
    const firstInvalid = checks.find(([ok]) => !ok);
    if (firstInvalid) {
      document.getElementById(firstInvalid[1])?.focus();
      return;
    }
    void run({ loginId: loginId.trim(), email: email.trim(), password });
  }

  const loginIdError = attempted && !loginIdOk;
  const emailError = attempted && !emailOk;
  const passwordError = attempted && !passwordOk;
  const confirmError = attempted && password !== '' && !confirmOk;

  return (
    <div className="beta-section">
      <section aria-labelledby="signup-title" className="beta-panel">
        <span className="beta-pill">계정 만들기</span>
        <h1 id="signup-title" className="beta-h2">
          계정 만들기
        </h1>
        <p className="beta-lead">
          아이디, 이메일, 비밀번호를 입력해 주세요. 가입 뒤 이메일 인증을 하면 로그인할 수 있어요.
        </p>
        <p className="beta-note">
          신청이나 초대 없이 가입할 수 있어요. 로그인한 뒤에는 연결 안내에 따라 Claude에 Dev AI를
          등록해요.
        </p>

        <GoogleLoginButton />
        {googleLoginAvailable() ? (
          <p className="beta-note">
            Google로 가입하면 아이디·비밀번호 입력과 이메일 인증이 필요 없어요.
          </p>
        ) : null}

        <form
          method="post"
          className="beta-form"
          aria-labelledby="signup-title"
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="beta-field">
            <label htmlFor="signup-login-id" className="beta-label">
              아이디
            </label>
            <Input
              id="signup-login-id"
              name="loginId"
              type="text"
              autoComplete="username"
              className="beta-input"
              value={loginId}
              onChange={(event) => setLoginId(event.target.value)}
              aria-invalid={loginIdError ? true : undefined}
              aria-describedby={loginIdError ? 'signup-login-id-error' : 'signup-login-id-hint'}
            />
            <p id="signup-login-id-hint" className="beta-note">
              영문·숫자·점(.)·밑줄(_)·하이픈(-)을 써서 4~32자로 입력해 주세요. 점·밑줄·하이픈은
              연달아 쓸 수 없고, 맨 앞과 맨 끝은 영문이나 숫자여야 해요.
            </p>
            {loginIdError ? (
              <p id="signup-login-id-error" className="beta-note" role="alert">
                아이디는 영문·숫자·점(.)·밑줄(_)·하이픈(-)을 써서 4~32자로 입력해 주세요.
                점·밑줄·하이픈은 연달아 쓸 수 없고, 맨 앞과 맨 끝은 영문이나 숫자여야 해요.
              </p>
            ) : null}
          </div>

          <div className="beta-field">
            <label htmlFor="signup-email" className="beta-label">
              이메일
            </label>
            <Input
              id="signup-email"
              name="email"
              type="email"
              autoComplete="email"
              className="beta-input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? 'signup-email-error' : undefined}
            />
            {emailError ? (
              <p id="signup-email-error" className="beta-note" role="alert">
                이메일 주소를 확인해 주세요.
              </p>
            ) : null}
          </div>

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
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? 'signup-password-error' : 'signup-password-hint'}
            />
            <p id="signup-password-hint" className="beta-note">
              {DEVAI_SIGNUP_RULES.passwordMinChars}자 이상으로 입력해 주세요.
            </p>
            {passwordError ? (
              <p id="signup-password-error" className="beta-note" role="alert">
                비밀번호는 {DEVAI_SIGNUP_RULES.passwordMinChars}자 이상,{' '}
                {DEVAI_SIGNUP_RULES.passwordMaxBytes}바이트 이하로 입력해 주세요.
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
              aria-invalid={confirmError ? true : undefined}
              aria-describedby={confirmError ? 'signup-confirm-error' : undefined}
            />
            {confirmError ? (
              <p id="signup-confirm-error" className="beta-note" role="alert">
                비밀번호가 서로 달라요. 같은 비밀번호를 두 번 입력해 주세요.
              </p>
            ) : null}
          </div>

          <SignupNotice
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
        {phase === 'failed' && reason === 'invalid' ? (
          <p className="beta-alert beta-alert-danger" role="alert">
            입력한 내용을 다시 확인해 주세요. 아이디·이메일 형식과 비밀번호 조건을 확인해 주세요.
          </p>
        ) : null}
        {phase === 'failed' && reason === 'rate_limited' ? (
          <p className="beta-alert beta-alert-warn" role="alert">
            요청이 많아 잠시 제한됐어요. 잠시 뒤 다시 시도해 주세요.
          </p>
        ) : null}
        {phase === 'failed' && (reason === 'failed' || reason === null) ? (
          <p className="beta-alert beta-alert-danger" role="alert">
            가입을 완료하지 못했어요. 입력을 확인하고 다시 시도해 주세요.
          </p>
        ) : null}
        {phase === 'network' ? <AuthStatusGuidance kind="error" /> : null}
        {phase === 'preparing' ? (
          <p className="beta-note" role="status">
            가입 연결 주소가 아직 정해지지 않아서 지금은 가입할 수 없어요.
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
