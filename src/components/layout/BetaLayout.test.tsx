import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { BetaLayout } from '@/components/layout/BetaLayout';
import betaCss from '@/styles/beta-landing.css?raw';

// 신청 화면(/beta)의 전문 고지가 본문과 같은 폭(beta-wrap) 안에 있는지 확인한다(item 2). 바닥글은 홈에만 있으므로(RPL-633) 이 시험은 신청 화면을 본다.
describe('beta layout footer alignment', () => {
  it('renders the privacy notice inside the shared content width', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/beta']}>
        <Routes>
          <Route element={<BetaLayout />}>
            <Route path="/beta" element={<p>본문</p>} />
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

// 홈 본문은 한 화면(100dvh)을 채워 첫 화면에서 바닥글이 안 보이게 한다(RPL-633). 홈 규칙이므로 .dev-home 아래에만 둔다.
describe('home first screen', () => {
  it('makes the home main at least one viewport tall', async () => {
    const homeCss = (await import('@/styles/dev-home.css?raw')).default;
    expect(homeCss).toMatch(/\.dev-home main\s*\{\s*min-height:\s*100dvh;\s*\}/);
  });
});
