// RPL-519: 이메일 인증 코드 입력 화면. 모든 값은 합성 데이터다. 실제 주소·계정·코드를 쓰지 않는다.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import type { SubmitFn, SubmitOutcome } from '@/components/beta/useGatedSubmit';
import { EmailVerificationPage, type ConfirmInput } from '@/pages/beta/EmailVerificationPage';

const SYNTHETIC_LOGIN_ID = 'synthetic01';
const SYNTHETIC_CODE = '123456';

function renderPage(
  props: {
    submit?: SubmitFn<ConfirmInput>;
    resend?: (loginId: string) => Promise<SubmitOutcome>;
    loginId?: string | null;
  } = {},
) {
  const state = props.loginId === null ? null : { loginId: props.loginId ?? SYNTHETIC_LOGIN_ID };
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/beta/verify-email', state }]}>
      <EmailVerificationPage
        submitTarget="synthetic-target"
        submit={props.submit}
        resend={props.resend}
      />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('이메일 인증 화면: 입력과 제출', () => {
  it('계정 정보(loginId)가 없으면 입력 대신 안내와 로그인 이동만 보인다', () => {
    renderPage({ loginId: null });
    expect(screen.getByRole('alert').textContent).toContain('인증할 계정 정보가 없어요');
    expect(screen.queryByLabelText('인증번호 6자리')).toBeNull();
    expect(screen.getByRole('link', { name: '로그인 화면으로 이동' }).getAttribute('href')).toBe(
      '/login',
    );
  });

  it('6자리 숫자가 아니면 요청을 보내지 않고 오류를 연결한다', () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('done');
    renderPage({ submit });
    const input = screen.getByLabelText('인증번호 6자리');
    fireEvent.change(input, { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    expect(submit).not.toHaveBeenCalled();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe('verify-code-error');
    expect(screen.getByRole('alert').textContent).toContain('6자리 숫자');
  });

  it('6자리 숫자를 loginId와 함께 한 번 보내고 성공하면 완료 안내와 로그인 이동을 보인다', async () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('done');
    renderPage({ submit });
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    await waitFor(() => expect(screen.getByText('이메일 인증이 끝났어요')).toBeTruthy());
    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit.mock.calls[0][1]).toEqual({ loginId: SYNTHETIC_LOGIN_ID, code: SYNTHETIC_CODE });
    expect(screen.queryByLabelText('인증번호 6자리')).toBeNull();
    expect(screen.getByRole('link', { name: '로그인 화면으로' }).getAttribute('href')).toBe(
      '/login',
    );
  });

  it('실패(만료·횟수 초과·불일치를 구분하지 않음)는 하나의 안내와 재발급 유도로 보인다', async () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('failed');
    renderPage({ submit });
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    await waitFor(() => expect(screen.getByText(/맞지 않거나 만료됐을 수 있어요/)).toBeTruthy());
    expect(screen.getByText(/새 인증번호를 받아 주세요/)).toBeTruthy();
    // 성공 문구는 나오지 않는다.
    expect(screen.queryByText('이메일 인증이 끝났어요')).toBeNull();
  });

  it('네트워크·제한 응답은 공통 오류 안내로 보인다', async () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('network');
    renderPage({ submit });
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), {
      target: { value: SYNTHETIC_CODE },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증하기' }));
    await waitFor(() => expect(screen.getByText('요청을 처리하지 못했어요')).toBeTruthy());
  });

  it('인증 연결이 꺼져 있으면(제출 경로 null) 요청을 만들지 않고 준비 중이다', () => {
    const submit = vi.fn<SubmitFn<ConfirmInput>>().mockResolvedValue('done');
    render(
      <MemoryRouter
        initialEntries={[
          { pathname: '/beta/verify-email', state: { loginId: SYNTHETIC_LOGIN_ID } },
        ]}
      >
        <EmailVerificationPage submitTarget={null} submit={submit} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: '인증 준비 중' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('이메일 인증 화면: 재발송', () => {
  it('재발송 요청 뒤에는 대기 시간을 보이고 버튼을 잠근다', async () => {
    const resend = vi.fn<(loginId: string) => Promise<SubmitOutcome>>().mockResolvedValue('done');
    renderPage({ resend });
    const button = screen.getByRole('button', { name: '인증번호 다시 받기' });
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText(/요청을 접수했어요/)).toBeTruthy());
    expect(resend).toHaveBeenCalledWith(SYNTHETIC_LOGIN_ID);
    // 202는 발송 확정이 아니라 접수다. 발송됐다고 단정하지 않는다.
    expect(screen.queryByText(/발송했어요/)).toBeNull();
    expect(
      (screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(/초 뒤에 다시 받을 수 있어요/)).toBeTruthy();
  });

  it('재발송 실패는 잠시 뒤 다시 시도하라고 안내하고 버튼은 다시 쓸 수 있다', async () => {
    const resend = vi
      .fn<(loginId: string) => Promise<SubmitOutcome>>()
      .mockResolvedValue('network');
    renderPage({ resend });
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() =>
      expect(screen.getByText(/새 인증번호 요청을 처리하지 못했어요/)).toBeTruthy(),
    );
    expect(
      (screen.getByRole('button', { name: '인증번호 다시 받기' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
