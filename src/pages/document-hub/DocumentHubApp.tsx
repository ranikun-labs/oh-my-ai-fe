import { Route, Routes, useParams } from 'react-router';

import '@/styles/document-hub.css';
import { DOCUMENT_HUB_PATHS, toRelativeUnder } from '@/constants/routes';
import type { ResumeResult } from '@/lib/document-hub/api-session';
import type { DocumentHubClient } from '@/lib/document-hub/types';
import { BetaNotFoundPage } from '@/pages/beta/BetaNotFoundPage';

import { DocumentEditPage } from './DocumentEditPage';
import { DocumentReadPage } from './DocumentReadPage';
import { useHub } from './hub-context';
import { HubLayout } from './HubLayout';

const relative = (path: string) => toRelativeUnder(DOCUMENT_HUB_PATHS.home, path);

// 목록만 연 화면의 옆 칸. 문서가 없으면 첫 글을 쓰고, PC면 첫 글을 보인다. 휴대폰에는 이 칸이 없다.
function HomeRoute() {
  const { empty, previewId } = useHub();
  if (empty) return <DocumentEditPage first />;
  return previewId ? <DocumentReadPage key={previewId} documentId={previewId} preview /> : null;
}

function ReadRoute() {
  const { documentId = '' } = useParams();
  return <DocumentReadPage key={documentId} documentId={documentId} />;
}

function EditRoute() {
  const { documentId = '' } = useParams();
  return <DocumentEditPage key={documentId} documentId={documentId} />;
}

interface DocumentHubAppProps {
  client: DocumentHubClient;
  // 로그인이 풀렸을 때 쓰던 화면을 이어 가는 길. 가짜 자료에는 없다.
  onResume?: () => Promise<ResumeResult>;
}

export function DocumentHubApp({ client, onResume }: DocumentHubAppProps) {
  return (
    <Routes>
      <Route element={<HubLayout client={client} onResume={onResume} />}>
        <Route index element={<HomeRoute />} />
        <Route path={relative(DOCUMENT_HUB_PATHS.create)} element={<DocumentEditPage />} />
        <Route path={relative(DOCUMENT_HUB_PATHS.read)} element={<ReadRoute />} />
        <Route path={relative(DOCUMENT_HUB_PATHS.edit)} element={<EditRoute />} />
      </Route>
      <Route path="*" element={<BetaNotFoundPage />} />
    </Routes>
  );
}
