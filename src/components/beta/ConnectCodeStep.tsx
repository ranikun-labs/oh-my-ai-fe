import { useEffect, useRef, useState, type FormEvent } from 'react';

import { AuthFrame } from '@/components/beta/AuthFrame';
import { JourneyStepper } from '@/components/beta/JourneyStepper';
import { Input } from '@/components/ui/input';
import { recoverFromUnauthenticated, signOut } from '@/lib/beta-api/auth-session';
import type { ConnectCodeResult, ConsentApi, ConsentFailure } from '@/lib/beta-api/consent';
import type { ConsentEntry } from '@/lib/beta-api/consent-entry';
import { rateLimitedText, rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { useSecondsLeft } from '@/lib/useSecondsLeft';

const CODE_PATTERN = /^\d{6}$/;

const MESSAGES: Partial<Record<ConsentFailure, string>> = {
  code_invalid:
    '코드가 맞지 않거나 더 이상 쓸 수 없어요. 가장 최근 메일의 코드를 확인하거나 새 코드를 받아 주세요.',
  code_limited:
    '지금은 코드를 더 받거나 확인할 수 없어요. 잠시 뒤 다시 시도해 주세요. 계속 안 되면 Claude에서 연결을 다시 시작해 주세요.',
  lost: '응답을 받지 못했어요. 이미 처리됐을 수 있어요. 새 코드 받기를 눌러 확인해 주세요.',
};
// 메일 요청의 결과를 모르거나 더 보낼 수 없을 때. 이미 받은 코드가 있을 수 있어 입력칸을 함께 보인다.
const REQUEST_MESSAGES: Partial<Record<ConsentFailure, string>> = {
  code_limited:
    '지금은 새 코드를 보낼 수 없어요. 이미 받은 코드가 있으면 입력해 주세요. 없으면 잠시 뒤 새 코드 받기를 눌러 주세요. 계속 안 되면 Claude에서 연결을 다시 시작해 주세요.',
  lost: '응답을 받지 못했어요. 메일이 왔다면 그 코드를 입력해 주세요. 오지 않았다면 새 코드 받기를 눌러 주세요.',
};
const LATER = '지금은 처리할 수 없어요. 연결은 완료되지 않았어요. 잠시 뒤 다시 시도해 주세요.';

// 이 단계에서 다시 눌러도 결과가 바뀌지 않는 실패. 허용 화면의 안내로 넘긴다.
const LEAVE: readonly ConsentFailure[] = [
  'not_granted',
  'recent_login_required',
  'connect_restart_required',
];

interface ConnectCodeStepProps {
  api: ConsentApi;
  entry: ConsentEntry;
  onVerified: () => void;
  onFailure: (failure: ConsentFailure) => void;
  onSignedOut: () => void;
}

// 연결 확인 코드(인증 계약 부록 M.7). 메일은 이용자가 누를 때만 보낸다. 코드를 맞게 넣어도 연결을 허용한 것이 아니다.
// 코드는 이 화면의 메모리에만 둔다.
export function ConnectCodeStep({
  api,
  entry,
  onVerified,
  onFailure,
  onSignedOut,
}: ConnectCodeStepProps) {
  const [sent, setSent] = useState<{ to: string; minutes: number; at: number; wait: number }>();
  // 보냈다는 응답은 없지만 코드를 이미 받았을 수 있는 경우.
  const [mayHaveCode, setMayHaveCode] = useState(false);
  const [code, setCode] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  const resendLeft = useSecondsLeft(sent?.at ?? null, sent?.wait ?? 0);
  const codeOk = CODE_PATTERN.test(code.trim());

  // 화면이 바뀌었음을 스크린리더가 알 수 있게 제목으로 초점을 옮긴다.
  useEffect(() => {
    const title = document.getElementById('connect-code-title');
    title?.setAttribute('tabindex', '-1');
    title?.focus();
  }, []);

  async function run(call: () => Promise<ConnectCodeResult>, requesting = false) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      let result = await call();
      // 로그인 정보가 만료됐으면 한 번만 갱신하고 같은 요청을 한 번만 다시 보낸다. 거절된 요청은 메일을 보내지 않았다.
      if (result.kind === 'error' && result.reason === 'unauthenticated') {
        const recovered = await recoverFromUnauthenticated();
        if (typeof recovered === 'object') {
          const limited = recovered.reason === 'rate_limited';
          setMessage(limited ? rateLimitedText(recovered.retryAfter) : LATER);
          return;
        }
        if (recovered === 'refreshed') result = await call();
        if (result.kind === 'error' && result.reason === 'unauthenticated') {
          await signOut();
          onSignedOut();
          return;
        }
      }
      if (result.kind === 'verified') {
        onVerified();
      } else if (result.kind === 'sent') {
        setSent({
          to: result.maskedEmail,
          minutes: Math.max(1, Math.floor(result.expiresIn / 60)),
          at: Date.now(),
          wait: result.resendAfter,
        });
        setCode('');
        setAttempted(false);
      } else {
        const reason = result.kind === 'error' ? result.reason : 'failed';
        if (LEAVE.includes(reason)) {
          onFailure(reason);
          return;
        }
        if (reason === 'code_invalid') {
          setCode('');
          setAttempted(false);
        }
        const guide = requesting ? REQUEST_MESSAGES[reason] : undefined;
        if (guide !== undefined) setMayHaveCode(true);
        setMessage(rateLimitTextOf(result) ?? guide ?? MESSAGES[reason] ?? LATER);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const requestCode = () => void run(() => api.requestConnectCode(entry), true);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (!codeOk) {
      document.getElementById('connect-code')?.focus();
      return;
    }
    void run(() => api.confirmConnectCode(entry, code.trim()));
  }

  const codeError = attempted && !codeOk;
  return (
    <AuthFrame
      titleId="connect-code-title"
      title="이메일로 한 번 더 확인할게요"
      step={<JourneyStepper current={5} />}
      lead="Google로 로그인한 계정을 Claude에 연결할 때는 계정 이메일로 받은 코드를 확인해요."
    >
      <p className="beta-note">
        코드를 확인해도 바로 연결되지 않아요. 다음 화면에서 요청 앱과 권한을 보고 허용할지 정해요.
      </p>
      {sent === undefined && !mayHaveCode ? (
        <button
          type="button"
          className="beta-btn beta-btn-primary"
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={requestCode}
        >
          {busy ? '보내는 중' : '확인 코드 받기'}
        </button>
      ) : (
        <>
          {sent !== undefined ? (
            <p className="beta-alert" role="status">
              {sent.to} 주소로 코드를 보냈어요. {sent.minutes}분 안에 입력해 주세요. 메일이 안
              보이면 스팸함을 확인해 주세요.
            </p>
          ) : null}
          <form
            method="post"
            className="beta-form"
            aria-labelledby="connect-code-title"
            noValidate
            onSubmit={handleSubmit}
          >
            <div className="beta-field">
              <label htmlFor="connect-code" className="beta-label">
                확인 코드 6자리
              </label>
              <Input
                id="connect-code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="beta-input"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                aria-invalid={codeError ? true : undefined}
                aria-describedby={codeError ? 'connect-code-error' : undefined}
              />
              {codeError ? (
                <p id="connect-code-error" className="beta-note" role="alert">
                  메일로 받은 6자리 숫자를 입력해 주세요.
                </p>
              ) : null}
            </div>
            <button
              type="submit"
              className="beta-btn beta-btn-primary"
              disabled={busy}
              aria-busy={busy || undefined}
            >
              {busy ? '확인 중' : '코드 확인하기'}
            </button>
          </form>
          <button
            type="button"
            className="beta-btn beta-btn-second"
            disabled={busy || resendLeft > 0}
            onClick={requestCode}
          >
            새 코드 받기
          </button>
          {resendLeft > 0 ? (
            <p className="beta-note">{resendLeft}초 뒤에 새 코드를 받을 수 있어요.</p>
          ) : null}
        </>
      )}
      {message !== null ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          {message}
        </p>
      ) : null}
    </AuthFrame>
  );
}
