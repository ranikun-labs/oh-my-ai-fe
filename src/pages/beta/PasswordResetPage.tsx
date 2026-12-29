import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { Input } from '@/components/ui/input';
import { DEVAI_PASSWORD_RESET, DEVAI_SIGNUP_RULES } from '@/constants/devai-auth';
import { PASSWORD_RESET_OPEN } from '@/constants/password-reset-open';
import { PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';
import { useSecondsLeft } from '@/lib/useSecondsLeft';

// 비밀번호 재설정(`/password-reset`, 인증 계약 부록 P). 이메일 입력 → 코드와 새 비밀번호 → 완료.
// 이메일·코드·비밀번호는 이 화면의 메모리에만 둔다. 주소·라우터 state·저장소·로그에 남기지 않는다. 새로고침하면 처음부터 시작한다.
// 서버는 계정이 있는지 알려 주지 않는다. 화면도 '메일을 보냈다'고 단정하지 않는다.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_PATTERN = new RegExp(`^\\d{${DEVAI_PASSWORD_RESET.codeDigits}}$`);

const ACCEPTED =
  '입력한 주소로 가입한 계정이 있으면 메일을 보냈어요. 몇 분 안에 오지 않으면 스팸함을 확인해 주세요. 가입할 때 이메일 인증을 마치지 않았다면 인증부터 마쳐 주세요.';
const EFFECT =
  '비밀번호를 바꾸면 모든 기기에서 로그아웃되고, 연결한 Claude도 끊겨요. Claude는 새 비밀번호로 로그인한 뒤 다시 연결해야 해요.';
const LATER = '지금은 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요.';
const CHECK_EMAIL = '이메일 주소를 확인해 주세요.';
const CODE_REJECTED =
  '코드가 맞지 않거나 더 이상 쓸 수 없어요. 가장 최근 메일의 코드를 확인하거나 새 코드를 받아 주세요.';

type Message = { text: string; loginLink?: boolean } | null;

// 이 시간을 넘게 기다려야 하면(시계 차이 등) 숫자 안내를 그대로 보인다.
const LOGIN_WAIT_TEXT_LIMIT_SECONDS = 20;

export function PasswordResetPage() {
  return PASSWORD_RESET_OPEN ? <PasswordResetFlow /> : <PasswordResetClosed />;
}

function PasswordResetClosed() {
  return (
    <AuthFrame
      titleId="reset-title"
      title="비밀번호 재설정"
      lead={`비밀번호 재설정은 준비 중이에요. 급하면 ${PRIVACY_NOTICE.generalContactChannel}으로 문의해 주세요.`}
    >
      <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.login}>
        로그인 화면으로
      </Link>
    </AuthFrame>
  );
}

function PasswordResetFlow() {
  const [step, setStep] = useState<'request' | 'confirm' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [message, setMessage] = useState<Message>(null);
  const [acceptedAt, setAcceptedAt] = useState<number | null>(null);
  const [done, setDone] = useState<{ at: number; wait: number } | null>(null);
  const resendLeft = useSecondsLeft(acceptedAt, DEVAI_PASSWORD_RESET.resendWaitSeconds);
  const loginLeft = useSecondsLeft(done?.at ?? null, done?.wait ?? 0);

  const target = email.trim();
  const emailOk = EMAIL_PATTERN.test(target);
  const codeOk = CODE_PATTERN.test(code.trim());
  const passwordOk =
    password.length >= DEVAI_SIGNUP_RULES.passwordMinChars &&
    new TextEncoder().encode(password).length <= DEVAI_SIGNUP_RULES.passwordMaxBytes;
  const againOk = password !== '' && password === again;

  // 단계가 바뀌면 제목으로 초점을 옮겨 스크린리더가 새 단계를 읽게 한다.
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    const title = document.getElementById('reset-title');
    title?.setAttribute('tabindex', '-1');
    title?.focus();
  }, [step]);

  // 누른 한 번에 요청도 한 번이다. 응답 전에 또 눌러도 다시 보내지 않는다.
  async function once(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const requestCode = () =>
    once(async () => {
      const result = await devAiAuth.requestPasswordReset(target);
      if (result.kind === 'ok') {
        setCode('');
        setAcceptedAt(Date.now());
        setAttempted(false);
        setStep('confirm');
        return;
      }
      const reason = result.kind === 'error' ? result.reason : 'failed';
      setMessage({
        text: reason === 'invalid_input' ? CHECK_EMAIL : (rateLimitTextOf(result) ?? LATER),
      });
    });

  const changePassword = () =>
    once(async () => {
      const result = await devAiAuth.confirmPasswordReset({
        email: target,
        code: code.trim(),
        newPassword: password,
      });
      if (result.kind === 'ok') {
        setEmail('');
        setCode('');
        setPassword('');
        setAgain('');
        setDone({ at: Date.now(), wait: result.loginAvailableAfter });
        setStep('done');
        return;
      }
      const reason = result.kind === 'error' ? result.reason : 'failed';
      switch (reason) {
        case 'code_invalid':
          setCode('');
          setAttempted(false);
          setMessage({ text: CODE_REJECTED });
          return;
        case 'invalid_input':
          setMessage({ text: '입력한 이메일, 코드, 새 비밀번호를 다시 확인해 주세요.' });
          return;
        case 'network':
        case 'malformed':
          // 서버에서는 이미 바뀌었을 수 있다. 실패라고 단정하지 않는다.
          setMessage({
            text: '결과를 확인하지 못했어요. 비밀번호가 이미 바뀌었을 수 있으니, 잠시 뒤 새 비밀번호로 로그인해 보세요. 로그인이 안 되면 새 코드를 받아 주세요.',
            loginLink: true,
          });
          return;
        default:
          setMessage({ text: rateLimitTextOf(result) ?? LATER });
      }
    });

  function handleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (!emailOk) {
      document.getElementById('reset-email')?.focus();
      return;
    }
    void requestCode();
  }

  function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    const checks: [boolean, string][] = [
      [codeOk, 'reset-code'],
      [passwordOk, 'reset-password'],
      [againOk, 'reset-password-again'],
    ];
    const firstInvalid = checks.find(([ok]) => !ok);
    if (firstInvalid) {
      document.getElementById(firstInvalid[1])?.focus();
      return;
    }
    void changePassword();
  }

  const alert =
    message === null ? null : (
      <div className="beta-alert beta-alert-danger" role="alert">
        <p>{message.text}</p>
        {message.loginLink ? (
          <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
            로그인 화면으로
          </Link>
        ) : null}
      </div>
    );

  if (step === 'done') {
    return (
      <AuthFrame
        titleId="reset-title"
        title="비밀번호를 바꿨어요"
        lead="모든 기기에서 로그아웃되고 연결한 Claude도 끊었어요. 새 비밀번호로 로그인한 뒤 Claude를 다시 연결해 주세요."
      >
        <p className="beta-note">
          이미 열려 있던 Dev AI 화면은 최대 30분 동안 보일 수 있어요. 로그인에는 가입한 이메일과
          비밀번호를 써요. 아이디는 재설정 코드 메일에도 적혀 있어요.
        </p>
        {loginLeft > 0 && done !== null && done.wait > LOGIN_WAIT_TEXT_LIMIT_SECONDS ? (
          <>
            <button type="button" className="beta-btn beta-btn-primary" disabled>
              로그인 화면으로
            </button>
            <p className="auth-center">{loginLeft}초 뒤에 로그인할 수 있어요.</p>
          </>
        ) : loginLeft > 0 ? (
          // 숫자는 보이지 않는다. 준비 문구는 처음 나타날 때 한 번만 낭독된다(내용이 바뀌지 않는다).
          <>
            <button type="button" className="beta-btn beta-btn-primary" disabled>
              로그인을 준비하고 있어요
            </button>
            <p className="auth-center" role="status">
              잠시 뒤 로그인 화면으로 가는 버튼이 켜져요.
            </p>
          </>
        ) : (
          <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.login}>
            로그인 화면으로
          </Link>
        )}
      </AuthFrame>
    );
  }

  if (step === 'request') {
    const emailError = attempted && !emailOk;
    return (
      <AuthFrame
        titleId="reset-title"
        title="비밀번호 재설정"
        lead="가입할 때 쓴 이메일을 입력해 주세요. 비밀번호를 바꿀 때 쓸 코드를 메일로 보내요."
        below={
          <p className="auth-center">
            비밀번호가 기억나셨나요?
            <Link className="beta-link" to={BETA_ROUTE_PATHS.login}>
              로그인
            </Link>
          </p>
        }
      >
        <form
          method="post"
          className="beta-form"
          aria-labelledby="reset-title"
          noValidate
          onSubmit={handleRequest}
        >
          <div className="beta-field">
            <label htmlFor="reset-email" className="beta-label">
              이메일
            </label>
            <Input
              id="reset-email"
              name="email"
              type="email"
              autoComplete="email"
              className="beta-input"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? 'reset-email-error' : undefined}
            />
            {emailError ? (
              <p id="reset-email-error" className="beta-note" role="alert">
                {CHECK_EMAIL}
              </p>
            ) : null}
          </div>
          <button
            type="submit"
            className="beta-btn beta-btn-primary"
            disabled={busy}
            aria-busy={busy || undefined}
          >
            {busy ? '확인 중' : '재설정 코드 받기'}
          </button>
        </form>
        {alert}
      </AuthFrame>
    );
  }

  const codeError = attempted && !codeOk;
  const passwordError = attempted && !passwordOk;
  const againError = attempted && password !== '' && !againOk;
  return (
    <AuthFrame
      titleId="reset-title"
      title="새 비밀번호를 정해 주세요"
      lead={ACCEPTED}
      leadRole="status"
    >
      <p className="beta-alert beta-alert-warn">{EFFECT}</p>
      <form
        method="post"
        className="beta-form"
        aria-labelledby="reset-title"
        noValidate
        onSubmit={handleConfirm}
      >
        <div className="beta-field">
          <label htmlFor="reset-code" className="beta-label">
            재설정 코드 {DEVAI_PASSWORD_RESET.codeDigits}자리
          </label>
          <Input
            id="reset-code"
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={DEVAI_PASSWORD_RESET.codeDigits}
            className="beta-input"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={codeError ? true : undefined}
            aria-describedby={codeError ? 'reset-code-error' : 'reset-code-hint'}
          />
          {codeError ? (
            <p id="reset-code-error" className="beta-note" role="alert">
              메일로 받은 숫자 {DEVAI_PASSWORD_RESET.codeDigits}자리를 입력해 주세요.
            </p>
          ) : (
            <p id="reset-code-hint" className="beta-note">
              {DEVAI_PASSWORD_RESET.codeValidMinutes}분 동안 쓸 수 있어요. 새 코드를 받으면 이전
              코드는 쓸 수 없어요.
            </p>
          )}
        </div>
        <div className="beta-field">
          <label htmlFor="reset-password" className="beta-label">
            새 비밀번호
          </label>
          <PasswordInput
            id="reset-password"
            name="newPassword"
            type="password"
            className="beta-input"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={passwordError ? true : undefined}
            aria-describedby={passwordError ? 'reset-password-error' : 'reset-password-hint'}
          />
          {passwordError ? (
            <p id="reset-password-error" className="beta-note" role="alert">
              비밀번호는 {DEVAI_SIGNUP_RULES.passwordMinChars}자 이상,{' '}
              {DEVAI_SIGNUP_RULES.passwordMaxBytes}바이트 이하로 입력해 주세요.
            </p>
          ) : (
            <p id="reset-password-hint" className="beta-note">
              {DEVAI_SIGNUP_RULES.passwordMinChars}자 이상으로 입력해 주세요.
            </p>
          )}
        </div>
        <div className="beta-field">
          <label htmlFor="reset-password-again" className="beta-label">
            새 비밀번호 확인
          </label>
          <PasswordInput
            id="reset-password-again"
            name="newPasswordConfirm"
            type="password"
            className="beta-input"
            autoComplete="new-password"
            value={again}
            onChange={(event) => setAgain(event.target.value)}
            aria-invalid={againError ? true : undefined}
            aria-describedby={againError ? 'reset-again-error' : undefined}
          />
          {againError ? (
            <p id="reset-again-error" className="beta-note" role="alert">
              비밀번호가 서로 달라요. 같은 비밀번호를 두 번 입력해 주세요.
            </p>
          ) : null}
        </div>
        <button
          type="submit"
          className="beta-btn beta-btn-primary"
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? '확인 중' : '비밀번호 바꾸기'}
        </button>
      </form>
      {alert}
      <div className="beta-row">
        <button
          type="button"
          className="beta-btn beta-btn-second"
          disabled={busy || resendLeft > 0}
          onClick={() => void requestCode()}
        >
          새 코드 받기
        </button>
        <button
          type="button"
          className="beta-btn beta-btn-second"
          disabled={busy}
          onClick={() => {
            setMessage(null);
            setAttempted(false);
            setStep('request');
          }}
        >
          이메일 다시 입력
        </button>
        {resendLeft > 0 ? (
          <p className="beta-note">{resendLeft}초 뒤에 새 코드를 받을 수 있어요.</p>
        ) : null}
      </div>
    </AuthFrame>
  );
}
