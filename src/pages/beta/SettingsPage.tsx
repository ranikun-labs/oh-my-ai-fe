import { useEffect, useState } from 'react';

import { SignedInPanel } from '@/components/beta/SignedInPanel';
import { restoreQuietly, useSignedIn } from '@/lib/beta-api/signed-in';

import { LoginPage } from './LoginPage';

// 새로고침 뒤에는 기존 로그인 화면과 같은 세션 복구를 기다린다.
export function SettingsPage() {
  const signedIn = useSignedIn();
  const [shown, setShown] = useState(signedIn);
  if (signedIn && !shown) setShown(true);
  const [checking, setChecking] = useState(!signedIn);
  useEffect(() => {
    let active = true;
    void restoreQuietly().then(() => {
      if (active) setChecking(false);
    });
    return () => {
      active = false;
    };
  }, []);
  if (checking && !signedIn) return <p role="status">계정을 확인하고 있어요.</p>;
  return shown || signedIn ? <SignedInPanel settings /> : <LoginPage />;
}
