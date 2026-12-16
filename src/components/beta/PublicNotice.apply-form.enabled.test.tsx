// 접수 ON(플래그 켜짐) 상태에서만 보이는 신청 폼 계약을 검사한다. 필드·동의 기본값·마케팅 동의 부재.
// 접수 OFF에서는 폼이 렌더되지 않으므로 이 검사는 이 파일에서 플래그를 켜고 수행한다.
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { APPLY_FIELDS } from '@/constants/public-notice';

vi.mock('@/constants/availability', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/availability')>();
  return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('apply form contract (availability ON)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('marks each form field as required or optional in line with the notice', () => {
    renderAt('/beta');
    for (const field of APPLY_FIELDS) {
      const input = document.getElementById(`apply-${field.id}`);
      expect(input).not.toBeNull();
      const row = input?.closest('.beta-field') as HTMLElement;
      expect(within(row).getByText(field.required ? '필수' : '선택')).toBeVisible();
      expect(input?.hasAttribute('required')).toBe(field.required);
    }
  });

  it('starts with the consent checkbox unchecked and keeps submit disabled without consent', () => {
    renderAt('/beta');
    const consent = screen.getByRole('checkbox', { name: /동의해요\(필수\)/ });
    expect(consent).not.toBeChecked();
    expect(consent).toBeRequired();
    expect(screen.getByRole('button', { name: '신청하기' })).toBeDisabled();
  });

  it('has the consent and age checkboxes only, with no marketing consent checkbox', () => {
    renderAt('/beta');
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    expect(screen.getByRole('checkbox', { name: '만 14세 이상입니다' })).not.toBeChecked();
    // premise changed: the consent summary now says 마케팅에는 쓰지 않아요. Only a marketing consent label is forbidden.
    expect(screen.queryByLabelText(/마케팅 동의/)).toBeNull();
  });
});
