// 신청 화면을 '가능' 상태로 가정해 동의 게이트를 검증한다. 실제 전송은 API 스위치(OFF)가 막는다.
import { fireEvent, render, screen } from '@testing-library/react';

import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { betaApi } from '@/lib/beta-api';

vi.mock('@/constants/availability', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/availability')>();
  return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
});

function renderBeta() {
  window.history.replaceState(null, '', '/beta');
  return render(
    <MemoryRouter initialEntries={['/beta']}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('apply consent gate (availability ON, API switch OFF)', () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps submit disabled while unchecked, so nothing is sent', async () => {
    const submit = vi.spyOn(betaApi, 'submitApply');
    renderBeta();
    const button = screen.getByRole('button', { name: '신청하기' });
    expect(button).toBeDisabled();
    fireEvent.submit(document.querySelector('form[aria-label="무료 베타 신청 양식"]')!);
    expect(submit).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('enables submit only after both boxes are checked, and still sends zero requests (API OFF)', async () => {
    const submit = vi.spyOn(betaApi, 'submitApply');
    renderBeta();
    fireEvent.click(screen.getByRole('checkbox', { name: /동의해요\(필수\)/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: '만 14세 이상입니다' }));
    const button = screen.getByRole('button', { name: '신청하기' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][0].consent).toBe(true);
    expect(submit.mock.calls[0][0].ageConfirmed).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps the privacy draft link in the ON state without adding a checkbox', () => {
    renderBeta();
    expect(screen.getByRole('link', { name: '개인정보 처리방침(초안) 보기' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    // 동의 체크박스와 연령 자기확인 체크박스(#32) 두 개뿐이다. 링크 때문에 늘지 않는다.
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  });

  it('keeps submit disabled when only the consent box is checked', () => {
    renderBeta();
    fireEvent.click(screen.getByRole('checkbox', { name: /동의해요\(필수\)/ }));
    expect(screen.getByRole('button', { name: '신청하기' })).toBeDisabled();
  });

  it('keeps the age box separate from consent, unchecked by default, and required', () => {
    renderBeta();
    const age = screen.getByRole('checkbox', { name: '만 14세 이상입니다' });
    const consent = screen.getByRole('checkbox', { name: /동의해요\(필수\)/ });
    expect(age).not.toBeChecked();
    expect(age).toBeRequired();
    expect(age).not.toBe(consent);
    expect(consent.closest('label')).not.toContainElement(age);
    expect(age.closest('label')).toHaveTextContent(/^만 14세 이상입니다$/);
  });

  it('does not describe the age box as a verification or confirmed age', () => {
    renderBeta();
    const age = screen.getByRole('checkbox', { name: '만 14세 이상입니다' });
    expect(age.closest('label')?.textContent ?? '').not.toMatch(/인증|확인됨|확인되었/);
  });

  it('states the real ON status and names the submit button by what it does', () => {
    renderBeta();
    const main = document.querySelector('main') as HTMLElement;
    expect(main.querySelector('.beta-state strong')).toHaveTextContent('현재 상태: 신청 받는 중');
    expect(main.textContent).not.toMatch(/현재 상태: 신청 접수 준비 중/);
    expect(screen.getByRole('button', { name: '신청하기' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: '신청 준비 중' })).toBeNull();
  });

  it('does not promise acceptance or approval in the ON copy', () => {
    renderBeta();
    const main = document.querySelector('main') as HTMLElement;
    expect(main.textContent).not.toMatch(/접수됐|접수되었|승인되었|승인됐|신청이 완료/);
  });

  // 예전 OFF 폼 테스트의 단언을 ON 쪽으로 옮긴다: 동의 문구 세부, 안내 연결, POST 방식.
  it('states the consent scope, the retention rule, and the right to refuse in the consent label', () => {
    renderBeta();
    const consent = screen.getByRole('checkbox', { name: /동의해요\(필수\)/ });
    const label = consent.closest('label') as HTMLElement;
    expect(label).toHaveTextContent(
      '이메일·이름(필수), 사용 목적(선택)을 신청 검토와 초대 안내에만 쓰고, 만 14세 이상 자기확인 여부와 확인 시각(필수)은 만 14세 미만 신청 제한 확인에만 쓰고',
    );
    expect(label).toHaveTextContent('최대 90일 보관 후 삭제하는 데 동의해요');
    expect(label).toHaveTextContent('마케팅에는 쓰지 않아요');
    expect(screen.getByText(/보관 기간:/)).toHaveTextContent('최대 90일');
  });

  it('links each unchecked box to its hint through aria-describedby, and the hints exist', () => {
    renderBeta();
    const consent = screen.getByRole('checkbox', { name: /동의해요\(필수\)/ });
    const age = screen.getByRole('checkbox', { name: '만 14세 이상입니다' });
    expect(consent).toHaveAttribute('aria-describedby', 'apply-consent-hint');
    expect(age).toHaveAttribute('aria-describedby', 'apply-age-hint');
    expect(document.getElementById('apply-consent-hint')).toHaveTextContent(
      '동의해야 신청할 수 있어요.',
    );
    expect(document.getElementById('apply-age-hint')).toHaveTextContent(
      '만 14세 이상이어야 신청할 수 있어요.',
    );
    const button = screen.getByRole('button', { name: '신청하기' });
    for (const id of (button.getAttribute('aria-describedby') ?? '').split(' ')) {
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it('drops the describedby link once a box is checked', () => {
    renderBeta();
    fireEvent.click(screen.getByRole('checkbox', { name: /동의해요\(필수\)/ }));
    expect(screen.getByRole('checkbox', { name: /동의해요\(필수\)/ })).not.toHaveAttribute(
      'aria-describedby',
    );
    expect(document.getElementById('apply-consent-hint')).toBeNull();
  });

  it('submits with POST so the input never goes into the URL', () => {
    renderBeta();
    const form = document.querySelector(
      'form[aria-label="무료 베타 신청 양식"]',
    ) as HTMLFormElement;
    expect(form).toHaveAttribute('method', 'post');
    expect(form.getAttribute('action')).toBeNull();
  });
});
