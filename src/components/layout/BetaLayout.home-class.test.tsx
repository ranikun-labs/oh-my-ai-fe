import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { BetaLayout } from '@/components/layout/BetaLayout';
import { BETA_ROUTE_PATHS } from '@/constants/routes';

// 처음 화면(/)만 dev-home을 받는다. 흰 바탕 규칙(.beta-landing:not(.dev-home))이 다른 화면에 맞게 하는 근거(RPL-633).
function rootClass(path: string) {
  const { container, unmount } = render(
    <MemoryRouter initialEntries={[path]}>
      <BetaLayout />
    </MemoryRouter>,
  );
  const className = container.querySelector('.beta-landing')?.className ?? '';
  unmount();
  return className;
}

describe('BetaLayout home class', () => {
  it('adds dev-home only on the home page', () => {
    expect(rootClass(BETA_ROUTE_PATHS.landing)).toContain('dev-home');
  });

  it('does not add dev-home on the login page or an unknown address', () => {
    expect(rootClass(BETA_ROUTE_PATHS.login)).not.toContain('dev-home');
    expect(rootClass('/no-such-page-rpl-633')).not.toContain('dev-home');
  });
});
