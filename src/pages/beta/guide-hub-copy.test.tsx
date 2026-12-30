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
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('shows the published removal copy when the switch is off', async () => {
    vi.stubEnv('DOCUMENT_HUB_OPEN', '');
    const text = await renderConnect();
    expect(text).toContain(PUBLISHED_COPY.connectRemove);
    expect(text).not.toContain(CANDIDATE_COPY.connectRemove);
  });

  it('shows the candidate removal copy when the switch is "true"', async () => {
    // 실행 조건(17:00 KST) 뒤 시각으로 고정한다.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-30T18:00:00+09:00'));
    vi.stubEnv('DOCUMENT_HUB_OPEN', 'true');
    const text = await renderConnect();
    expect(text).toContain(CANDIDATE_COPY.connectRemove);
  });
});
