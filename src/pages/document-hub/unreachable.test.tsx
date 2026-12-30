// 서버에 문서 허브 경로가 없거나(앞단의 404) 멈췄을 때(503) 화면이 빈 목록이나 성공처럼 보이지 않는지 고정한다(RPL-633).
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { DEVAI_AUTH_PATHS } from '@/constants/devai-auth';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import { createDevAiAuthClient } from '@/lib/devai-auth/client';
import { createDocumentHubSession } from '@/lib/document-hub/api-session';

import { DocumentHubApp } from './DocumentHubApp';

const token = `h.${btoa(JSON.stringify({ sub: 'a' }))}.s`;

describe.each<[string, () => Response]>([
  ['경로가 없는 404(HTML)', () => new Response('<html></html>', { status: 404 })],
  ['경로가 없는 404(JSON)', () => new Response('{"message":"Not Found"}', { status: 404 })],
  ['빈 404', () => new Response(null, { status: 404 })],
  ['멈춘 503', () => new Response('{"message":"Service Unavailable"}', { status: 503 })],
  ['빈 503', () => new Response(null, { status: 503 })],
])('%s', (_name, reply) => {
  it.each(['/documents', '/documents/new'])(
    '%s는 실패를 알리고 다시 부르기를 보인다',
    async (at) => {
      const fetchImpl = (async (input: RequestInfo | URL) =>
        String(input).endsWith(DEVAI_AUTH_PATHS.login)
          ? new Response(JSON.stringify({ accessToken: token }), { status: 200 })
          : reply()) as typeof fetch;
      const origin = APPROVED_BETA_API_ORIGIN;
      const auth = createDevAiAuthClient({
        origin,
        enabled: true,
        paths: DEVAI_AUTH_PATHS,
        fetchImpl,
      });
      await auth.login({ loginId: 'synthetic', password: 'synthetic' });
      const { client } = createDocumentHubSession({ origin, auth, fetchImpl });
      render(
        <MemoryRouter initialEntries={[at]}>
          <Routes>
            <Route path="/documents/*" element={<DocumentHubApp client={client} />} />
          </Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByRole('alert')).toHaveTextContent('불러오지 못했어요');
      expect(screen.getByRole('alert')).toHaveTextContent('지금은 연결이 어려워요');
      expect(screen.getByRole('button', { name: '다시 불러오기' })).toBeEnabled();
      expect(screen.queryByRole('link', { name: '새 문서' })).toBeNull();
      expect(screen.queryByRole('button', { name: '저장하기' })).toBeNull();
    },
  );
});
