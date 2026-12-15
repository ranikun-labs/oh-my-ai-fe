import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { shouldHydrate } from '@/prerender/shouldHydrate';
import '@/styles/globals.css';

const rootElement = document.getElementById('root')!;
const tree = (
  <StrictMode>
    <BrowserRouter>
      <AppRouter />
    </BrowserRouter>
  </StrictMode>
);

// 정적 마크업이 현재 주소와 같을 때만 hydrate한다. 아니면 그 마크업을 비우고 클라이언트가 새로 그린다.
if (shouldHydrate(rootElement, window.location.pathname)) {
  hydrateRoot(rootElement, tree);
} else {
  rootElement.replaceChildren();
  createRoot(rootElement).render(tree);
}
