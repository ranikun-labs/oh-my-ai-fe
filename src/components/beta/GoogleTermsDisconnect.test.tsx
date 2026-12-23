// RPL-557: 약관 재동의 화면에서 시작한 연결 끊기의 이어 하기. 모든 값은 합성이다.
const mocks = vi.hoisted(() => ({ view: vi.fn(), access: vi.fn(), available: true }));

vi.mock('@/lib/devai-auth', () => ({
  devAiAuth: { getGoogleSignup: mocks.view, getGoogleDisconnectAccess: mocks.access },
}));
vi.mock('@/lib/beta-api/google-login', () => ({
  googleLoginAvailable: () => mocks.available,
  googleButtonVisible: () => false,
}));

import { act, fireEvent, render, screen } from '@testing-library/react';

import { GoogleTermsDisconnect } from '@/components/beta/GoogleTermsDisconnect';

const view = (maskedEmail: string, kind = 'terms') => ({ kind: 'ok', view: { kind, maskedEmail } });
const onAccess = vi.fn(async () => undefined);
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });

describe('약관 화면에서 온 연결 끊기', () => {
  beforeEach(() => {
    mocks.available = true;
    for (const mock of [mocks.view, mocks.access, onAccess]) mock.mockClear();
    mocks.view.mockResolvedValue(view('a***@example.test'));
    mocks.access.mockResolvedValue({ kind: 'ok', accessToken: 'synthetic' });
  });

  it('Google이 꺼진 빌드에는 나오지 않는다', () => {
    mocks.available = false;
    const { container } = render(<GoogleTermsDisconnect disabled={false} onAccess={onAccess} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('계정을 보여 주고 한 번 더 눌러야 토큰을 받는다', async () => {
    render(<GoogleTermsDisconnect disabled={false} onAccess={onAccess} />);
    await press('Google 계정 확인하기');
    expect(screen.getByRole('status')).toHaveTextContent('a***@example.test');
    expect(mocks.access).not.toHaveBeenCalled();
    await press('이 계정의 연결 끊기');
    expect(onAccess.mock.calls).toEqual([['synthetic']]);
  });

  it('그 사이 계정이 바뀌면 토큰을 받지 않고 새 계정을 다시 보여 준다', async () => {
    render(<GoogleTermsDisconnect disabled={false} onAccess={onAccess} />);
    await press('Google 계정 확인하기');
    mocks.view.mockResolvedValue(view('b***@example.test'));
    await press('이 계정의 연결 끊기');
    expect(screen.getByRole('status')).toHaveTextContent('b***@example.test');
    expect(mocks.access).not.toHaveBeenCalled();
  });

  it('가입 대기이거나 만료됐으면 다시 시작하게 한다', async () => {
    render(<GoogleTermsDisconnect disabled={false} onAccess={onAccess} />);
    for (const reply of [
      view('a***@example.test', 'signup'),
      { kind: 'error', reason: 'expired' },
    ]) {
      mocks.view.mockResolvedValue(reply);
      await press('Google 계정 확인하기');
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Google 확인 시간이 지났어요\. Google로 다시 로그인하고, 약관 화면에서/,
      );
    }
    expect(mocks.access).not.toHaveBeenCalled();
  });
});
