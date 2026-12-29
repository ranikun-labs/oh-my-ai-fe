// RPL-446: 로그인과 Claude 연결만 여는 빌드. 가입으로 가는 길과 가입 요청이 없고 나머지는 그대로인지 시험한다. 모든 값은 합성이다.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';

async function app(env: Record<string, string>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const { AppRouter } = await import('@/app/AppRouter');
  return (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRouter />
      </MemoryRouter>,
    );
}
const LOGIN_ONLY = { VITE_BETA_API_ORIGIN: APPROVED_BETA_API_ORIGIN };
const signupLinks = () =>
  Array.from(document.querySelectorAll('a')).filter((a) =>
    a.getAttribute('href')?.startsWith('/beta/signup'),
  );

describe('가입 스위치', () => {
  const fetchSpy = vi.fn();
  beforeEach(() => {
    fetchSpy.mockReset();
    vi.stubGlobal('fetch', fetchSpy);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it.each([
    ['true', APPROVED_BETA_API_ORIGIN, true],
    ['true', '', false],
    ['true', 'https://other.example.test', false],
    ['TRUE', APPROVED_BETA_API_ORIGIN, false],
    [' true', APPROVED_BETA_API_ORIGIN, false],
    ['1', APPROVED_BETA_API_ORIGIN, false],
    ['', APPROVED_BETA_API_ORIGIN, false],
  ])('스위치 %j, 주소 %j이면 열림은 %s이다', async (flag, origin, open) => {
    vi.resetModules();
    vi.stubEnv('VITE_DEVAI_SIGNUP_OPEN', flag);
    vi.stubEnv('VITE_BETA_API_ORIGIN', origin);
    expect((await import('@/constants/signup-open')).SIGNUP_OPEN).toBe(open);
  });

  it('로그인만 연 빌드의 어떤 화면에도 가입 링크와 누를 수 없는 가입 버튼이 없다', async () => {
    const open = await app(LOGIN_ONLY);
    for (const path of ['/', '/guide', '/connect', '/beta/signup', '/beta/verify-email']) {
      open(path);
      expect(signupLinks(), path).toHaveLength(0);
      expect(screen.queryByRole('button', { name: /가입/ }), path).toBeNull();
      expect(screen.getAllByRole('link', { name: '로그인' }).length, path).toBeGreaterThan(0);
      cleanup();
    }
    open('/login');
    expect(screen.queryByRole('link', { name: '회원가입' })).toBeNull();
    expect(screen.getAllByText('가입 준비 중')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: '로그인' })).toBeNull();
    cleanup();
    open('/connect');
    expect(
      screen.getByText('가입은 준비 중이에요. 지금은 이미 만든 계정으로만 로그인할 수 있어요.'),
    ).toBeVisible();
    expect(document.body.textContent).not.toMatch(
      /가입과 로그인은 준비 중|가입과 로그인은 지금 할 수/,
    );
  });

  it('가입 화면은 입력칸 없이 준비 중을 알리고 아무 요청도 보내지 않는다', async () => {
    const open = await app(LOGIN_ONLY);
    open('/beta/signup');
    expect(screen.getByText(/가입은 준비 중이에요/)).toBeVisible();
    expect(document.querySelector('main form, main input, main button')).toBeNull();
    const { devAiAuth } = await import('@/lib/devai-auth');
    expect(
      await devAiAuth.signup({
        loginId: 'synthetic01',
        email: 'a@example.test',
        password: 'p',
        ageConfirmed: true,
        termsAgreed: true,
        termsVersion: '1.0',
        privacyNoticeVersion: '1.0',
      }),
    ).toEqual({ kind: 'unavailable' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('이미 가입한 사람은 이메일 인증과 로그인을 계속 쓸 수 있다', async () => {
    const open = await app(LOGIN_ONLY);
    open('/beta/verify-email');
    expect(screen.getByRole('button', { name: '인증하기' })).toBeEnabled();
    cleanup();
    open('/login');
    expect(screen.getByRole('button', { name: '로그인' })).toBeEnabled();
  });

  it('재발송이 거부되면 새로 보낼 수 없다고 알리고, 인증번호 입력은 계속 할 수 있다', async () => {
    fetchSpy.mockResolvedValue(new Response('{}', { status: 403 }));
    const open = await app(LOGIN_ONLY);
    open('/beta/verify-email');
    fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'synthetic01' } });
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    expect(await screen.findByText(/지금은 인증번호를 새로 보낼 수 없어요/)).toBeVisible();
    expect(screen.queryByText(/잠시 뒤 다시 시도|접수했어요/)).toBeNull();
    expect(screen.getByRole('button', { name: '인증하기' })).toBeEnabled();
  });

  // 가입과 로그인의 상태 문장은 언제나 하나만 보인다.
  it.each([
    [{}, '가입과 로그인은 준비 중이에요.', false],
    [LOGIN_ONLY, '가입은 준비 중이에요. 지금은 이미 만든 계정으로만 로그인할 수 있어요.', false],
    [{ ...LOGIN_ONLY, VITE_DEVAI_SIGNUP_OPEN: 'true' }, '아직 계정이 없다면 회원가입', true],
  ])('연결 화면 %#: %s', async (env, sentence, signupOpen) => {
    const open = await app(env);
    open('/connect');
    const top = document.querySelector('.look-top')!.textContent!;
    expect(top).toContain(sentence);
    expect(top.match(/가입과 로그인은 준비 중|가입은 준비 중|아직 계정이 없다면/g)).toHaveLength(1);
    expect(
      document.querySelector('#availability')!.textContent!.includes('지금 할 수 있어요'),
    ).toBe(signupOpen);
  });

  // 이메일 가입은 따로 켜는 변수가 없다(RPL-673). 예전 변수가 false로 남아 있어도 같은 화면이 나온다.
  it.each([
    {} as Record<string, string>,
    { VITE_DEVAI_EMAIL_SIGNUP_ENABLED: 'false' } as Record<string, string>,
  ])('스위치를 켜면 이메일로만 가입하는 화면과 입구가 열린다 %j', async (extra) => {
    const open = await app({ ...LOGIN_ONLY, VITE_DEVAI_SIGNUP_OPEN: 'true', ...extra });
    open('/beta/signup');
    expect(screen.getByRole('button', { name: '가입하기' })).toBeEnabled();
    expect(screen.getByLabelText('이메일')).toBeVisible();
    expect(screen.queryByLabelText('아이디')).toBeNull();
    cleanup();
    open('/');
    expect(signupLinks()).toHaveLength(2);
  });
});

describe('연결 해제 스위치', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('기본은 꺼짐이고, 시작 버튼 대신 지금 할 수 있는 방법과 한계를 알린다', async () => {
    const open = await app(LOGIN_ONLY);
    open('/connect');
    const section = document.querySelector<HTMLElement>('#disconnect')!;
    expect(section.querySelector('button')).toBeNull();
    expect(
      section.querySelector('a[href="https://claude.ai/customize/connectors"]'),
    ).not.toBeNull();
    expect(section).toHaveTextContent('support@ranikunlabs.com');
    expect(section).toHaveTextContent('권한이 바로 없어지지는 않아요');
    expect(section).toHaveTextContent(
      'Dev AI 권한을 직접 끊는 기능은 준비 중이에요. Claude에서 제거해도 Dev AI에 허용한 권한이 바로 없어지지는 않아요. 궁금한 점은 support@ranikunlabs.com으로 문의해 주세요.',
    );
    expect(section).not.toHaveTextContent('두 곳에서 따로 끊어요');
    // 문의하면 운영자가 끊어 준다고 약속하지 않는다.
    expect(section.textContent).not.toMatch(/즉시|버튼|요청해 주세요|이용 자격/);
    expect(section).toHaveTextContent('다시 쓰려면 로그인 연결이 열린 뒤 Dev AI를 다시 등록해요.');
  });

  it.each([
    ['true', 1],
    ['TRUE', 0],
  ])('스위치 %j이면 시작 버튼은 %i개다', async (flag, count) => {
    const open = await app({ VITE_DEVAI_DISCONNECT_ENABLED: flag });
    open('/connect');
    expect(screen.queryAllByRole('button', { name: '연결 해제 시작' })).toHaveLength(count);
  });
});
