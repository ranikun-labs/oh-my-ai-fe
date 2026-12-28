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
  lost: '응답을 받지 못했어요. 이미 처리됐을 수 있어요. 다시 받기를 눌러 확인해 주세요.',
};
// 메일 요청의 결과를 모르거나 더 보낼 수 없을 때. 이미 받은 코드가 있을 수 있어 입력칸을 함께 보인다.
// 서버는 "60초 안 재요청", "3통 초과", "24시간 10통 초과"를 구분해 주지 않는다(모두 429 CODE_LIMITED).
// 거절된 요청은 메일을 보내지 않으므로 앞서 보낸 코드는 그대로 유효하다(유효 시간 5분 안에서).
const REQUEST_MESSAGES: Partial<Record<ConsentFailure, string>> = {
  code_limited:
    '지금은 새 코드를 보낼 수 없어요. 이미 받은 코드가 있으면 입력해 주세요. 없으면 잠시 뒤 다시 받기를 눌러 주세요. 계속 안 되면 Claude에서 연결을 다시 시작해 주세요.',
  lost: '응답을 받지 못했어요. 메일이 왔다면 그 코드를 입력해 주세요. 오지 않았다면 다시 받기를 눌러 주세요.',
};
const LATER = '지금은 처리할 수 없어요. 연결은 완료되지 않았어요. 잠시 뒤 다시 시도해 주세요.';

// 이 단계에서 다시 눌러도 결과가 바뀌지 않는 실패. 허용 화면의 안내로 넘긴다.
const LEAVE: readonly ConsentFailure[] = [
  'not_granted',
  'recent_login_required',
  'connect_restart_required',
];

// 같은 연결 요청의 메일 요청 결과. 화면을 떠났다 돌아와도 다시 보내지 않도록 메모리에만 둔다.
// 이메일·코드·동의 토큰은 여기에도 두지 않는다(응답의 가린 주소와 시간만 남는다). 새로고침하면 비워진다.
interface RequestRecord {
  result: Promise<ConnectCodeResult>;
  startedAt: number;
}
const requestRecords = new Map<string, RequestRecord>();
// 시험에서 같은 연결 요청을 여러 번 쓸 때 기록을 비운다. 화면 코드는 쓰지 않는다.
export function resetConnectCodeRecordsForTest(): void {
  requestRecords.clear();
}

const recordKey = (entry: ConsentEntry) =>
  `${entry.clientId}\n${entry.interactionUid}\n${entry.bindingHash}`;

// 자동 발송 시도 표시의 이름. 연결 요청 값은 원문 대신 해시만 쓴다.
const ATTEMPT_PREFIX = 'connect-code-auto:';
async function attemptMarkerName(k: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k));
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

// 연결 확인 코드(인증 계약 부록 M.7). 화면에 들어오면 메일을 한 번 자동으로 보낸다.
// 코드를 맞게 넣어도 연결을 허용한 것이 아니다.
// 코드는 이 화면의 메모리에만 둔다.
export function ConnectCodeStep({
  api,
  entry,
  onVerified,
  onFailure,
  onSignedOut,
}: ConnectCodeStepProps) {
  const [sent, setSent] = useState<{ to: string; minutes: number; at: number; wait: number }>();
  // 보내지 않았거나 요청이 실패한 상태. 입력칸과 "다시 받기"를 보인다(보냈다고 말하지 않는다).
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inFlight = useRef(false);
  const resendLeft = useSecondsLeft(sent?.at ?? null, sent?.wait ?? 0);
  const codeOk = CODE_PATTERN.test(code.trim());
  const key = recordKey(entry);

  // 화면이 바뀌었음을 스크린리더가 알 수 있게 제목으로 초점을 옮긴다.
  useEffect(() => {
    const title = document.getElementById('connect-code-title');
    title?.setAttribute('tabindex', '-1');
    title?.focus();
  }, []);

  async function run(
    retry: () => Promise<ConnectCodeResult>,
    first: Promise<ConnectCodeResult> | undefined,
    requesting: boolean,
    startedAt: number,
  ) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      let result = await (first ?? retry());
      // 로그인 정보가 만료됐으면 한 번만 갱신하고 같은 요청을 한 번만 다시 보낸다. 거절된 요청은 메일을 보내지 않았다.
      if (result.kind === 'error' && result.reason === 'unauthenticated') {
        const recovered = await recoverFromUnauthenticated();
        if (typeof recovered === 'object') {
          const limitedNow = recovered.reason === 'rate_limited';
          setMessage(limitedNow ? rateLimitedText(recovered.retryAfter) : LATER);
          return;
        }
        if (recovered === 'refreshed') result = await retry();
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
          at: startedAt,
          wait: result.resendAfter,
        });
        setFailed(false);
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
        // 메일 요청이 실패하면 보냈다고 말하지 않고, 입력칸과 "다시 받기"를 보인다. 자동으로 다시 보내지 않는다.
        if (requesting) setFailed(true);
        setMessage(rateLimitTextOf(result) ?? guide ?? MESSAGES[reason] ?? LATER);
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  // 메일 요청을 새로 보낸다. 누를 때와 새로 받을 때만 호출한다.
  function requestCode() {
    const startedAt = Date.now();
    const call = () => api.requestConnectCode(entry);
    const first = call();
    requestRecords.set(key, { result: first, startedAt });
    void run(call, first, true, startedAt);
  }

  // 화면에 들어오면 연결 요청(interactionUid)마다 한 번만 보낸다.
  // - 같은 화면 안(StrictMode 이중 실행, 재렌더, 뒤로 가기 복귀)은 메모리 기록을 이어 쓴다.
  // - 새로고침은 sessionStorage의 "자동 발송 시도" 표시로 막는다. 표시 이름은 연결 요청 값의 해시다.
  // - 표시를 쓸 수 없으면 자동으로 보내지 않고 "다시 받기"를 보인다.
  useEffect(() => {
    const record = requestRecords.get(key);
    if (record !== undefined) {
      void run(() => api.requestConnectCode(entry), record.result, true, record.startedAt);
      return;
    }
    void (async () => {
      let name: string;
      try {
        name = await attemptMarkerName(key);
      } catch {
        setFailed(true);
        return;
      }
      // 같은 화면의 다른 실행이 이미 보냈다.
      if (requestRecords.has(key)) return;
      let fresh = false;
      try {
        if (sessionStorage.getItem(name) === null) {
          sessionStorage.setItem(name, '1');
          fresh = true;
        }
      } catch {
        setFailed(true);
        return;
      }
      if (!fresh) {
        setFailed(true);
        return;
      }
      requestCode();
    })();
    // 진입마다 한 번만 실행한다. api와 entry는 같은 화면 안에서 바뀌지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setAttempted(true);
    if (!codeOk) {
      document.getElementById('connect-code')?.focus();
      return;
    }
    void run(() => api.confirmConnectCode(entry, code.trim()), undefined, false, 0);
  }

  const codeError = attempted && !codeOk;
  const statusText =
    sent !== undefined
      ? `${sent.to} 주소로 코드를 보냈어요. ${sent.minutes}분 안에 입력해 주세요. 메일이 안 보이면 스팸함을 확인해 주세요.`
      : busy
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
      {failed ? (
        <button
          type="button"
          className="beta-btn beta-btn-second"
          disabled={busy}
          onClick={requestCode}
        >
          다시 받기
        </button>
      ) : (
        <button
          type="button"
          className="beta-btn beta-btn-second"
          disabled={busy || resendLeft > 0 || sent === undefined}
          onClick={requestCode}
        >
          새 코드 받기
        </button>
      )}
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
