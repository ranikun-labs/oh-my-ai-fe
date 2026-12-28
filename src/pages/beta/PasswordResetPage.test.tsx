// RPL-631: 비밀번호 재설정 화면. 모든 값은 합성이고 요청은 보내지 않는다.
const mocks = vi.hoisted(() => ({ request: vi.fn(), confirm: vi.fn(), open: true }));

vi.mock('@/constants/password-reset-open', () => ({
  get PASSWORD_RESET_OPEN() {
    return mocks.open;
  },
}));
vi.mock('@/lib/devai-auth', () => ({
  devAiAuth: {
    isAvailable: () => true,
    requestPasswordReset: mocks.request,
    confirmPasswordReset: mocks.confirm,
  },
}));

import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';

import { PasswordResetPage } from '@/pages/beta/PasswordResetPage';

const EMAIL = 'synthetic01@example.test';
const PASSWORD = 'synthetic-new-123';
const CODE = '123456';
function Probe() {
  const { pathname, search, state } = useLocation();
  return <span data-testid="location">{JSON.stringify({ pathname, search, state })}</span>;
}
const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/password-reset']}>
      <Probe />
      <PasswordResetPage />
    </MemoryRouter>,
  );
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
};
async function toConfirm() {
  mocks.request.mockResolvedValue({ kind: 'ok' });
  renderPage();
  type('이메일', ` ${EMAIL} `);
  await press('재설정 코드 받기');
}
const fillConfirm = () => {
  type('재설정 코드 6자리', CODE);
  type('새 비밀번호', PASSWORD);
  type('새 비밀번호 확인', PASSWORD);
};

describe('비밀번호 재설정', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.open = true;
    mocks.request.mockReset();
    mocks.confirm.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('닫힌 빌드는 입력칸 없이 준비 중을 알린다', () => {
    mocks.open = false;
    renderPage();
    expect(screen.getByText(/비밀번호 재설정은 준비 중이에요/)).toBeVisible();
    expect(document.querySelector('form, input, button')).toBeNull();
    expect(screen.getByRole('link', { name: '로그인 화면으로' })).toHaveAttribute('href', '/login');
  });

  it('이메일 형식이 틀리면 보내지 않고, 맞으면 계정이 있다고 단정하지 않는 안내를 보인다', async () => {
    renderPage();
    expect(screen.queryByRole('alert')).toBeNull();
    type('이메일', 'nope');
    await press('재설정 코드 받기');
    expect(mocks.request).not.toHaveBeenCalled();
    expect(screen.getByText('이메일 주소를 확인해 주세요.')).toBeVisible();
    mocks.request.mockResolvedValue({ kind: 'ok' });
    type('이메일', EMAIL);
    await press('재설정 코드 받기');
    expect(mocks.request.mock.calls).toEqual([[EMAIL]]);
    expect(screen.getByRole('status')).toHaveTextContent(
      '입력한 주소로 가입한 계정이 있으면 메일을 보냈어요',
    );
    expect(screen.getByText(/모든 기기에서 로그아웃되고, 연결한 Claude도 끊겨요/)).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('새 코드는 60초 뒤에만 다시 요청할 수 있다', async () => {
    await toConfirm();
    expect(screen.getByRole('button', { name: '새 코드 받기' })).toBeDisabled();
    await act(async () => vi.advanceTimersByTime(60_500));
    await press('새 코드 받기');
    expect(mocks.request.mock.calls).toEqual([[EMAIL], [EMAIL]]);
  });

  it('성공하면 정한 시간이 지난 뒤에만 로그인으로 보내고, 입력값을 어디에도 남기지 않는다', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    await toConfirm();
    mocks.confirm.mockResolvedValue({ kind: 'ok', loginAvailableAfter: 11 });
    fillConfirm();
    await press('비밀번호 바꾸기');
    expect(mocks.confirm.mock.calls).toEqual([
      [{ email: EMAIL, code: CODE, newPassword: PASSWORD }],
    ]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('비밀번호를 바꿨어요');
    expect(screen.getByText(/최대 30분 동안 보일 수 있어요/)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/즉시/);
    // 기다리는 동안 숫자는 보이지 않고, 버튼은 누를 수 없다.
    const waiting = screen.getByRole('button', { name: '로그인을 준비하고 있어요' });
    expect(waiting).toBeDisabled();
    expect(document.body.textContent).not.toMatch(/\d+초/);
    const notice = screen.getByRole('status');
    await act(async () => vi.advanceTimersByTime(10_000));
    expect(screen.queryByRole('link', { name: '로그인 화면으로' })).toBeNull();
    // 낭독 문구는 시간이 가도 같은 요소·같은 글이다(매초 다시 알리지 않는다).
    expect(screen.getByRole('status')).toBe(notice);
    expect(notice).toHaveTextContent('잠시 뒤 로그인 화면으로 가는 버튼이 켜져요.');
    await act(async () => vi.advanceTimersByTime(1_500));
    expect(screen.getByRole('link', { name: '로그인 화면으로' })).toHaveAttribute('href', '/login');
    expect(setItem).not.toHaveBeenCalled();
    expect(JSON.parse(screen.getByTestId('location').textContent ?? '')).toEqual({
      pathname: '/password-reset',
      search: '',
      state: null,
    });
    expect(document.body.innerHTML).not.toMatch(new RegExp(`${EMAIL}|${PASSWORD}|${CODE}`));
  });

  it('기다림이 20초를 넘으면 숫자 안내를 그대로 보인다', async () => {
    await toConfirm();
    mocks.confirm.mockResolvedValue({ kind: 'ok', loginAvailableAfter: 30 });
    fillConfirm();
    await press('비밀번호 바꾸기');
    expect(screen.getByRole('button', { name: '로그인 화면으로' })).toBeDisabled();
    expect(screen.getByText(/30초 뒤에 로그인할 수 있어요/)).toBeVisible();
    await act(async () => vi.advanceTimersByTime(31_000));
    expect(screen.getByRole('link', { name: '로그인 화면으로' })).toHaveAttribute('href', '/login');
  });

  it('입력이 틀리면 확인 요청을 보내지 않는다', async () => {
    await toConfirm();
    type('재설정 코드 6자리', '12');
    type('새 비밀번호', 'short');
    type('새 비밀번호 확인', 'other');
    await press('비밀번호 바꾸기');
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert')).toHaveLength(3);
    expect(screen.getByLabelText('재설정 코드 6자리')).toHaveFocus();
  });

  it.each([
    ['code_invalid', /코드가 맞지 않거나 더 이상 쓸 수 없어요/, false],
    ['invalid_input', /다시 확인해 주세요/, false],
    ['rate_limited', /요청이 많아 잠시 제한됐어요/, false],
    ['temporarily_unavailable', /지금은 처리할 수 없어요/, false],
    ['forbidden', /지금은 처리할 수 없어요/, false],
    ['network', /이미 바뀌었을 수 있으니/, true],
    ['malformed', /이미 바뀌었을 수 있으니/, true],
  ])('확인 실패(%s)를 알리고 완료로 보이지 않는다', async (reason, copy, loginLink) => {
    await toConfirm();
    mocks.confirm.mockResolvedValue({ kind: 'error', reason });
    fillConfirm();
    await press('비밀번호 바꾸기');
    expect(screen.getByRole('alert')).toHaveTextContent(copy);
    expect(screen.queryByText('비밀번호를 바꿨어요')).toBeNull();
    expect(screen.queryAllByRole('link', { name: '로그인 화면으로' })).toHaveLength(
      loginLink ? 1 : 0,
    );
    expect(screen.getByLabelText('재설정 코드 6자리')).toHaveValue(
      reason === 'code_invalid' ? '' : CODE,
    );
  });

  it.each([
    ['rate_limited', /요청이 많아 잠시 제한됐어요/],
    ['failed', /지금은 처리할 수 없어요/],
    ['network', /지금은 처리할 수 없어요/],
  ])('코드 요청 실패(%s)는 다음 단계로 가지 않는다', async (reason, copy) => {
    mocks.request.mockResolvedValue({ kind: 'error', reason });
    renderPage();
    type('이메일', EMAIL);
    await press('재설정 코드 받기');
    expect(screen.getByRole('alert')).toHaveTextContent(copy);
    expect(screen.queryByLabelText('재설정 코드 6자리')).toBeNull();
  });
});
