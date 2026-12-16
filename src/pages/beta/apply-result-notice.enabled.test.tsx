// 신청 기능 ON(availability available, API 스위치는 그대로 OFF)에서 신청 결과 안내를 검사한다.
// 제출 응답은 betaApi.submitApply를 가짜로 바꿔 주입한다. 실제 네트워크 요청은 나가지 않는다.
// 입력값은 모두 합성 데이터다.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { betaApi } from '@/lib/beta-api';
import type { ApplyResult } from '@/lib/beta-api/client';
import { INVITE_CONFIRM_MAIL_NOTICE } from '@/pages/beta/applyResult';

vi.mock('@/constants/availability', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/availability')>();
  return { ...actual, BETA_APPLICATION_AVAILABILITY: 'available' as const };
});

const SYNTHETIC_EMAIL = 'synthetic.user@example.test';
const SYNTHETIC_NAME = '합성테스터';
const SYNTHETIC_INTRO = '합성 소개문';

function renderApplyAndSubmit(result: ApplyResult) {
  window.history.replaceState(null, '', '/beta');
  const submit = vi.spyOn(betaApi, 'submitApply').mockResolvedValue(result);
  render(
    <MemoryRouter initialEntries={['/beta']}>
      <AppRouter />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: SYNTHETIC_EMAIL } });
  fireEvent.change(screen.getByLabelText('이름'), { target: { value: SYNTHETIC_NAME } });
  fireEvent.change(screen.getByLabelText('사용 목적'), { target: { value: SYNTHETIC_INTRO } });
  fireEvent.click(screen.getByRole('checkbox', { name: /동의해요\(필수\)/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: '만 14세 이상입니다' }));
  fireEvent.click(screen.getByRole('button', { name: '신청하기' }));
  return submit;
}

describe('apply result notice (feature ON, API switch OFF)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the SES confirmation notice only when the server answers received', async () => {
    const submit = renderApplyAndSubmit({ kind: 'received' });
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent('신청이 접수됐어요');
    expect(screen.getByText(INVITE_CONFIRM_MAIL_NOTICE)).toBeVisible();
  });

  it('states that an invite link is sent only when approved, and not for everyone', async () => {
    renderApplyAndSubmit({ kind: 'received' });
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('검토 후 승인된 경우에만 초대 링크(메일)를 보내요.');
    expect(status.textContent ?? '').not.toMatch(/자동|모든 신청자|전원/);
  });

  it.each([
    ['input_error', '입력 내용을 확인해 주세요.'],
    ['retryable', '지금은 접수할 수 없어요. 잠시 후 다시 시도해 주세요.'],
    ['unavailable', '신청 접수 준비 중이에요.'],
  ] as const)('hides the SES notice and the success copy for %s', async (kind, message) => {
    const submit = renderApplyAndSubmit({ kind } as ApplyResult);
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('status')).toHaveTextContent(message);
    expect(screen.queryByText(INVITE_CONFIRM_MAIL_NOTICE)).toBeNull();
    const form = document.querySelector('form[aria-label="무료 베타 신청 양식"]') as HTMLElement;
    expect(form.textContent ?? '').not.toMatch(/접수됐|접수되었|승인되었|초대 링크를 보내드려요/);
    expect(form.textContent ?? '').not.toContain('승인된 경우에만');
  });

  it('keeps applicant data out of the URL and out of browser storage after a received apply', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const submit = renderApplyAndSubmit({ kind: 'received' });
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    await screen.findByText(INVITE_CONFIRM_MAIL_NOTICE);

    const href = window.location.href;
    expect(window.location.search).toBe('');
    for (const value of [SYNTHETIC_EMAIL, SYNTHETIC_NAME, SYNTHETIC_INTRO]) {
      expect(href).not.toContain(encodeURIComponent(value));
      expect(href).not.toContain(value);
    }
    expect(setItem).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
