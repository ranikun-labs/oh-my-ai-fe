import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { createDocumentHubSession, type HubAuth } from '@/lib/document-hub/api-session';

import { DocumentHubApp } from './DocumentHubApp';

interface ApiDocumentHubProps {
  origin: string;
  auth: HubAuth;
}

// 실제 API에 이은 문서 허브. 로그아웃하거나 계정이 바뀌면 통째로 버리고 새로 시작한다.
export function ApiDocumentHub(props: ApiDocumentHubProps) {
  const navigate = useNavigate();
  const [round, setRound] = useState(0);
  const restart = useCallback(() => {
    setRound((value) => value + 1);
    // 앞 계정의 문서 번호와 찾기 말을 주소에 남기지 않는다.
    void navigate(DOCUMENT_HUB_PATHS.home, { replace: true });
  }, [navigate]);
  return <AccountHub key={round} {...props} onEnded={restart} />;
}

// 계정 하나의 화면.
function AccountHub({ origin, auth, onEnded }: ApiDocumentHubProps & { onEnded: () => void }) {
  const [session] = useState(() => createDocumentHubSession({ origin, auth }));
  useEffect(() => session.watch(onEnded), [session, onEnded]);
  return <DocumentHubApp client={session.client} onResume={session.resume} />;
}
