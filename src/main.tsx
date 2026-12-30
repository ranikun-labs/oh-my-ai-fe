import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { DOCUMENT_HUB_OPEN } from '@/constants/document-hub-open';
import { installHistoryGate } from '@/lib/document-hub/history-gate';
import { shouldHydrate } from '@/prerender/shouldHydrate';
import '@/styles/globals.css';

// 라우터가 뒤로 가기를 듣기 전에 등록해야 한다. 스위치가 꺼진 빌드에는 들어가지 않는다.
if (DOCUMENT_HUB_OPEN) installHistoryGate();

const rootElement = document.getElementById('root')!;
const tree = (
  <StrictMode>
    <BrowserRouter>
      <AppRouter />
    </BrowserRouter>
  </StrictMode>
);

// public/route-guard.js가 숨긴 #root를 앱이 그리기 시작하면 다시 보이게 한다(RPL-633).
function revealRoot() {
  rootElement.style.removeProperty('visibility');
}

// 정적 마크업이 현재 주소와 같을 때만 hydrate한다. 아니면 그 마크업을 비우고 클라이언트가 새로 그린다.
if (shouldHydrate(rootElement, window.location.pathname)) {
  hydrateRoot(rootElement, tree);
  revealRoot();
} else {
  rootElement.replaceChildren();
  createRoot(rootElement).render(tree);
  revealRoot();
}
