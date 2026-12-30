import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import { GoogleLoginButton } from '@/components/beta/GoogleLoginButton';
import { PasswordInput } from '@/components/beta/PasswordInput';
import { SIGNUP_AGE_ID, SIGNUP_TERMS_ID, SignupNotice } from '@/components/beta/SignupNotice';
import { TermsChangedNotice } from '@/components/beta/TermsChangedNotice';
import { type SubmitOutcome, useGatedSubmit } from '@/components/beta/useGatedSubmit';
import { Input } from '@/components/ui/input';
import { DEVAI_SIGNUP_RULES } from '@/constants/devai-auth';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { EMAIL_ONLY_SIGNUP_NOTICE_ITEMS } from '@/constants/signup-notice';
import { useSignupGate } from '@/lib/legal-current-state';
import { googleLoginAvailable } from '@/lib/beta-api/google-login';
import { rateLimitedText, rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';
import {
  clearSignupMarker,
  readSignupMarker,
  saveSignupMarker,
} from '@/lib/devai-auth/signup-marker';

// 이메일로 가입하는 화면(RPL-673). 아이디를 묻지 않는다. 서버가 내부 로그인 ID를 만들고 가입 표식을 준다.
// 가입 표식은 이 탭의 sessionStorage에만 둔다. 이메일은 라우터 state로만 다음 화면에 넘기고 저장소에는 쓰지 않는다.
// 가입 응답은 신규와 이미 가입된 이메일이 같은 모양이라, 화면은 계정이 있는지 알려 주지 않는다.
type SignupInput = Parameters<typeof devAiAuth.signupByEmail>[0];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SIGNUP_TARGET = 'email-signup';
const CONFIRM_TARGET = 'email-signup-code';
const LATER = '지금은 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요.';
const WRONG_CODE =
  '인증번호가 맞지 않거나 더 이상 쓸 수 없어요. 가장 최근 메일의 번호를 입력하거나 인증번호를 다시 받아 주세요.';
const RECEIVED = '인증번호 요청을 접수했어요. 메일이 오지 않으면 스팸함을 확인해 주세요.';
const OVERWRITE_NOTE =
  '지금 진행 중인 인증번호 입력이 끝나요. 새로 가입하려면 가입하기를 한 번 더 눌러 주세요.';

type SignupReason =
  | 'invalid'
  | 'consent_required'
  | 'terms_changed'
  | 'closed'
  | 'rate_limited'
  | 'failed'
  | 'network'
  | 'legal_unavailable';

interface CodeState {
  email?: string;
  sent?: boolean;
  // 첫 인증번호 요청이 요청 과다(429)로 막혔을 때만 남긴다. 대기 시간은 서버가 준 값이 있을 때만 있다.
  sendLimited?: boolean;
  retryAfter?: number;
  done?: boolean;
}

// 가입 화면. 성공하면 표식을 저장하고 인증번호를 한 번 요청한 뒤 코드 화면으로 바꿔 끼운다(뒤로 가기에 가입 화면이 남지 않게 replace).
export function EmailOnlySignupForm() {
  const navigate = useNavigate();
  const location = useLocation();
  // 코드 화면의 '다시 가입'에서 넘어온 경우에만 이메일을 채우고, 같은 탭에 표식이 남아 있으면 이어서 하기를 보인다.
  const resumeEmail = (location.state as Partial<CodeState> | null)?.email ?? '';
  const [liveMarker] = useState<string | null>(() => readSignupMarker());
  // 화면을 연 순간의 적용 버전(RPL-673). 전송할 때 다시 계산하지 않는다.
  // 서버의 현재 약관·처리방침 버전(RPL-393). 조회가 안 되면 새 가입만 막는다.
  const [gate, retryGate] = useSignupGate();
  const [email, setEmail] = useState(resumeEmail);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [reason, setReason] = useState<SignupReason | null>(null);
  const [retryAfter, setRetryAfter] = useState<number | undefined>(undefined);
  const [overwriteArmed, setOverwriteArmed] = useState(false);

  const emailOk = EMAIL_PATTERN.test(email.trim());
  const passwordBytes = new TextEncoder().encode(password).length;
  const passwordOk =
    password.length >= DEVAI_SIGNUP_RULES.passwordMinChars &&
    passwordBytes <= DEVAI_SIGNUP_RULES.passwordMaxBytes;
  const confirmOk = password !== '' && password === confirm;

  async function submitSignup(input: SignupInput): Promise<SubmitOutcome> {
    setReason(null);
    const result = await devAiAuth.signupByEmail(input);
    if (result.kind === 'ok') {
      // 표식을 남기지 못하면 인증을 이어갈 수 없으므로 가입을 완료한 것으로 보지 않는다.
      if (!saveSignupMarker(result.signupMarker)) {
        setReason('failed');
        return 'failed';
      }
      const sent = await devAiAuth.requestSignupCode(input.email, result.signupMarker);
      const limited = rateLimitTextOf(sent) !== null;
      const state: CodeState = {
        email: input.email,
        sent: sent.kind === 'ok',
        ...(limited
          ? { sendLimited: true, retryAfter: sent.kind === 'error' ? sent.retryAfter : undefined }
          : {}),
      };
      void navigate(BETA_ROUTE_PATHS.signupCode, { replace: true, state });
      return 'done';
    }
    if (result.kind === 'unavailable') {
      setReason('closed');
      return 'failed';
    }
    if (result.kind === 'error') {
      switch (result.reason) {
        case 'network':
          setReason('network');
          return 'network';
        case 'temporarily_unavailable':
          setReason('closed');
          return 'failed';
        case 'consent_required':
          setReason('consent_required');
          return 'failed';
        case 'terms_changed':
          // 예전 약관에 한 동의를 다시 보내지 않도록 해제한다.
          setTermsAgreed(false);
          setAttempted(false);
          setReason('terms_changed');
          return 'failed';
        case 'rate_limited':
          setReason('rate_limited');
          setRetryAfter(result.retryAfter);
          return 'failed';
        case 'invalid_input':
          setReason('invalid');
          return 'failed';
        default:
          setReason('failed');
          return 'failed';
      }
    }
    setReason('failed');
    return 'failed';
  }

  const { run, busy } = useGatedSubmit<SignupInput>(SIGNUP_TARGET, (_target, input) =>
    submitSignup(input).catch((): SubmitOutcome => {
      setReason('failed');
      return 'failed';
    }),
  );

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
    if (gate.kind !== 'ready') {
      setReason('legal_unavailable');
      return;
    }
    // 진행 중인 인증이 있으면 새 가입이 표식을 덮는다. 한 번 더 누를 때까지 보내지 않아 조용히 덮이지 않게 한다.
    if (readSignupMarker() !== null && !overwriteArmed) {
      setOverwriteArmed(true);
      return;
    }
    setOverwriteArmed(false);
    void run({
      email: email.trim(),
      password,
      ageConfirmed,
      termsAgreed,
      termsVersion: gate.versions.termsVersion,
      privacyNoticeVersion: gate.versions.privacyNoticeVersion,
    });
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
      {googleLoginAvailable() ? (
        <>
          <GoogleLoginButton />
          <p className="auth-center">
            Google로 가입하면 비밀번호 입력과 이메일 인증이 필요 없어요.
          </p>
          <p className="auth-or">또는 이메일로 가입</p>
        </>
      ) : null}

      {liveMarker !== null ? (
        <section className="beta-alert" role="status" aria-label="이어서 하기">
          <p>인증번호 입력이 아직 남아 있어요. 이어서 하려면 아래 버튼을 눌러 주세요.</p>
          <Link
            className="beta-btn beta-btn-second"
            to={BETA_ROUTE_PATHS.signupCode}
            state={{ email: resumeEmail }}
            replace
          >
            인증번호 입력 이어서 하기
          </Link>
        </section>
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
          items={EMAIL_ONLY_SIGNUP_NOTICE_ITEMS}
          ageConfirmed={ageConfirmed}
          termsAgreed={termsAgreed}
          ageError={attempted && !ageConfirmed}
          termsError={attempted && !termsAgreed}
          onAgeChange={setAgeConfirmed}
          onTermsChange={setTermsAgreed}
        />

        {overwriteArmed ? (
          <p className="beta-note" role="status">
            {OVERWRITE_NOTE}
          </p>
        ) : null}
        {reason === 'consent_required' ? (
          <p className="beta-alert beta-alert-danger" role="alert">
            만 14세 이상 확인과 이용약관 동의가 필요해요. 두 항목을 확인하고 다시 눌러 주세요.
          </p>
        ) : null}
        {reason === 'terms_changed' ? <TermsChangedNotice /> : null}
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
        {reason === 'legal_unavailable' || gate.kind === 'blocked' ? (
          <section className="beta-alert" role="alert" aria-label="새 가입 일시 중지">
            <p>
              약관 정보를 지금 확인하지 못해 새 가입을 받을 수 없어요. 로그인은 그대로 할 수 있어요.
            </p>
            <button type="button" className="beta-btn beta-btn-second" onClick={retryGate}>
              다시 시도
            </button>
          </section>
        ) : null}

        <button
          type="submit"
          className="beta-btn beta-btn-primary"
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? '확인 중' : '가입하기'}
        </button>
      </form>
    </AuthFrame>
  );
}

// 이 탭에 가입 표식이 있지만 이메일이 화면 상태에 없을 때(이어서 하기) 이메일을 다시 받는다. 이메일은 저장하지 않는다.
function AskEmailForm({ onSubmit }: { onSubmit: (email: string) => void }) {
  const [value, setValue] = useState('');
  const [attempted, setAttempted] = useState(false);
  const ok = EMAIL_PATTERN.test(value.trim());
  const showError = attempted && !ok;
  // 계속하기를 빠르게 두 번 눌러도 한 번만 넘긴다.
  const submitted = useRef(false);
  return (
    <form
      method="post"
      className="beta-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (submitted.current) return;
        setAttempted(true);
        if (!ok) {
          document.getElementById('signup-ask-email')?.focus();
          return;
        }
        submitted.current = true;
        onSubmit(value.trim());
      }}
    >
      <div className="beta-field">
        <label htmlFor="signup-ask-email" className="beta-label">
          이메일
        </label>
        <Input
          id="signup-ask-email"
          name="email"
          type="email"
          autoComplete="email"
          className="beta-input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          aria-invalid={showError ? true : undefined}
          aria-describedby={showError ? 'signup-ask-email-error' : undefined}
        />
        {showError ? (
          <p id="signup-ask-email-error" className="beta-note" role="alert">
            이메일을 다시 확인해 주세요.
          </p>
        ) : null}
      </div>
      <button type="submit" className="beta-btn beta-btn-primary">
        계속하기
      </button>
    </form>
  );
}

// 인증번호 입력 화면. 네 가지 모습이다: 가입 완료(state.done), 표식이 이 탭에 없음(안내), 이메일 다시 입력(이어서 하기), 인증번호 입력.
export function EmailOnlySignupCodePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const nav = location.state as Partial<CodeState> | null;
  const [marker] = useState<string | null>(() => readSignupMarker());
  const navEmail = typeof nav?.email === 'string' && nav.email !== '' ? nav.email : null;
  // 이어서 하기에서 다시 입력한 이메일은 이 화면 상태에만 둔다(저장·주소·로그에 남기지 않는다).
  const [typedEmail, setTypedEmail] = useState<string | null>(null);
  const email = navEmail ?? typedEmail;
  const done = nav?.done === true;
  const view: 'done' | 'fallback' | 'ask' | 'code' = done
    ? 'done'
    : marker === null
      ? 'fallback'
      : email === null
        ? 'ask'
        : 'code';

  const [code, setCode] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [message, setMessage] = useState<string | null>(
    nav?.sendLimited === true
      ? rateLimitedText(nav.retryAfter)
      : nav?.sent === false
        ? '인증번호를 보내지 못했어요. 다시 받기를 눌러 주세요.'
        : null,
  );
  const [notice, setNotice] = useState<string | null>(nav?.sent === true ? RECEIVED : null);
  const resendInFlight = useRef(false);

  async function confirmCode(signupMarker: string): Promise<SubmitOutcome> {
    setMessage(null);
    setNotice(null);
    try {
      const result = await devAiAuth.confirmSignupCode({
        email: email as string,
        signupMarker,
        code: code.trim(),
      });
      if (result.kind === 'ok') {
        // 인증을 마쳤으므로 표식을 지우고, 완료 상태를 주소 기록(state)에 남겨 새로고침해도 완료 화면이 유지되게 한다.
        clearSignupMarker();
        void navigate(BETA_ROUTE_PATHS.signupCode, {
          replace: true,
          state: { done: true } satisfies CodeState,
        });
        return 'done';
      }
      if (result.kind === 'error' && result.reason === 'invalid_input') {
        setMessage(WRONG_CODE);
        return 'failed';
      }
      if (result.kind === 'error' && result.reason === 'rate_limited') {
        setMessage(rateLimitedText(result.retryAfter));
        return 'failed';
      }
      // 서버 오류, 네트워크, 형식 오류는 번호가 틀린 것이 아니므로 번호 안내를 쓰지 않는다.
      setMessage(LATER);
      return result.kind === 'error' && result.reason === 'network' ? 'network' : 'failed';
    } catch {
      setMessage(LATER);
      return 'network';
    }
  }

  const { run: runConfirm, busy } = useGatedSubmit<string>(CONFIRM_TARGET, (_target, value) =>
    confirmCode(value).catch((): SubmitOutcome => {
      setMessage(LATER);
      return 'failed';
    }),
  );

  // 화면이 바뀌면 제목으로 초점을 옮긴다(스크린리더가 새 화면을 읽도록).
  useEffect(() => {
    document.getElementById('signup-code-title')?.focus();
  }, [view]);

  async function resend(signupMarker: string) {
    if (resendInFlight.current) return;
    resendInFlight.current = true;
    setMessage(null);
    setNotice(null);
    try {
      const result = await devAiAuth.requestSignupCode(email as string, signupMarker);
      if (result.kind === 'ok') {
        setNotice(RECEIVED);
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
      resendInFlight.current = false;
    }
  }

  if (view === 'ask') {
    return (
      <AuthFrame
        titleId="signup-code-title"
        titleFocusable
        title="인증번호를 입력해 주세요"
        lead="가입할 때 쓴 이메일을 입력하면 인증번호 입력 화면으로 이어집니다."
      >
        <AskEmailForm onSubmit={(value) => setTypedEmail(value)} />
      </AuthFrame>
    );
  }

  if (view === 'fallback') {
    return (
      <AuthFrame
        titleId="signup-code-title"
        titleFocusable
        title="계정 만들기"
        lead="가입을 시작한 창에서 이어서 해 주세요. 창을 닫았다면 다시 가입해 주세요."
      >
        <Link className="beta-btn beta-btn-primary" to={BETA_ROUTE_PATHS.signup}>
          다시 가입하기
        </Link>
      </AuthFrame>
    );
  }

  if (view === 'done') {
    return (
      <AuthFrame titleId="signup-code-title" titleFocusable title="이메일 인증이 끝났어요">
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
  const describedBy =
    [codeError ? 'signup-code-error' : null, message !== null ? 'signup-code-message' : null]
      .filter(Boolean)
      .join(' ') || undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (!codeOk) {
      document.getElementById('signup-code')?.focus();
      return;
    }
    void runConfirm(marker as string);
  }

  return (
    <AuthFrame
      titleId="signup-code-title"
      titleFocusable
      title="인증번호를 입력해 주세요"
      lead="메일로 받은 6자리 인증번호를 입력해 주세요."
    >
      <p className="beta-note">입력한 이메일: {email}</p>
      {navEmail === null ? (
        <p>
          <button
            type="button"
            className="beta-btn beta-btn-second"
            disabled={busy}
            onClick={() => {
              // 이메일을 바꾸면 앞선 번호·오류·안내를 함께 지워 새 이메일 화면에 옛 상태가 남지 않게 한다.
              setTypedEmail(null);
              setCode('');
              setMessage(null);
              setNotice(null);
              setAttempted(false);
            }}
          >
            이메일 바꾸기
          </button>
        </p>
      ) : null}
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
              메일로 받은 6자리 인증번호를 입력해 주세요.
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
        onClick={() => void resend(marker as string)}
      >
        인증번호 다시 받기
      </button>
      {notice !== null ? (
        <p className="beta-note" role="status">
          {notice}
        </p>
      ) : null}
      <p className="beta-note" role="status">
        메일이 오지 않나요? 스팸함을 확인해 주세요. 이미 가입한 이메일이라면 아래에서 로그인하거나
        비밀번호를 재설정해 주세요.
      </p>
      <p>
        <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.login}>
          로그인
        </Link>
      </p>
      <p>
        <Link className="beta-btn beta-btn-second" to={BETA_ROUTE_PATHS.passwordReset}>
          비밀번호 재설정
        </Link>
      </p>
      <p className="beta-note">
        인증번호가 맞지 않거나 시간이 지났다면 '인증번호 다시 받기'를 눌러 주세요. 여러 번 해도 안
        되면 잠시 뒤 다시 가입해 주세요. 인증은 가입하던 화면에서 마쳐 주세요.
      </p>
      <Link
        className="beta-btn beta-btn-second"
        to={BETA_ROUTE_PATHS.signup}
        state={navEmail !== null ? { email: navEmail } : undefined}
      >
        다시 가입
      </Link>
    </AuthFrame>
  );
}
