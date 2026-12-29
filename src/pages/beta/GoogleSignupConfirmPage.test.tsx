// RPL-557: Google 가입 확인과 약관 재동의 화면. 모든 값은 합성이고 요청은 보내지 않는다.
const mocks = vi.hoisted(() => ({
  view: vi.fn(),
  confirm: vi.fn(),
  restore: vi.fn(),
  loadAccount: vi.fn(),
  issue: vi.fn(),
  start: vi.fn(),
  available: true,
  button: true,
  disconnectReady: false,
}));

vi.mock('@/lib/devai-auth', () => ({
  devAiAuth: {
    isAvailable: () => true,
    getStatus: () => 'signed_in',
    subscribe: () => () => {},
    getGoogleSignup: mocks.view,
    confirmGoogleSignup: mocks.confirm,
    restoreSessionFor: mocks.restore,
    loadGoogleAccount: mocks.loadAccount,
    getRefreshIssue: mocks.issue,
  },
}));
vi.mock('@/lib/beta-api/google-login', () => ({
  googleLoginAvailable: () => mocks.available,
  googleButtonVisible: () => mocks.available && mocks.button,
  buildGoogleStartHref: () => 'https://api.example.test/google/start',
}));
vi.mock('@/lib/beta-api/disconnect-handoff', () => ({
  DISCONNECT_CONFIG: { clientId: 'c1' },
  isDisconnectReady: () => mocks.disconnectReady,
  startDisconnect: mocks.start,
}));

vi.mock('@/constants/legal-owner-fields', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/constants/legal-owner-fields')>()),
  EMAIL_PRIVACY_EFFECTIVE_DATE: null,
}));

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import { GoogleSignupConfirmPage } from '@/pages/beta/GoogleSignupConfirmPage';

const EMAIL = 'a***@example.test';
const VIEW = {
  kind: 'signup' as 'signup' | 'terms',
  maskedEmail: EMAIL,
  termsVersion: '1.0',
  ageRequired: true,
  expiresIn: 600,
};
const ENTRY = {
  clientId: 'c1',
  interactionUid: 'u1',
  bindingHash: 'f'.repeat(64),
  scope: 'dev-ai.read',
};
const ok = (over = {}) => ({ kind: 'ok', view: { ...VIEW, ...over } });
const error = (reason: string, entry?: object) => ({ kind: 'error', reason, entry });

function Consent() {
  const { pathname, search, state } = useLocation();
  return <p data-testid="consent">{JSON.stringify({ pathname, search, state })}</p>;
}
async function open(result = 'signup_confirm') {
  await act(async () => {
    render(
      <StrictMode>
        <MemoryRouter initialEntries={[`/login/google/confirm?result=${result}`]}>
          <Routes>
            <Route path="/login/google/confirm" element={<GoogleSignupConfirmPage />} />
            <Route path="/oauth/consent" element={<Consent />} />
          </Routes>
        </MemoryRouter>
      </StrictMode>,
    );
  });
}
const age = () => screen.getByRole('checkbox', { name: /만 14세 이상/ });
const terms = () => screen.getByRole('checkbox', { name: /이용약관/ });
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
async function agreeAndPress() {
  fireEvent.click(age());
  fireEvent.click(terms());
  await press('가입하기');
}

describe('Google 가입 확인', () => {
  beforeEach(() => {
    mocks.available = true;
    mocks.button = true;
    mocks.disconnectReady = false;
    for (const mock of [mocks.view, mocks.confirm, mocks.restore, mocks.start]) mock.mockReset();
    mocks.view.mockResolvedValue(ok());
    mocks.confirm.mockResolvedValue({ kind: 'ok' });
    mocks.restore.mockResolvedValue(false);
    mocks.loadAccount.mockReset().mockResolvedValue(undefined);
    mocks.issue.mockReset().mockReturnValue(null);
  });

  it.each([
    [{ kind: 'error', reason: 'rate_limited', retryAfter: 90 }, /약 2분 뒤 다시 시도해 주세요/],
    [{ kind: 'error', reason: 'network' }, /지금은 처리할 수 없어요/],
  ])('이미 끝났는지 잠시 확인할 수 없으면(%j) 처음부터 하라고 하지 않는다', async (issue, copy) => {
    await open();
    mocks.confirm.mockResolvedValue(error('expired'));
    mocks.issue.mockReturnValue(issue);
    await agreeAndPress();
    expect(screen.getByRole('alert')).toHaveTextContent(copy);
    expect(screen.queryByText('Google로 다시 시작해 주세요')).toBeNull();
    expect(screen.getByRole('button', { name: '가입하기' })).toBeEnabled();
    expect(mocks.restore).toHaveBeenCalledTimes(1);
  });

  it('꺼진 빌드와 모르는 결과값은 조회하지 않는다', async () => {
    mocks.available = false;
    await open();
    expect(screen.getByText(/아직 열리지 않았어요/)).toBeVisible();
    mocks.available = true;
    await open('other');
    expect(screen.getByText('Google로 다시 시작해 주세요')).toBeVisible();
    expect(mocks.view).not.toHaveBeenCalled();
  });

  it('가린 이메일과 꺼진 확인란 2개를 보이고, 모두 확인해야 보낸다', async () => {
    await open();
    expect(mocks.view).toHaveBeenCalledTimes(1);
    expect(screen.getByText(EMAIL)).toBeVisible();
    expect(screen.getByRole('link', { name: '개인정보 처리방침 자세히 보기' })).toBeVisible();
    expect(screen.getByText(/Google 계정의 이메일과 계정 식별값/)).toBeVisible();
    expect(age()).not.toBeChecked();
    expect(terms()).not.toBeChecked();
    await press('가입하기');
    expect(age()).toHaveFocus();
    fireEvent.click(age());
    await press('가입하기');
    expect(terms()).toHaveFocus();
    expect(mocks.view).toHaveBeenCalledTimes(1);
    expect(mocks.confirm).not.toHaveBeenCalled();
    fireEvent.click(terms());
    await press('가입하기');
    expect(mocks.confirm.mock.calls).toEqual([
      [{ ageConfirmed: true, termsAgreed: true, termsVersion: '1.0', privacyNoticeVersion: '1.0' }],
    ]);
    expect(screen.getByRole('heading', { level: 1, name: '로그인했어요' })).toHaveFocus();
    expect(screen.getByText(/^a\*\*\*@example\.test 계정이에요/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Claude에 연결하기' })).toHaveAttribute(
      'href',
      '/connect',
    );
    expect(mocks.restore).not.toHaveBeenCalled();
  });

  it('연결 중이었으면 진입값을 주소에 남기지 않고 허용 화면으로 넘긴다', async () => {
    mocks.confirm.mockResolvedValue({ kind: 'ok', entry: ENTRY });
    await open();
    await agreeAndPress();
    expect(JSON.parse(screen.getByTestId('consent').textContent ?? '')).toEqual({
      pathname: '/oauth/consent',
      search: '',
      state: { consentEntry: ENTRY, reauthFor: 'u1' },
    });
    expect(mocks.loadAccount).toHaveBeenCalledTimes(1);
  });

  it('이어 갈 연결이 없으면 계정을 따로 조회하지 않는다', async () => {
    await open();
    await agreeAndPress();
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(mocks.loadAccount).not.toHaveBeenCalled();
  });

  it.each([
    ['이메일', { maskedEmail: 'b***@example.test' }],
    ['종류', { kind: 'terms' }],
    ['나이 확인 여부', { ageRequired: false }],
  ])('확정 직전에 다시 조회해 %s가 달라졌으면 보내지 않고 멈춘다', async (_name, changed) => {
    await open();
    mocks.view.mockResolvedValue(ok(changed));
    await agreeAndPress();
    expect(screen.getByText('Google 계정이 바뀌어 멈췄어요')).toBeVisible();
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: '가입하기' })).toBeNull();
  });

  it('보여 줄 약관이 현재 약관이 아니면 동의를 받지 않는다', async () => {
    mocks.view.mockResolvedValue(ok({ termsVersion: '2.0' }));
    await open();
    expect(screen.getByText('약관이나 개인정보 처리방침이 바뀌었습니다')).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it.each([
    ['조회', true],
    ['조회', false],
    ['확정', true],
    ['확정', false],
  ])(
    '다시 눌렀을 때 %s가 만료면 한 번만 복구하고 같은 계정(%s)일 때만 완료로 본다',
    async (at, same) => {
      await open();
      if (at === '조회') mocks.view.mockResolvedValue(error('expired'));
      else mocks.confirm.mockResolvedValue(error('expired'));
      mocks.restore.mockResolvedValue(same);
      await agreeAndPress();
      expect(mocks.restore.mock.calls).toEqual([[EMAIL]]);
      expect(mocks.confirm).toHaveBeenCalledTimes(at === '조회' ? 0 : 1);
      if (same) {
        expect(screen.getByRole('heading', { level: 1, name: '로그인했어요' })).toBeVisible();
        expect(screen.getByRole('link', { name: 'Claude에 연결하기' })).toBeVisible();
      } else {
        expect(screen.getByText('Google로 다시 시작해 주세요')).toBeVisible();
        expect(screen.getByText(/Claude에서 연결을 처음부터/)).toBeVisible();
      }
    },
  );

  it('처음부터 만료면 견줄 계정이 없으므로 복구하지 않고 다시 시작하게 한다', async () => {
    mocks.view.mockResolvedValue(error('expired'));
    await open();
    expect(screen.getByText('Google로 다시 시작해 주세요')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Google로 계속하기' })).toBeVisible();
    expect(mocks.restore).not.toHaveBeenCalled();
  });

  it('버튼을 숨긴 빌드는 보이지 않는 버튼을 누르라고 하지 않고, 가입 확인은 그대로 된다', async () => {
    mocks.button = false;
    mocks.view.mockResolvedValueOnce(error('expired'));
    await open();
    expect(screen.getByRole('alert')).not.toHaveTextContent('Google로 계속하기');
    expect(screen.queryByRole('link', { name: 'Google로 계속하기' })).toBeNull();
    expect(screen.getByRole('link', { name: '로그인 화면으로' })).toBeVisible();
    cleanup();
    mocks.view.mockResolvedValue(ok());
    await open();
    await agreeAndPress();
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it('조회가 잠시 안 되면 누를 때만 다시 조회한다', async () => {
    mocks.view.mockResolvedValue(error('temporarily_unavailable'));
    await open();
    expect(mocks.view).toHaveBeenCalledTimes(1);
    mocks.view.mockResolvedValue(ok());
    await press('다시 확인하기');
    expect(screen.getByText(EMAIL)).toBeVisible();
  });

  it.each([
    ['forbidden', 'Google로 다시 시작해 주세요'],
    ['terms_changed', '약관이나 개인정보 처리방침이 바뀌었습니다'],
    ['not_granted', '아직 이용할 수 없어요'],
    ['failed', 'Google 로그인을 마치지 못했어요'],
  ])('확정 거절(%s)이면 멈추고 안내한다', async (reason, copy) => {
    await open();
    mocks.confirm.mockResolvedValue(error(reason));
    await agreeAndPress();
    expect(screen.getByText(copy)).toBeVisible();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(mocks.restore).not.toHaveBeenCalled();
  });

  it.each([
    ['consent_required', /필요한 확인이 빠졌어요/],
    ['invalid_input', /확인 내용을 처리하지 못했어요/],
    ['rate_limited', /요청이 많아 잠시 제한됐어요/],
    ['temporarily_unavailable', /지금은 처리할 수 없어요/],
    ['network', /이미 처리됐을 수 있어요/],
  ])('확정 실패(%s)는 같은 화면에서 다시 누를 수 있다', async (reason, copy) => {
    await open();
    mocks.confirm.mockResolvedValue(error(reason));
    await agreeAndPress();
    expect(screen.getByRole('alert')).toHaveTextContent(copy);
    expect(screen.getByRole('button', { name: '가입하기' })).toBeEnabled();
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });

  it('이메일이 이미 쓰이면 기존 방법으로 로그인하게 하고 연결을 잇는다', async () => {
    await open();
    mocks.confirm.mockResolvedValue(error('email_in_use', ENTRY));
    await agreeAndPress();
    expect(screen.getByText(/기존 방법으로 로그인하세요/)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/계정(을|에) 연결|합치/);
    expect(screen.getByRole('link', { name: '로그인 화면으로' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/login/),
    );
  });

  it('재동의는 나이를 다시 묻지 않고, 연결 끊기 버튼은 해제를 연 빌드에만 있다', async () => {
    mocks.view.mockResolvedValue(ok({ kind: 'terms', ageRequired: false }));
    await open('terms_confirm');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('다시 동의해 주세요');
    expect(screen.queryByRole('checkbox', { name: /만 14세/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'AI 연결 끊기' })).toBeNull();
    expect(screen.getByRole('link', { name: /Claude 커넥터 설정/ })).toBeVisible();
    fireEvent.click(terms());
    await press('동의하고 로그인하기');
    expect(mocks.confirm.mock.calls).toEqual([[{ termsAgreed: true, termsVersion: '1.0' }]]);
  });

  it('해제를 연 빌드에서는 동의하지 않아도 연결 끊기를 시작할 수 있다', async () => {
    mocks.disconnectReady = true;
    mocks.view.mockResolvedValue(ok({ kind: 'terms', ageRequired: false }));
    mocks.start.mockReturnValue({ kind: 'navigating' });
    await open('terms_confirm');
    const button = screen.getByRole('button', { name: 'AI 연결 끊기' });
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it.each([
    ['직접 고르게 하고', null, 'ChatGPT', 'https://chatgpt.com/oauth/client.json'],
    ['로그인 전에 고른 앱을 이어 쓰고', 'devai-chatgpt', null, 'devai-chatgpt'],
  ])('앱을 고르는 빌드에서는 %s 그 앱으로 시작한다', async (_label, marked, pick, expected) => {
    vi.stubEnv('VITE_DEVAI_OFFICIAL_APPS_ENABLED', 'true');
    sessionStorage.clear();
    if (marked)
      sessionStorage.setItem(
        'omai.disconnect.google',
        JSON.stringify({ step: 'login', at: Math.floor(Date.now() / 1000), clientId: marked }),
      );
    try {
      mocks.disconnectReady = true;
      mocks.view.mockResolvedValue(ok({ kind: 'terms', ageRequired: false }));
      mocks.start.mockReturnValue({ kind: 'navigating' });
      await open('terms_confirm');
      const button = screen.getByRole('button', { name: 'AI 연결 끊기' });
      if (pick) {
        expect(button).toBeDisabled();
        fireEvent.click(screen.getByRole('radio', { name: pick }));
      }
      await press('AI 연결 끊기');
      expect(mocks.start.mock.lastCall?.[2]).toBe(expected);
    } finally {
      vi.stubEnv('VITE_DEVAI_OFFICIAL_APPS_ENABLED', '');
      sessionStorage.clear();
    }
  });

  it('저장 접근이 막히면 연결 끊기를 시작하지 않고 두 문장으로 알린다', async () => {
    mocks.disconnectReady = true;
    mocks.view.mockResolvedValue(ok({ kind: 'terms', ageRequired: false }));
    await open('terms_confirm');
    const access = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    try {
      await press('AI 연결 끊기');
      expect(mocks.start).not.toHaveBeenCalled();
      expect(screen.getByRole('alert')).toHaveTextContent('브라우저에 값을 저장하지 못해');
      expect(screen.getByRole('alert')).not.toHaveTextContent('Claude에서만');
    } finally {
      access.mockRestore();
    }
  });

  it('Google 표시는 저장되고 해제 키 저장만 실패하면 안내하고, 표시를 지운 뒤 다시 누를 수 있다', async () => {
    sessionStorage.clear();
    mocks.disconnectReady = true;
    mocks.view.mockResolvedValue(ok({ kind: 'terms', ageRequired: false }));
    // 시작 함수는 실제처럼 해제 키를 저장소에 쓴 뒤 이동한다.
    mocks.start.mockImplementation(
      (deps: { store: { setItem: (k: string, v: string) => void } }) => {
        deps.store.setItem('omai.disconnect.session', '{"disconnectKey":"k"}');
        return { kind: 'navigating' };
      },
    );
    await open('terms_confirm');
    const realSetItem = Storage.prototype.setItem;
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (key === 'omai.disconnect.session') {
        throw new DOMException('full', 'QuotaExceededError');
      }
      return realSetItem.call(this, key, value);
    });
    try {
      await press('AI 연결 끊기');
      expect(mocks.start).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert')).toHaveTextContent('브라우저에 값을 저장하지 못해');
      // 남은 Google 표시는 지운다. 다음 시도와 이메일 해제를 잘못 이끌지 않게 한다.
      expect(sessionStorage.getItem('omai.disconnect.google')).toBeNull();
    } finally {
      setItem.mockRestore();
    }
    await press('AI 연결 끊기');
    expect(mocks.start).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('저장이 정상이면 표시를 남기고 기존처럼 연결 끊기를 시작한다', async () => {
    sessionStorage.clear();
    mocks.disconnectReady = true;
    mocks.view.mockResolvedValue(ok({ kind: 'terms', ageRequired: false }));
    mocks.start.mockReturnValue({ kind: 'navigating' });
    await open('terms_confirm');
    await press('AI 연결 끊기');
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('omai.disconnect.google')).toMatch(/"step":"terms"/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('연결 끊기를 시작하지 못하면 알리고 다시 누를 수 있게 한다', async () => {
    mocks.disconnectReady = true;
    mocks.view.mockResolvedValue(ok({ kind: 'terms', ageRequired: false }));
    mocks.start.mockReturnValue({ kind: 'unavailable' });
    await open('terms_confirm');
    await press('AI 연결 끊기');
    expect(screen.getByRole('alert')).toHaveTextContent('연결 끊기를 시작하지 못했어요');
    await press('AI 연결 끊기');
    expect(mocks.start).toHaveBeenCalledTimes(2);
  });
});
