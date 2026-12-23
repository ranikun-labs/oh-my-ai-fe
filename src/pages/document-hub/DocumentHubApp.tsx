import { useEffect } from 'react';
import { Route, Routes, useLocation, useParams } from 'react-router';

import '@/styles/document-hub.css';
import { DOCUMENT_HUB_PATHS, toRelativeUnder } from '@/constants/routes';
import type { DocumentHubClient } from '@/lib/document-hub/types';
import { BetaNotFoundPage } from '@/pages/beta/BetaNotFoundPage';

import { DocumentEditPage } from './DocumentEditPage';
import { DocumentReadPage } from './DocumentReadPage';
import { HubMainPage } from './HubMainPage';

const relative = (path: string) => toRelativeUnder(DOCUMENT_HUB_PATHS.home, path);

function ReadRoute({ client }: { client: DocumentHubClient }) {
  const { documentId = '' } = useParams();
  return <DocumentReadPage key={documentId} client={client} documentId={documentId} />;
}

function EditRoute({ client }: { client: DocumentHubClient }) {
  const { documentId = '' } = useParams();
  return <DocumentEditPage key={documentId} client={client} documentId={documentId} />;
}

export function DocumentHubApp({ client }: { client: DocumentHubClient }) {
  const { pathname } = useLocation();
  // 목록 아래쪽에서 문서를 열어도 새 화면은 맨 위부터 보인다.
  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [pathname]);

  return (
    <div className="document-hub">
      <Routes>
        <Route index element={<HubMainPage client={client} />} />
        <Route
          path={relative(DOCUMENT_HUB_PATHS.create)}
          element={<DocumentEditPage client={client} />}
        />
        <Route path={relative(DOCUMENT_HUB_PATHS.read)} element={<ReadRoute client={client} />} />
        <Route path={relative(DOCUMENT_HUB_PATHS.edit)} element={<EditRoute client={client} />} />
        <Route path="*" element={<BetaNotFoundPage />} />
      </Routes>
    </div>
  );
}
