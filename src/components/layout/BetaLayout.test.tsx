import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { BetaLayout } from '@/components/layout/BetaLayout';
import betaCss from '@/styles/beta-landing.css?raw';

// 하단 안내가 본문과 같은 폭(beta-wrap) 안에 있는지 확인한다(item 2). 수정 전에는 밖에 있어 FAIL이다.
describe('beta layout footer alignment', () => {
  it('renders the privacy notice inside the shared content width', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/other']}>
        <Routes>
          <Route element={<BetaLayout />}>
            <Route path="/other" element={<p>본문</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    const footer = container.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(footer!.closest('.beta-wrap')).not.toBeNull();
  });
});

// 상태 박스 여백은 리셋 규칙(.beta-landing p)보다 높은 선택자에서 지정한다(item 4). 수정 전에는 FAIL이다.
describe('beta state box padding', () => {
  it('sets the padding with a selector that beats the paragraph reset', () => {
    expect(betaCss).toMatch(
      /\.beta-landing \.beta-state\s*\{[^}]*padding:\s*var\(--beta-space-12\)\s+var\(--beta-space-16\)/,
    );
  });
});
