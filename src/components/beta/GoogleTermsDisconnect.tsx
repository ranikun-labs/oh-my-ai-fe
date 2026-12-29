import { useRef, useState } from 'react';

import { disconnectAppName } from '@/constants/official-apps-copy';
import { googleButtonVisible, googleLoginAvailable } from '@/lib/beta-api/google-login';
import { rateLimitTextOf } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';

// 버튼을 숨긴 빌드에서는 보이지 않는 버튼을 누르라고 하지 않는다.
const EXPIRED = `Google 확인 시간이 지났어요. ${
  googleButtonVisible() ? '로그인 화면에서 Google로 계속하기를 누르고' : 'Google로 다시 로그인하고'
}, 약관 화면에서 AI 연결 끊기를 다시 눌러 주세요.`;
const LATER = '지금은 처리할 수 없어요. 연결은 아직 끊기지 않았어요. 잠시 뒤 다시 시도해 주세요.';

interface GoogleTermsDisconnectProps {
  disabled: boolean;
  onAccess: (accessToken: string) => Promise<void>;
  // 앱을 고르는 빌드에서만 넘긴다. 해제를 시작한 앱이다.
  app?: string;
}

// 약관 재동의 화면에서 'AI 연결 끊기'를 누르고 돌아온 이용자의 이어 하기(인증 계약 O.5).
// 어느 계정의 연결을 끊는지 가린 이메일로 보여 주고, 이용자가 다시 눌러야 진행한다. Google을 켠 빌드에서만 나온다.
export function GoogleTermsDisconnect({ disabled, onAccess, app }: GoogleTermsDisconnectProps) {
  const [account, setAccount] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  if (!googleLoginAvailable()) return null;

  async function next() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const pending = await devAiAuth.getGoogleSignup();
      if (pending.kind !== 'ok' || pending.view.kind !== 'terms') {
        setAccount(null);
        const retry =
          pending.kind === 'error' &&
          ['network', 'rate_limited', 'temporarily_unavailable', 'failed'].includes(pending.reason);
        setMessage(rateLimitTextOf(pending) ?? (retry ? LATER : EXPIRED));
        return;
      }
      // 처음 누르면 계정을 보여 준다. 보여 준 계정과 달라졌으면 새 계정을 다시 보여 준다.
      if (pending.view.maskedEmail !== account) {
        setAccount(pending.view.maskedEmail);
        return;
      }
      const access = await devAiAuth.getGoogleDisconnectAccess();
      if (access.kind === 'ok') {
        await onAccess(access.accessToken);
        return;
      }
      const expired = access.kind === 'error' && access.reason === 'expired';
      setMessage(rateLimitTextOf(access) ?? (expired ? EXPIRED : LATER));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="signup-notice" aria-labelledby="google-disconnect-title">
      <h2 id="google-disconnect-title" className="beta-label">
        Google 계정의 연결 끊기
      </h2>
      <p role="status">
        {account === null
          ? '약관에 동의하지 않아도 연결을 끊을 수 있어요. 먼저 계정을 확인해 주세요.'
          : `${account} 계정의 ${import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true' ? (disconnectAppName(app) ?? 'AI') : 'AI'} 연결을 끊을까요? 본인 계정이 맞는지 확인해 주세요.`}
      </p>
      <button
        type="button"
        className="beta-btn beta-btn-second"
        disabled={disabled || busy}
        onClick={() => void next()}
      >
        {account === null ? 'Google 계정 확인하기' : '이 계정의 연결 끊기'}
      </button>
      {message !== null ? (
        <p className="beta-alert beta-alert-danger" role="alert">
          {message}
        </p>
      ) : null}
    </section>
  );
}
