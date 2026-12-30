import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { DOCUMENT_HUB_PATHS } from '@/constants/routes';
import { logoutUnsettled } from '@/lib/beta-api/signed-in';
import {
  createDocumentHubSession,
  type EndReason,
  type HubAuth,
} from '@/lib/document-hub/api-session';

import { DocumentHubApp } from './DocumentHubApp';
import { clearSearchText } from './search-text';
import { hasUnsavedText } from './useLeaveGuard';

interface ApiDocumentHubProps {
  origin: string;
  auth: HubAuth;
}

const SWITCHED = { notice: '다른 계정으로 로그인되어 문서 허브를 새로 시작했어요.' };

// 실제 API에 이은 문서 허브. 로그아웃하거나 계정이 바뀌면 통째로 버리고 새로 시작한다.
// 다른 계정으로 바뀌었는데 쓰던 글이 있으면, 이용자가 닫을 때까지 그 글만 남긴다. 저장은 막는다.
// 이 탭에 이미 보이던 글이라 새로 드러나는 것이 없고, 지우면 되살릴 수 없기 때문이다.
export function ApiDocumentHub(props: ApiDocumentHubProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [round, setRound] = useState(0);
  // 쓰던 글을 남겨 둔 화면의 주소.
  const [keptAt, setKeptAt] = useState<string | null>(null);
  // 처음 여는 계정만 갱신 쿠키로 되살린다. 로그아웃이나 계정 전환 뒤에는 되살리지 않는다(RPL-633).
  const [restoreOnStart, setRestoreOnStart] = useState(true);
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);

  const restart = useCallback(
    (reason: EndReason) => {
      // 새 계정의 첫 요청에 앞 계정의 찾기 말이 실리지 않도록 새 화면을 그리기 전에 비운다.
      clearSearchText();
      setKeptAt(null);
      setRestoreOnStart(false);
      setRound((value) => value + 1);
      // 앞 계정의 문서 번호와 찾기 말을 주소에 남기지 않는다.
      void navigate(DOCUMENT_HUB_PATHS.home, {
        replace: true,
        state: reason === 'switched' ? SWITCHED : null,
      });
    },
    [navigate],
  );
  const onEnded = useCallback(
    (reason: EndReason) => {
      if (reason === 'switched' && hasUnsavedText()) {
        // 남겨 둔 화면에는 찾는 칸이 없다. 앞 계정의 찾기 말이 그 화면의 요청에 남지 않게 먼저 비운다.
        clearSearchText();
        setKeptAt(here.current);
      } else restart(reason);
    },
    [restart],
  );
  const onClose = useCallback(() => restart('switched'), [restart]);
  // 남겨 둔 글을 두고 문서 허브의 다른 주소로 갔으면 닫은 것이다.
  if (keptAt !== null && keptAt !== pathname) {
    setKeptAt(null);
    setRound(round + 1);
  }

  return (
    <AccountHub
      key={round}
      {...props}
      restoreOnStart={restoreOnStart}
      onEnded={onEnded}
      onClose={keptAt === null ? undefined : onClose}
    />
  );
}

interface AccountHubProps extends ApiDocumentHubProps {
  onEnded: (reason: EndReason) => void;
  onClose: (() => void) | undefined;
  restoreOnStart: boolean;
}

// 계정 하나의 화면.
function AccountHub({ origin, auth, onEnded, onClose, restoreOnStart }: AccountHubProps) {
  const [session] = useState(() =>
    createDocumentHubSession({
      origin,
      auth,
      restoreOnStart,
      // 로그아웃이 진행 중이거나 실패한 상태에서는 갱신 쿠키로 되살리지 않는다(RPL-633).
      canRestore: () => !logoutUnsettled(),
    }),
  );
  useEffect(() => session.watch(onEnded), [session, onEnded]);
  return (
    <DocumentHubApp
      client={session.client}
      onResume={session.resume}
      onCloseKept={onClose}
      noticeKey={session.noticeKey}
    />
  );
}
