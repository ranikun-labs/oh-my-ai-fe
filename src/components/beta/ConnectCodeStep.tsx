import { useEffect, useRef, useState, type FormEvent } from 'react';

import { AuthFrame } from '@/components/beta/AuthFrame';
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
// 서버는 "60초 안 재요청", "3통 초과", "24시간 10통 초과"를 구분해 주지 않는다(모두 429 CODE_LIMITED).
// 거절된 요청은 메일을 보내지 않으므로 앞서 보낸 코드는 그대로 유효하다(유효 시간 5분 안에서).
const REQUEST_MESSAGES: Partial<Record<ConsentFailure, string>> = {
  code_limited:
    '지금은 새 코드를 보낼 수 없어요. 이미 받은 코드가 있으면 입력해 주세요. 없으면 잠시 뒤 새 코드 받기를 눌러 주세요. 계속 안 되면 Claude에서 연결을 다시 시작해 주세요.',
  lost: '응답을 받지 못했어요. 메일이 왔다면 그 코드를 입력해 주세요. 오지 않았다면 새 코드 받기를 눌러 주세요.',
};
const LATER = '지금은 처리할 수 없어요. 연결은 완료되지 않았어요. 잠시 뒤 다시 시도해 주세요.';
const NOT_SENT = '코드를 새로 보내지 않았어요. 받은 코드가 없으면 새 코드 받기를 눌러 주세요.';

// 이 단계에서 다시 눌러도 결과가 바뀌지 않는 실패. 허용 화면의 안내로 넘긴다.
const LEAVE: readonly ConsentFailure[] = [
  'not_granted',
  'recent_login_required',
  'connect_restart_required',
];

// 한 번의 호출이 끝난 결과. 401이면 로그인 갱신 1회와 재요청 1회까지 끝난 뒤의 값이다.
type Outcome =
  | { kind: 'result'; result: ConnectCodeResult; at: number }
  | { kind: 'recovery'; message: string }
  | { kind: 'signed_out' };

// 401이면 로그인 정보를 한 번 갱신하고 같은 요청을 한 번만 다시 보낸다. 거절된 요청은 메일을 보내지 않았다.
async function withRecovery(call: () => Promise<ConnectCodeResult>): Promise<Outcome> {
  let result = await call();
  if (result.kind === 'error' && result.reason === 'unauthenticated') {
    const recovered = await recoverFromUnauthenticated();
    if (typeof recovered === 'object') {
      const limited = recovered.reason === 'rate_limited';
      return {
        kind: 'recovery',
        message: limited ? rateLimitedText(recovered.retryAfter) : LATER,
      };
    }
    if (recovered === 'refreshed') result = await call();
    if (result.kind === 'error' && result.reason === 'unauthenticated')
      return { kind: 'signed_out' };
  }
  // 응답을 받은 시각. 다시 받기 대기는 여기서부터 센다.
  return { kind: 'result', result, at: Date.now() };
}

// 같은 연결 요청의 메일 요청 결과(갱신과 재요청까지 끝난 최종 값). 화면을 떠났다 돌아와도 다시 보내지 않도록
// 메모리에만 둔다. 이메일·코드·동의 토큰은 여기에도 두지 않는다. 새로고침하면 비워진다.
const requestRecords = new Map<string, Promise<Outcome>>();
// 코드 확인에 성공한 연결 요청. 기록은 남겨 다시 보내지 않고, 돌아오면 코드를 새로 보내지 않았다고 안내한다.
const spentKeys = new Set<string>();
// 시험에서 같은 연결 요청을 여러 번 쓸 때 기록을 비운다. 화면 코드는 쓰지 않는다.
export function resetConnectCodeRecordsForTest(): void {
  requestRecords.clear();
  spentKeys.clear();
}

const recordKey = (entry: ConsentEntry) =>
  `${entry.clientId}\n${entry.interactionUid}\n${entry.bindingHash}`;

// 자동 발송 시도 표시의 이름. 연결 요청 식별자(interactionUid)만 SHA-256으로 해시해 쓴다(계약 M.7.4).
const ATTEMPT_PREFIX = 'connect-code-auto:';
async function attemptMarkerName(interactionUid: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(interactionUid));
  return (
    ATTEMPT_PREFIX +
    Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  );
}

interface ConnectCodeStepProps {
  api: ConsentApi;
  entry: ConsentEntry;
  onVerified: () => void;
  onFailure: (failure: ConsentFailure) => void;
  onSignedOut: () => void;
}

// 연결 확인 코드(인증 계약 부록 M.7). 화면에 들어오면 연결 요청마다 메일을 한 번 자동으로 보낸다.
// 코드를 맞게 넣어도 연결을 허용한 것이 아니다. 코드는 이 화면의 메모리에만 둔다.
export function ConnectCodeStep({
  api,
  entry,
  onVerified,
  onFailure,
  onSignedOut,
}: ConnectCodeStepProps) {
  const [sent, setSent] = useState<{ to: string; minutes: number; at: number; wait: number }>();
  // 자동 발송을 하지 않았다(새로고침 또는 표시를 쓸 수 없음). 받은 코드가 있으면 입력하고, 없으면 새 코드 받기를 누른다.
  const [notSent, setNotSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [code, setCode] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const startedRef = useRef(false);
  const confirmInFlight = useRef(false);
  const resendLeft = useSecondsLeft(sent?.at ?? null, sent?.wait ?? 0);
  const codeOk = CODE_PATTERN.test(code.trim());
  const key = recordKey(entry);

  // 화면이 바뀌었음을 스크린리더가 알 수 있게 제목으로 초점을 옮긴다.
  useEffect(() => {
    const title = document.getElementById('connect-code-title');
    title?.setAttribute('tabindex', '-1');
    title?.focus();
  }, []);

  // 기록을 이어받을 때(restored)는 쓸 수 없는 코드를 보냈다고 말하지 않는다.
  // 확인에 성공했거나 유효 시간이 지났으면 새로 보내지 않았다고 안내한다.
  async function applyRequest(outcome: Outcome, restored: boolean) {
    if (outcome.kind === 'signed_out') {
      await signOut();
      onSignedOut();
      return;
    }
    if (outcome.kind === 'recovery') {
      setMessage(outcome.message);
      return;
    }
    const { result, at } = outcome;
    if (result.kind === 'verified') {
      onVerified();
      return;
    }
    if (result.kind === 'sent') {
      if (restored && (spentKeys.has(key) || Date.now() >= at + result.expiresIn * 1000)) {
        setNotSent(true);
        return;
      }
      setSent({
        to: result.maskedEmail,
        minutes: Math.max(1, Math.floor(result.expiresIn / 60)),
        at,
        wait: result.resendAfter,
      });
      setNotSent(false);
      setCode('');
      setAttempted(false);
      return;
    }
    const reason = result.kind === 'error' ? result.reason : 'failed';
    if (LEAVE.includes(reason)) {
      onFailure(reason);
      return;
    }
    setMessage(rateLimitTextOf(result) ?? REQUEST_MESSAGES[reason] ?? MESSAGES[reason] ?? LATER);
  }

  // 메일 요청 하나를 화면에 붙인다. 진행 중이면 표시만 켜고, 끝나면 결과를 보인다.
  function attach(promise: Promise<Outcome>, restored = false) {
    setSending(true);
    setMessage(null);
    void promise
      .then((outcome) => applyRequest(outcome, restored))
      .finally(() => setSending(false));
  }

  // 기록을 남긴다. 로그아웃으로 끝난 결과는 남기지 않아 돌아와도 다시 로그아웃 처리하지 않는다.
  function remember(promise: Promise<Outcome>) {
    requestRecords.set(key, promise);
    void promise.then((outcome) => {
      if (outcome.kind === 'signed_out' && requestRecords.get(key) === promise) {
        requestRecords.delete(key);
      }
    });
  }

  // 새 코드 받기. 사용자가 누를 때만 보낸다.
  function requestManual() {
    const promise = withRecovery(() => api.requestConnectCode(entry));
    remember(promise);
    attach(promise);
  }

  // 화면에 들어오면 연결 요청마다 한 번만 보낸다.
  // - 같은 화면 안(StrictMode 이중 실행, 재렌더)은 시작 표시로 막는다.
  // - 화면을 떠났다 돌아오거나 표시 이름을 계산하는 사이에 새 화면이 생기면 진행 중이거나 끝난 기록을 이어받는다.
  // - 새로고침은 sessionStorage의 자동 발송 표시로 막는다. 표시를 쓸 수 없으면 보내지 않는다.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void (async () => {
      const existing = requestRecords.get(key);
      if (existing !== undefined) {
        attach(existing, true);
        return;
      }
      let name: string;
      try {
        name = await attemptMarkerName(entry.interactionUid);
      } catch {
        setNotSent(true);
        return;
      }
      // 계산하는 사이에 다른 화면이 같은 요청을 이미 보냈으면 그 기록을 잇는다.
      const late = requestRecords.get(key);
      if (late !== undefined) {
        attach(late, true);
        return;
      }
      let fresh = false;
      try {
        if (sessionStorage.getItem(name) === null) {
          sessionStorage.setItem(name, '1');
          fresh = true;
        }
      } catch {
        setNotSent(true);
        return;
      }
      if (!fresh) {
        setNotSent(true);
        return;
      }
      // 표시를 남긴 바로 뒤에 보낸다. 기록은 같은 동기 구간에서 만든다.
      const promise = withRecovery(() => api.requestConnectCode(entry));
      remember(promise);
      attach(promise);
    })();
    // 진입마다 한 번만 실행한다. api와 entry는 같은 화면 안에서 바뀌지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function confirmNow() {
    if (confirmInFlight.current) return;
    confirmInFlight.current = true;
    setConfirming(true);
    setMessage(null);
    try {
      const outcome = await withRecovery(() => api.confirmConnectCode(entry, code.trim()));
      if (outcome.kind === 'signed_out') {
        await signOut();
        onSignedOut();
        return;
      }
      if (outcome.kind === 'recovery') {
        setMessage(outcome.message);
        return;
      }
      const { result } = outcome;
      if (result.kind === 'verified') {
        spentKeys.add(key);
        onVerified();
        return;
      }
      const reason = result.kind === 'error' ? result.reason : 'failed';
      if (LEAVE.includes(reason)) {
        onFailure(reason);
        return;
      }
      if (reason === 'code_invalid') {
        setCode('');
        setAttempted(false);
      }
      setMessage(rateLimitTextOf(result) ?? MESSAGES[reason] ?? LATER);
    } finally {
      confirmInFlight.current = false;
      setConfirming(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirming || sending) return;
    setAttempted(true);
    if (!codeOk) {
      document.getElementById('connect-code')?.focus();
      return;
    }
    void confirmNow();
  }

  const codeError = attempted && !codeOk;
  const statusText =
    sent !== undefined
      ? `${sent.to} 주소로 코드를 보냈어요. ${sent.minutes}분 안에 입력해 주세요. 메일이 안 보이면 스팸함을 확인해 주세요.`
      : sending
        ? '코드를 보내는 중이에요.'
        : null;
  return (
    <AuthFrame
      titleId="connect-code-title"
      title="이메일로 한 번 더 확인할게요"
      lead="Google로 로그인한 계정을 Claude에 연결할 때는 계정 이메일로 받은 코드를 확인해요."
    >
      <p className="beta-note">
        코드를 확인해도 바로 연결되지 않아요. 다음 화면에서 요청 앱과 권한을 보고 허용할지 정해요.
      </p>
      {statusText !== null ? (
        <p className="beta-alert" role="status">
          {statusText}
        </p>
      ) : null}
      {notSent && sent === undefined && !sending ? (
        <p className="beta-note" role="status">
          {NOT_SENT}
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
          disabled={confirming || sending}
          aria-busy={confirming || undefined}
        >
          {confirming ? '확인 중' : '코드 확인하기'}
        </button>
      </form>
      <button
        type="button"
        className="beta-btn beta-btn-second"
        disabled={sending || confirming || resendLeft > 0}
        onClick={requestManual}
      >
        새 코드 받기
      </button>
      {resendLeft > 0 ? (
        <p className="beta-note">{resendLeft}초 뒤에 새 코드를 받을 수 있어요.</p>
      ) : null}
      {message !== null ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          {message}
        </p>
      ) : null}
    </AuthFrame>
  );
}
