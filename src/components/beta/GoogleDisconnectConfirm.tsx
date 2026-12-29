import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { GoogleDisconnectStart } from '@/components/beta/GoogleDisconnectStart';
import { disconnectAppName } from '@/constants/official-apps-copy';
import { buildConnectSectionPath } from '@/constants/routes';
import { clearGoogleDisconnect } from '@/lib/beta-api/google-disconnect';
import { rateLimitTextOf, TEMPORARY_TEXT } from '@/lib/beta-api/rate-limit';
import { devAiAuth } from '@/lib/devai-auth';

interface GoogleDisconnectConfirmProps {
  onAccess: (accessToken: string) => Promise<void>;
  // 앱을 고르는 빌드에서만 넘긴다. 다시 로그인해도 같은 앱을 이어 쓴다.
  app?: string;
}

// 새 Google 로그인으로 해제를 시작하고 돌아온 이용자의 확인(인증 계약 M.7.6).
// session/refresh는 한 번만 부른다. 가린 이메일이 없으면 Google 로그인이 아니거나 확인할 수 없는 것이므로 진행하지 않는다.
export function GoogleDisconnectConfirm({ onAccess, app }: GoogleDisconnectConfirmProps) {
  const [account, setAccount] = useState<string | null | undefined>(undefined);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    devAiAuth.restoreGoogleSession().then(
      (maskedEmail) => {
        const issue = maskedEmail === null ? devAiAuth.getRefreshIssue() : null;
        setNotice(issue === null ? null : (rateLimitTextOf(issue) ?? TEMPORARY_TEXT));
        setAccount(maskedEmail);
      },
      () => setAccount(null),
    );
  }, []);

  if (account === undefined)
    return (
      <p className="auth-center" role="status">
        Google 계정을 확인하고 있어요. 잠시만 기다려 주세요.
      </p>
    );
  if (account === null) return <GoogleRelogin notice={notice} app={app} />;
  return (
    <>
      <p className="beta-alert" role="status">
        {account} 계정의{' '}
        {import.meta.env.VITE_DEVAI_OFFICIAL_APPS_ENABLED === 'true'
          ? (disconnectAppName(app) ?? 'AI')
          : 'AI'}{' '}
        연결을 끊을까요? 본인 계정이 맞는지 확인해 주세요.
      </p>
      <button
        type="button"
        className="beta-btn beta-btn-primary"
        disabled={busy}
        onClick={() => {
          const accessToken = devAiAuth.getAccessToken();
          if (accessToken === null) {
            setAccount(null);
            return;
          }
          setBusy(true);
          void onAccess(accessToken).finally(() => setBusy(false));
        }}
      >
        이 계정의 연결 끊기
      </button>
      <GoogleDisconnectStart label="다른 Google 계정으로 다시 로그인" app={app} />
      <CancelLink />
    </>
  );
}

// 새 Google 로그인이 필요할 때의 안내. 갱신이나 같은 요청을 되풀이하지 않는다.
// 요청 과다나 일시적인 문제로 확인하지 못했으면 그 안내(notice)도 함께 보인다.
export function GoogleRelogin({ notice = null, app }: { notice?: string | null; app?: string }) {
  return (
    <>
      <div className="beta-alert beta-alert-warn" role="alert">
        <p>
          <strong>Google로 다시 로그인해 주세요</strong>
        </p>
        <p>
          연결은 아직 끊기지 않았어요. 연결을 끊으려면 Google로 로그인한 지 10분이 지나지 않아야
          해요.
        </p>
        {notice !== null ? <p>{notice}</p> : null}
      </div>
      <GoogleDisconnectStart label="Google로 로그인하고 다시 시작" app={app} />
      <CancelLink />
    </>
  );
}

function CancelLink() {
  return (
    <p className="auth-center">
      <Link
        className="beta-link"
        to={buildConnectSectionPath('disconnect')}
        onClick={clearGoogleDisconnect}
      >
        취소하고 연결 안내로 돌아가기
      </Link>
    </p>
  );
}
