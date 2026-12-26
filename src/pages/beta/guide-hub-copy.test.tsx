// 가이드 화면의 문서 허브 후보 문구(RPL-633). 스위치가 꺼지면 공개된 문구가, 켜지면 후보 문구가 보인다.
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CANDIDATE_COPY } from '@/constants/document-hub-candidates';
import { PUBLISHED_COPY } from '@/constants/document-hub-copy';

async function renderGuide() {
  const { GuidePage } = await import('@/pages/beta/GuidePage');
  return render(
    <MemoryRouter>
      <GuidePage />
    </MemoryRouter>,
  );
}

describe('guide page hub copy (RPL-633)', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('shows the published copy when the hub switch is off', async () => {
    vi.stubEnv('VITE_DEVAI_DOCUMENT_HUB_ENABLED', '');
    const { container } = await renderGuide();
    expect(container.textContent).toContain(PUBLISHED_COPY.guideLead);
    expect(container.textContent).toContain(PUBLISHED_COPY.guideWho);
    expect(container.textContent).toContain(PUBLISHED_COPY.guideRole);
    expect(container.textContent).not.toContain(CANDIDATE_COPY.guideRole);
  });

  it('shows the candidate copy when the hub switch is on', async () => {
    vi.stubEnv('VITE_DEVAI_DOCUMENT_HUB_ENABLED', 'true');
    const { container } = await renderGuide();
    expect(container.textContent).toContain(CANDIDATE_COPY.guideLead);
    expect(container.textContent).toContain(CANDIDATE_COPY.guideWho);
    expect(container.textContent).toContain(CANDIDATE_COPY.guideRole);
    expect(container.textContent).not.toContain(PUBLISHED_COPY.guideRole);
  });
});
