// 가이드·연결 화면의 문서 허브 문구 전환(RPL-633). 시험은 document-hub-switch.test.tsx가 값별로 맡는다.
// 이 파일은 연결 화면 후보 문구가 켠 값에서만 보이는지 확인한다.
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CANDIDATE_COPY } from '@/constants/document-hub-candidates';
import { PUBLISHED_COPY } from '@/constants/document-hub-copy';

async function renderConnect() {
  const { ConnectPage } = await import('@/pages/beta/ConnectPage');
  return (
    render(
      <MemoryRouter>
        <ConnectPage />
      </MemoryRouter>,
    ).container.textContent ?? ''
  );
}

describe('connect page hub copy (RPL-633)', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('shows the published removal copy when the switch is off', async () => {
    vi.stubEnv('VITE_DEVAI_DOCUMENT_HUB_ENABLED', '');
    const text = await renderConnect();
    expect(text).toContain(PUBLISHED_COPY.connectRemove);
    expect(text).not.toContain(CANDIDATE_COPY.connectRemove);
  });

  it('shows the candidate removal copy when the switch is "true"', async () => {
    vi.stubEnv('VITE_DEVAI_DOCUMENT_HUB_ENABLED', 'true');
    const text = await renderConnect();
    expect(text).toContain(CANDIDATE_COPY.connectRemove);
  });
});
