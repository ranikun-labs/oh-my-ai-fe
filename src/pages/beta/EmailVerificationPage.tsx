import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { AuthStatusGuidance } from '@/components/beta/AuthStatusGuidance';
import {
  useGatedSubmit,
  type SubmitFn,
  type SubmitOutcome,
} from '@/components/beta/useGatedSubmit';
import { Input } from '@/components/ui/input';
import { DEVAI_EMAIL_VERIFICATION, DEVAI_LOGIN_ID_PATTERN } from '@/constants/devai-auth';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { PRIVACY_NOTICE } from '@/constants/public-notice';
import { SIGNUP_OPEN } from '@/constants/signup-open';
import { rateLimitedText, rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';
import type { DevAiAuthResult } from '@/lib/devai-auth/client';
import { readInitialVerificationSend } from '@/pages/beta/emailVerificationHandoff';

// 이메일 인증 코드 입력 화면(`/beta/verify-email`). 계정 식별값 loginId는 라우터 state로 받는다. 가입 직후가 아니면 입력 칸을 보여 준다.
// 가입 직후에는 가입 화면이 보낸 첫 인증번호 요청 결과(initialSend)를 함께 받는다. 이 화면은 요청을 스스로 보내지 않는다.
// 결과가 없는 직접 진입(로그인 실패 뒤 등)은 '보냈다'고 말하지 않는다.
// 인증 코드·비밀번호는 URL·저장소·로그에 남기지 않는다. 서버는 만료·횟수 초과·불일치를 구분하지 않으므로 안내 문구도 하나로 묶는다.
const CODE_PATTERN = new RegExp(`^\\d{${DEVAI_EMAIL_VERIFICATION.codeDigits}}$`);
const VERIFY_TARGET: string | null = devAiAuth.isAvailable()
  ? 'devai-auth:email-verification'
  : null;

// 가입이 닫힌 동안에는 새 인증번호를 받지 못할 수 있다. 다시 시도하면 된다고 말하지 않고, 이미 받은 번호와 문의를 안내한다.
const RESEND_FAILED = SIGNUP_OPEN
  ? '새 인증번호 요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
  : `지금은 인증번호를 새로 보낼 수 없어요. 이미 받은 인증번호가 있으면 위에 입력해 주세요. 없거나 만료됐으면 ${PRIVACY_NOTICE.generalContactChannel}으로 문의해 주세요.`;

export interface ConfirmInput {
  loginId: string;
  code: string;
}

interface EmailVerificationPageProps {
  submitTarget?: string | null;
  submit?: SubmitFn<ConfirmInput>;
  // 재발송 함수 교체 자리(테스트용). 기본은 인증 클라이언트의 재발급 요청이다.
  resend?: (loginId: string) => Promise<SubmitOutcome>;
  // 현재 시각 주입점(테스트용).
  now?: () => number;
}

// 클라이언트 결과를 화면 상태로 바꾼다. 2xx만 성공이다. 서버 오류는 네트워크 안내로 묶는다.
function toOutcome(result: DevAiAuthResult): SubmitOutcome {
  if (result.kind === 'ok') return 'done';
  if (result.kind === 'error') {
    const reason = result.reason;
    if (reason === 'network' || reason === 'temporarily_unavailable') return 'network';
  }
  return 'failed';
}

export function EmailVerificationPage({
  submitTarget = VERIFY_TARGET,
  submit,
  resend,
  now = Date.now,
}: EmailVerificationPageProps = {}) {
  const location = useLocation();
  const navigate = useNavigate();
  const rawLoginId = (location.state as { loginId?: unknown } | null)?.loginId;
  const trimmedLoginId = typeof rawLoginId === 'string' ? rawLoginId.trim() : '';
  const stateLoginId = DEVAI_LOGIN_ID_PATTERN.test(trimmedLoginId) ? trimmedLoginId : '';
  // 가입 직후(첫 요청 결과가 함께 온 경우)에만 받은 아이디를 그대로 쓴다. 로그인 실패 뒤에는 잘못 입력한 아이디일 수 있어
  // 입력 칸에 미리 채워 보여 주고 고칠 수 있게 한다. 고친 값은 화면 상태에만 둔다.
  const fromSignup = Boolean((location.state as { initialSend?: unknown } | null)?.initialSend);
  const needsLoginIdInput = stateLoginId === '' || !fromSignup;
  const [typedLoginId, setTypedLoginId] = useState(stateLoginId);
  const [loginIdAttempted, setLoginIdAttempted] = useState(false);
  const loginId = needsLoginIdInput ? typedLoginId.trim() : stateLoginId;
  const loginIdValid = DEVAI_LOGIN_ID_PATTERN.test(loginId);
  // 가입 직후 첫 요청 결과. 없거나 형식·시각이 맞지 않으면 null이고, 그때는 발송 여부를 말하지 않는다.
  const initialSend = readInitialVerificationSend(location.state, now());

  // 요청 과다(429) 안내. 인증번호가 틀렸거나 연결이 끊긴 것으로 말하지 않는다.
  const [confirmLimited, setConfirmLimited] = useState<string | null>(null);
  const [resendLimited, setResendLimited] = useState<string | null>(null);
  const confirmSubmit: SubmitFn<ConfirmInput> =
    submit ??
    (async (_target, input) => {
      setConfirmLimited(null);
      const result = await devAiAuth.confirmEmailVerification(input);
      setConfirmLimited(rateLimitTextOf(result));
      return toOutcome(result);
    });
  const sendAgain =
    resend ??
    (async (target: string) => {
      const result = await devAiAuth.requestEmailVerification(target);
      setResendLimited(rateLimitTextOf(result));
      return toOutcome(result);
    });
  const { phase, run, ready, busy } = useGatedSubmit<ConfirmInput>(submitTarget, confirmSubmit);

  const [code, setCode] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [resendPhase, setResendPhase] = useState<'idle' | 'sending' | 'accepted' | SubmitOutcome>(
    'idle',
  );
  // 유효시간 안내의 기준 시각: 화면 진입 또는 마지막 재발송. 실제 발송 시각(가입 시점)과 다를 수 있어 안내용으로만 쓴다.
  // 진입 시각을 기준으로 하므로 만료 안내는 서버 만료보다 늦게 뜬다. 입력 자체를 막지 않는다.
  const [sentAt, setSentAt] = useState(() =>
    initialSend?.outcome === 'accepted' ? initialSend.at : now(),
  );
  // 재발송 대기 기준 시각: 접수된 첫 요청 또는 이 화면의 재발송 시각. 서버 재발송 대기(resendWaitSeconds)와 맞춘다.
  // 서버는 대기 중 요청에 같은 202를 돌려주므로 대기 안에서 누르면 메일이 새로 나가지 않는다.
  const [resentAt, setResentAt] = useState<number | null>(() =>
    initialSend?.outcome === 'accepted' ? initialSend.at : null,
  );
  const [tick, setTick] = useState(() => now());

  const cooldownLeft =
    resentAt === null
      ? 0
      : Math.max(
          0,
          DEVAI_EMAIL_VERIFICATION.resendWaitSeconds - Math.floor((tick - resentAt) / 1000),
        );
  // 가입 직후 요청이 제한됐을 때의 안내. 새로고침해도 남은 시간으로 알리고, 시간이 지났으면 보통의 실패 안내로 바꾼다.
  const firstLimitLeft =
    initialSend?.retryAfter === undefined
      ? undefined
      : initialSend.retryAfter - Math.floor((tick - initialSend.at) / 1000);
  const firstLimited =
    initialSend?.limited === true && (firstLimitLeft === undefined || firstLimitLeft > 0)
      ? rateLimitedText(firstLimitLeft)
      : null;
  const expiryMs = DEVAI_EMAIL_VERIFICATION.codeValidMinutes * 60 * 1000;
  const expired = tick - sentAt >= expiryMs;
  const resendLocked =
    cooldownLeft > 0 || resendPhase === 'sending' || submitTarget === null || !loginIdValid;

  // 1초마다 시각을 갱신한다. 대기·유효시간 안내가 줄어들게 한다.
  useEffect(() => {
    if (phase === 'done') return undefined;
    const timer = setInterval(() => setTick(now()), 1000);
    return () => clearInterval(timer);
  }, [phase, now]);

  const codeError = attempted && !CODE_PATTERN.test(code.trim());
  const loginIdError = needsLoginIdInput && loginIdAttempted && !loginIdValid;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    setLoginIdAttempted(true);
    const trimmed = code.trim();
    if (!loginIdValid || !CODE_PATTERN.test(trimmed)) return;
    void run({ loginId, code: trimmed });
  }

  // 마운트 여부. StrictMode의 effect 재실행에서도 정리 뒤 다시 true가 되므로 안전하다.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function handleResend() {
    if (busy) return;
    setLoginIdAttempted(true);
    if (resendLocked) return;
    setResendPhase('sending');
    setResendLimited(null);
    const outcome = await sendAgain(loginId).catch((): SubmitOutcome => 'network');
    // 응답 전에 이 화면을 떠났으면 늦은 응답으로 상태를 바꾸거나 인증 화면으로 되돌리지 않는다(d1).
    if (!mounted.current) return;
    if (outcome === 'done') {
      // 202는 '접수'다. 발송을 단정하지 않는 문구를 쓴다.
      const at = now();
      setSentAt(at);
      setResentAt(at);
      setTick(at);
      setResendPhase('accepted');
      // 가입 직후 실패 안내가 새로고침 뒤 되살아나지 않게, 같은 항목을 접수 결과로 바꾼다(기록 항목을 늘리지 않는다).
      if (initialSend !== null) {
        void navigate(location.pathname, {
          replace: true,
          state: { ...(location.state as object), initialSend: { outcome: 'accepted', at } },
        });
      }
      return;
    }
    setResendPhase(outcome);
  }

  return (
    <AuthFrame
      titleId="verify-title"
      title={phase === 'done' ? '이메일 인증 완료' : '인증번호를 입력해 주세요'}
      lead={
        phase === 'done'
          ? null
          : '메일로 받은 6자리 인증번호를 입력해 주세요. 메일이 오지 않았다면 아래에서 다시 받을 수 있어요.'
      }
    >
      {phase !== 'done' ? (
        <p className="auth-center" id="verify-validity">
          인증번호는 발송 후 {DEVAI_EMAIL_VERIFICATION.codeValidMinutes}분 동안 유효해요.{' '}
          {DEVAI_EMAIL_VERIFICATION.maxAttempts}번 틀리면{' '}
          {DEVAI_EMAIL_VERIFICATION.attemptLockoutMinutes}분 동안 새 인증번호를 받을 수 없어요.
        </p>
      ) : null}

      {phase !== 'done' ? (
        <form
          method="post"
          className="beta-form"
          aria-labelledby="verify-title"
          noValidate
          onSubmit={handleSubmit}
        >
          {needsLoginIdInput ? (
            <div className="beta-field">
              <label htmlFor="verify-login-id" className="beta-label">
                아이디
              </label>
              <Input
                id="verify-login-id"
                name="loginId"
                type="text"
                autoComplete="username"
                className="beta-input"
                value={typedLoginId}
                onChange={(event) => setTypedLoginId(event.target.value)}
                aria-invalid={loginIdError ? true : undefined}
                aria-describedby={loginIdError ? 'verify-login-id-error' : 'verify-login-id-hint'}
              />
              {loginIdError ? (
                <p id="verify-login-id-error" className="beta-note" role="alert">
                  아이디는 영문·숫자·점(.)·밑줄(_)·하이픈(-)을 써서 4~32자로 입력해 주세요.
                  점·밑줄·하이픈은 연달아 쓸 수 없고, 맨 앞과 맨 끝은 영문이나 숫자여야 해요.
                </p>
              ) : (
                <p id="verify-login-id-hint" className="beta-note">
                  가입할 때 정한 아이디를 입력해 주세요. 영문·숫자·점(.)·밑줄(_)·하이픈(-)을 써서
                  4~32자예요.
                </p>
              )}
            </div>
          ) : null}
          <div className="beta-field">
            <label htmlFor="verify-code" className="beta-label">
              인증번호 6자리
            </label>
            <Input
              id="verify-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={DEVAI_EMAIL_VERIFICATION.codeDigits}
              className="beta-input"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              aria-invalid={codeError ? true : undefined}
              aria-describedby={codeError ? 'verify-code-error' : 'verify-validity'}
            />
            {codeError ? (
              <p id="verify-code-error" className="beta-note" role="alert">
                인증번호 6자리 숫자를 입력해 주세요.
              </p>
            ) : null}
          </div>
          <button
            type="submit"
            className="beta-btn beta-btn-primary"
            disabled={!ready || busy}
            aria-busy={busy || undefined}
          >
            {!ready ? '인증 준비 중' : busy ? '확인 중' : '인증하기'}
          </button>
        </form>
      ) : null}

      {initialSend?.outcome === 'accepted' && resendPhase === 'idle' && phase !== 'done' ? (
        <p className="beta-note" role="status">
          인증번호 요청을 접수했어요. 계정 정보가 맞다면 가입할 때 입력한 이메일로 인증번호 메일이
          발송돼요. 메일함(스팸함 포함)을 확인해 주세요.
        </p>
      ) : null}
      {initialSend?.outcome === 'failed' && resendPhase === 'idle' && phase !== 'done' ? (
        <p className="beta-alert beta-alert-warn" role="alert">
          {firstLimited !== null
            ? `가입 요청은 접수됐지만 인증번호를 아직 보내지 못했어요. ${firstLimited} 그때 아래 ‘인증번호 다시 받기’ 버튼을 눌러 주세요.`
            : '요청 결과를 확인하지 못했어요. 메일이 오지 않으면 아래 ‘인증번호 다시 받기’ 버튼으로 다시 받아 주세요.'}
        </p>
      ) : null}
      {expired && phase !== 'done' ? (
        <p className="beta-note" role="status">
          인증번호 유효시간이 지났을 수 있어요. 아래에서 새 인증번호를 받아 주세요.
        </p>
      ) : null}
      {phase === 'submitting' ? (
        <p className="beta-note" role="status">
          확인 중이에요. 잠시만 기다려 주세요.
        </p>
      ) : null}
      {phase === 'failed' ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          {confirmLimited ??
            '인증번호가 맞지 않거나 만료됐을 수 있어요. 메일의 가장 최근 인증번호를 다시 확인해 주세요. 계속 안 되면 새 인증번호를 받아 주세요.'}
        </p>
      ) : null}
      {phase === 'network' ? <AuthStatusGuidance kind="error" /> : null}
      {phase === 'preparing' ? (
        <p className="beta-note" role="status">
          인증 연결 주소가 아직 정해지지 않아서 지금은 확인할 수 없어요.
        </p>
      ) : null}
      {phase === 'done' ? (
        <section className="beta-alert" role="status" aria-label="인증 완료">
          <p>
            <strong>이메일 인증이 끝났어요</strong>
          </p>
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
      ) : null}

      {phase !== 'done' ? (
        <div className="beta-row">
          <button
            type="button"
            className="beta-btn beta-btn-second"
            disabled={resendLocked}
            aria-describedby={
              cooldownLeft > 0 ? 'verify-resend-note verify-cooldown' : 'verify-resend-note'
            }
            onClick={() => void handleResend()}
          >
            인증번호 다시 받기
          </button>
          {/* 상태 문구만 live 영역에 둔다. 매초 바뀌는 카운트다운은 밖에 둬서 스크린리더가 초마다 읽지 않게 한다. */}
          <p id="verify-resend-note" className="beta-note" role="status">
            {resendPhase === 'sending'
              ? '요청을 보내고 있어요.'
              : resendPhase === 'accepted'
                ? '요청을 접수했어요. 계정 정보가 맞다면 인증번호 메일이 발송돼요. 메일함(스팸함 포함)을 확인해 주세요.'
                : resendPhase === 'network' || resendPhase === 'failed'
                  ? (resendLimited ?? RESEND_FAILED)
                  : ''}
          </p>
          {cooldownLeft > 0 ? (
            <p id="verify-cooldown" className="beta-note">
              {cooldownLeft}초 뒤에 다시 받을 수 있어요.
            </p>
          ) : null}
        </div>
      ) : null}
    </AuthFrame>
  );
}
