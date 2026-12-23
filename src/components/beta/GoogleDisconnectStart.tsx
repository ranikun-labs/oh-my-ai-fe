import { buildGoogleStartHref } from '@/lib/beta-api/google-login';
import { googleDisconnectAvailable, setGoogleDisconnect } from '@/lib/beta-api/google-disconnect';

// Google로 가입한 이용자의 해제 시작. 해제 직전에 Google 로그인을 새로 한다. 두 스위치를 모두 연 빌드에서만 나온다.
export function GoogleDisconnectStart({ label }: { label: string }) {
  const href = googleDisconnectAvailable() ? buildGoogleStartHref({ kind: 'none' }) : null;
  if (href === null) return null;
  return (
    <a
      className="beta-btn beta-btn-second"
      href={href}
      onClick={() => setGoogleDisconnect('login')}
    >
      {label}
    </a>
  );
}
