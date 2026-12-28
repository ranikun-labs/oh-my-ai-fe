import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { GoogleLoginButton } from '@/components/beta/GoogleLoginButton';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { SIGNUP_AGE_ID, SIGNUP_TERMS_ID, SignupNotice } from '@/components/beta/SignupNotice';
import { Input } from '@/components/ui/input';
import { DEVAI_SIGNUP_RULES } from '@/constants/devai-auth';
import { PASSWORD_RESET_OPEN } from '@/constants/password-reset-open';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { TERMS_VERSION } from '@/constants/terms-version';
import { googleButtonVisible } from '@/lib/beta-api/google-login';
import { rateLimitedText } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';
import {
  clearSignupMarker,
  readSignupMarker,
  saveSignupMarker,
} from '@/lib/devai-auth/signup-marker';

// 이메일로 가입하는 화면(RPL-673). 아이디를 묻지 않는다. 서버가 내부 로그인 ID를 만들고 가입 표식을 준다.
// 가입 표식은 이 탭의 sessionStorage에만 둔다. 이메일은 라우터 state(메모리)로만 다음 화면에 넘긴다.
// 가입 응답은 신규와 이미 가입된 이메일이 같은 모양이라, 화면은 계정이 있는지 알려 주지 않는다.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LATER = '지금은 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요.';

type SignupReason =
  'invalid' | 'consent_required' | 'terms_changed' | 'closed' | 'rate_limited' | 'failed';

interface CodeState {
  email: string;
  sent: boolean;
}

// 가입 화면. 가입 성공이면 표식을 저장하고 인증번호를 한 번 요청한 뒤 코드 입력 화면으로 간다.
export function EmailOnlySignupForm() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<SignupReason | 'network' | null>(null);
  const [retryAfter, setRetryAfter] = useState<number | undefined>(undefined);

  const emailOk = EMAIL_PATTERN.test(email.trim());
  const passwordBytes = new TextEncoder().encode(password).length;
  const passwordOk =
    password.length >= DEVAI_SIGNUP_RULES.passwordMinChars &&
    passwordBytes <= DEVAI_SIGNUP_RULES.passwordMaxBytes;
  const confirmOk = password !== '' && password === confirm;

  async function run(emailValue: string) {
    setBusy(true);
    setReason(null);
    try {
      const result = await devAiAuth.signupByEmail({
        email: emailValue,
        password,
        ageConfirmed,
        termsAgreed,
        termsVersion: TERMS_VERSION,
      });
      if (result.kind === 'ok') {
        // 표식을 남기지 못하면 인증을 이어갈 수 없으므로 가입을 완료한 것으로 보지 않는다.
        if (!saveSignupMarker(result.signupMarker)) {
          setReason('failed');
          return;
        }
        const sent = await devAiAuth.requestSignupCode(emailValue, result.signupMarker);
        const state: CodeState = { email: emailValue, sent: sent.kind === 'ok' };
        void navigate(BETA_ROUTE_PATHS.signupCode, { state });
        return;
      }
      if (result.kind === 'unavailable') {
        setReason('closed');
        return;
      }
      if (result.kind === 'error') {
        switch (result.reason) {
          case 'network':
            setReason('network');
            return;
          case 'temporarily_unavailable':
            setReason('closed');
            return;
          case 'consent_required':
            setReason('consent_required');
            return;
          case 'terms_changed':
            // 예전 약관에 한 동의를 다시 보내지 않도록 해제한다.
            setTermsAgreed(false);
            setAttempted(false);
            setReason('terms_changed');
            return;
          case 'rate_limited':
            setReason('rate_limited');
            setRetryAfter(result.retryAfter);
            return;
          case 'invalid_input':
            setReason('invalid');
            return;
          default:
            setReason('failed');
            return;
        }
      }
    } catch {
      setReason('failed');
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    const checks: [boolean, string][] = [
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
    void run(email.trim());
  }

  const emailError = attempted && !emailOk;
  const passwordError = attempted && !passwordOk;
  const confirmError = attempted && password !== '' && !confirmOk;

  return (
    <AuthFrame
      titleId="signup-title"
      title="계정 만들기"
      lead="이메일과 비밀번호로 가입해요. 메일로 받은 인증번호를 입력하면 끝나요."
      below={
        <>
          <p className="auth-center">
            이미 계정이 있으신가요?
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인
            </Link>
          </p>
          <p className="auth-center">
            아이디로 가입하고 이메일 인증을 못 마쳤나요?
            <Link className="beta-link" to={BETA_ROUTE_PATHS.emailVerification}>
              이메일 인증하기
            </Link>
          </p>
        </>
      }
    >
      {googleButtonVisible() ? (
        <>
          <GoogleLoginButton />
          <p className="auth-center">
            Google로 가입하면 아이디·비밀번호 입력과 이메일 인증이 필요 없어요.
          </p>
          <p className="auth-or">또는 이메일로 가입</p>
        </>
      ) : null}

      <form
        method="post"
        className="beta-form"
        aria-labelledby="signup-title"
        noValidate
        onSubmit={handleSubmit}
      >
        <div className="beta-field">
          <label htmlFor="signup-email" className="beta-label">
            이메일
          </label>
          <Input
            id="signup-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            className="beta-input"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? 'signup-email-error' : 'signup-email-hint'}
          />
          {emailError ? (
            <p id="signup-email-error" className="beta-note" role="alert">
              이메일 주소를 확인해 주세요.
            </p>
          ) : (
            <p id="signup-email-hint" className="beta-note">
              인증번호를 받을 주소예요. 인증을 마치면 이 이메일로 로그인해요.
            </p>
          )}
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
          {passwordError ? (
            <p id="signup-password-error" className="beta-note" role="alert">
              비밀번호는 {DEVAI_SIGNUP_RULES.passwordMinChars}자 이상,{' '}
              {DEVAI_SIGNUP_RULES.passwordMaxBytes}바이트 이하로 입력해 주세요.
            </p>
          ) : (
            <p id="signup-password-hint" className="beta-note">
              {DEVAI_SIGNUP_RULES.passwordMinChars}자 이상으로 입력해 주세요.
            </p>
          )}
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
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? '확인 중' : '가입하기'}
        </button>
      </form>

      {reason === 'consent_required' ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          만 14세 이상 확인과 이용약관 동의가 필요해요. 두 항목을 확인하고 다시 눌러 주세요.
        </p>
      ) : null}
      {reason === 'terms_changed' ? (
        <p className="beta-alert beta-alert-warn" role="alert">
          이용약관이 바뀌었어요. 새 약관을 읽고 다시 동의해 주세요.
        </p>
      ) : null}
      {reason === 'closed' ? (
        <p className="beta-alert beta-alert-warn" role="alert">
          지금은 가입을 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요.
        </p>
      ) : null}
      {reason === 'rate_limited' ? (
        <p className="beta-alert beta-alert-warn" role="alert">
          {rateLimitedText(retryAfter)}
        </p>
      ) : null}
      {reason === 'invalid' || reason === 'failed' ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          가입을 완료하지 못했어요. 입력을 확인하고 다시 시도해 주세요.
        </p>
      ) : null}
      {reason === 'network' ? <AuthStatusGuidance kind="error" /> : null}
    </AuthFrame>
  );
}

// 인증번호 입력 화면. 가입 표식이 이 탭에 없으면(다른 기기, 새 창, 탭을 닫은 뒤) 입력칸 없이 다시 가입을 안내한다.
export function EmailOnlySignupCodePage() {
  const location = useLocation();
  const state = location.state as Partial<CodeState> | null;
  const [marker] = useState<string | null>(() => readSignupMarker());
  const email = typeof state?.email === 'string' && state.email !== '' ? state.email : null;
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState<string | null>(
    state?.sent === false ? '인증번호를 보내지 못했어요. 다시 받기를 눌러 주세요.' : null,
  );
  const [attempted, setAttempted] = useState(false);

  if (marker === null || email === null) {
    return (
      <AuthFrame
        titleId="signup-code-title"
        title="계정 만들기"
        lead="가입을 시작한 창에서 이어서 해 주세요. 창을 닫았다면 다시 가입해 주세요."
      >
        <Link
          className="beta-btn beta-btn-primary"
          to={BETA_ROUTE_PATHS.signup}
          onClick={() => clearSignupMarker()}
        >
          다시 가입하기
        </Link>
      </AuthFrame>
    );
  }

  if (done) {
    return (
      <AuthFrame titleId="signup-code-title" title="이메일 인증이 끝났어요">
        <section className="beta-alert" role="status" aria-label="인증 완료">
          <p>
            이제 평소 쓰는 Claude에 연결하면 돼요. 연결하는 중에 Dev AI 로그인 화면이 열리면
            로그인에는 가입한 이메일과 비밀번호를 써요.
          </p>
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.connect}>
            Claude에 연결하기
          </Link>
          <p>
            연결은 나중에 할까요?{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인 화면으로
            </Link>
          </p>
        </section>
      </AuthFrame>
    );
  }

  const codeOk = /^\d{6}$/.test(code.trim());
  const codeError = attempted && !codeOk;

  async function confirmCode(signupMarker: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await devAiAuth.confirmSignupCode({
        email: email as string,
        signupMarker,
        code: code.trim(),
      });
      if (result.kind === 'ok') {
        // 인증을 마쳤으므로 표식을 지운다.
        clearSignupMarker();
        setDone(true);
        return;
      }
      if (result.kind === 'error' && result.reason === 'rate_limited') {
        setMessage(rateLimitedText(result.retryAfter));
        return;
      }
      if (result.kind === 'error' && result.reason === 'network') {
        setMessage(LATER);
        return;
      }
      // 맞지 않음, 만료, 표식 문제는 서버가 모두 같은 400으로 준다. 같은 안내를 보인다.
      setMessage(
        '인증번호가 맞지 않거나 더 이상 쓸 수 없어요. 가장 최근 메일의 번호를 입력하거나 인증번호를 다시 받아 주세요.',
      );
    } catch {
      setMessage(LATER);
    } finally {
      setBusy(false);
    }
  }

  async function resend(signupMarker: string) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await devAiAuth.requestSignupCode(email as string, signupMarker);
      if (result.kind === 'ok') {
        setMessage('인증번호 요청을 접수했어요. 메일이 안 보이면 스팸함을 확인해 주세요.');
        return;
      }
      if (result.kind === 'error' && result.reason === 'rate_limited') {
        setMessage(rateLimitedText(result.retryAfter));
        return;
      }
      setMessage(LATER);
    } catch {
      setMessage(LATER);
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttempted(true);
    if (!codeOk) {
      document.getElementById('signup-code')?.focus();
      return;
    }
    void confirmCode(marker as string);
  }

  const describedBy =
    [codeError ? 'signup-code-error' : null, message !== null ? 'signup-code-message' : null]
      .filter(Boolean)
      .join(' ') || undefined;

  return (
    <AuthFrame
      titleId="signup-code-title"
      title="인증번호를 입력해 주세요"
      lead={`${email} 주소로 보낸 6자리 인증번호를 입력해 주세요.`}
    >
      <form
        method="post"
        className="beta-form"
        aria-labelledby="signup-code-title"
        noValidate
        onSubmit={handleSubmit}
      >
        <div className="beta-field">
          <label htmlFor="signup-code" className="beta-label">
            인증번호 6자리
          </label>
          <Input
            id="signup-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            className="beta-input"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={codeError ? true : undefined}
            aria-describedby={describedBy}
          />
          {codeError ? (
            <p id="signup-code-error" className="beta-note" role="alert">
              메일로 받은 6자리 숫자를 입력해 주세요.
            </p>
          ) : null}
        </div>
        {message !== null ? (
          <p id="signup-code-message" className="beta-alert beta-alert-danger" role="alert">
            {message}
          </p>
        ) : null}
        <button
          type="submit"
          className="beta-btn beta-btn-primary"
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? '확인 중' : '인증 확인하기'}
        </button>
      </form>
      <button
        type="button"
        className="beta-btn beta-btn-second"
        disabled={busy}
        onClick={() => void resend(marker)}
      >
        인증번호 다시 받기
      </button>
      <p className="beta-note" role="status">
        메일이 오지 않나요? 스팸함을 확인해 주세요. 이미 가입한 이메일이라면{' '}
        {PASSWORD_RESET_OPEN ? (
          <>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인
            </Link>
            하거나{' '}
            <Link className="beta-link" to={BETA_ROUTE_PATHS.passwordReset}>
              비밀번호를 재설정
            </Link>
            해 주세요.
          </>
        ) : (
          <>
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인
            </Link>
            해 주세요.
          </>
        )}
      </p>
      <p className="beta-note">
        인증번호가 맞지 않거나 시간이 지났다면 '인증번호 다시 받기'를 눌러 주세요. 여러 번 해도 안
        되면{' '}
        <Link
          className="beta-link"
          to={BETA_ROUTE_PATHS.signup}
          onClick={() => clearSignupMarker()}
        >
          다시 가입
        </Link>
        해 주세요.
      </p>
    </AuthFrame>
  );
}
