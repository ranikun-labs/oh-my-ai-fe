import { useState, type MouseEvent } from 'react';

import {
  STORAGE_BLOCKED_COPY,
  StorageBlockedError,
  startFlowDeps,
} from '@/lib/beta-api/disconnect-browser';
import { googleDisconnectAvailable, setGoogleDisconnect } from '@/lib/beta-api/google-disconnect';
import { buildGoogleStartHref } from '@/lib/beta-api/google-login';

// Google로 가입한 이용자의 해제 시작. 해제 직전에 Google 로그인을 새로 한다. 두 스위치를 모두 연 빌드에서만 나온다.
// app은 앱을 고르는 빌드에서만 넘긴다. null이면 아직 고르지 않은 것이라 누를 수 없다.
export function GoogleDisconnectStart({ label, app }: { label: string; app?: string | null }) {
  const [blocked, setBlocked] = useState(false);
  const href = googleDisconnectAvailable() ? buildGoogleStartHref({ kind: 'none' }) : null;
  if (href === null) return null;
  if (app === null)
    return (
      <button type="button" className="beta-btn beta-btn-second" disabled>
        {label}
      </button>
    );
  // 저장이 막히면 Google로 가지 않는다. 표시를 남기지 못한 채 떠나면 돌아온 화면이 흐름을 잃는다.
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    try {
      setGoogleDisconnect('login', startFlowDeps().store, app);
      setBlocked(false);
    } catch (error) {
      if (!(error instanceof StorageBlockedError)) throw error;
      event.preventDefault();
      setBlocked(true);
    }
  };
  return (
    <>
      <a className="beta-btn beta-btn-second" href={href} onClick={onClick}>
        {label}
      </a>
      {blocked ? (
        <p className="look-warn" role="status">
          {STORAGE_BLOCKED_COPY}
        </p>
      ) : null}
    </>
  );
}
