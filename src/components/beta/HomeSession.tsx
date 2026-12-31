import { useCallback, useEffect, useState } from 'react';

import {
  isSignedIn,
  restoreQuietly,
  useLogoutUnsettled,
  useSignedIn,
} from '@/lib/beta-api/signed-in';
import { devAiAuth } from '@/lib/devai-auth';

import { HomeSessionContext, type HomeSessionStatus } from './home-session-context';

export function HomeSessionProvider({ children }: { children: React.ReactNode }) {
  const signedIn = useSignedIn();
  const unsettled = useLogoutUnsettled();
  const [result, setResult] = useState<{ signedIn: boolean; status: HomeSessionStatus }>({
    signedIn,
    status: 'checking',
  });
  if (result.signedIn !== signedIn) {
    setResult({ signedIn, status: 'checking' });
  }
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setResult({ signedIn, status: 'checking' });
    setAttempt((value) => value + 1);
  }, [signedIn]);

  useEffect(() => {
    let active = true;
    if (signedIn || unsettled) return;
    void restoreQuietly().then(() => {
      if (active && !isSignedIn()) {
        setResult({ signedIn: false, status: devAiAuth.getRefreshIssue() ? 'error' : 'guest' });
      }
    });
    return () => {
      active = false;
    };
  }, [attempt, signedIn, unsettled]);

  return (
    <HomeSessionContext.Provider
      value={{
        status: unsettled
          ? 'error'
          : signedIn
            ? 'signed_in'
            : result.signedIn === signedIn
              ? result.status
              : 'checking',
        retry,
      }}
    >
      {children}
    </HomeSessionContext.Provider>
  );
}
