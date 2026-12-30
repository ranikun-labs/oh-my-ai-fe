import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { devAiAuth } from '@/lib/devai-auth';
import { clearSignupMarker, readSignupMarker } from '@/lib/devai-auth/signup-marker';
import { EmailOnlySignupCodePage, EmailOnlySignupForm } from '@/pages/beta/EmailOnlySignupPage';
import { parseLegalCurrent, webSha256, type LegalCurrent } from '@/lib/legal-current';
import { loadLegalCurrent } from '@/lib/legal-current-state';

// 서버가 준 현재 버전 응답(RPL-393). 웹이 가진 버전과 맞아 가입이 열려 있는 상태다.
const LEGAL_CURRENT_OK = parseLegalCurrent({
  serverTime: '2026-12-30T08:00:00Z',
  terms: {
    version: '1.0',
    effectiveAt: '2026-01-01T00:00:00Z',
    sha256: webSha256('terms', '1.0') ?? '',
    reagree: false,
  },
  privacy: {
    version: '1.1',
    effectiveAt: '2026-01-01T00:00:00Z',
    sha256: webSha256('privacy', '1.1') ?? '',
  },
  upcoming: [],
}) as LegalCurrent;

const googleState = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/beta-api/google-login', async (original) => ({
  ...(await original<typeof import('@/lib/beta-api/google-login')>()),
  googleLoginAvailable: () => googleState.on,
}));

const MARKER = 'synthetic-marker-0123456789';
const EMAIL = 'person@example.test';

function renderAt(entries: Parameters<typeof MemoryRouter>[0]['initialEntries']) {
  return render(
    <MemoryRouter initialEntries={entries}>
      <Routes>
        <Route path="/beta/signup" element={<EmailOnlySignupForm />} />
        <Route path="/beta/signup/code" element={<EmailOnlySignupCodePage />} />
        <Route path="/login" element={<p>로그인 화면</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function fillForm(email = EMAIL) {
  fireEvent.change(screen.getByLabelText('이메일'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('비밀번호', { exact: true }), {
    target: { value: 'synthetic-pw-123' },
  });
  fireEvent.change(screen.getByLabelText('비밀번호 확인'), {
    target: { value: 'synthetic-pw-123' },
  });
  fireEvent.click(screen.getByRole('checkbox', { name: /만 14세 이상/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /이용약관/ }));
}

describe('이메일 가입 화면(RPL-673)', () => {
  let signup: ReturnType<typeof vi.spyOn>;
  let requestCode: ReturnType<typeof vi.spyOn>;
  let confirmCode: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    window.sessionStorage.clear();
    signup = vi.spyOn(devAiAuth, 'signupByEmail');
    requestCode = vi.spyOn(devAiAuth, 'requestSignupCode');
    confirmCode = vi.spyOn(devAiAuth, 'confirmSignupCode');
    vi.spyOn(devAiAuth, 'legalCurrent').mockResolvedValue({
      kind: 'ok',
      current: LEGAL_CURRENT_OK,
    });
    // 서버 버전 조회를 미리 끝내 둔다(화면은 끝난 결과를 첫 그림부터 쓴다).
    await loadLegalCurrent();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it('아이디 칸이 없고 이메일과 비밀번호, 동의만 묻는다', () => {
    renderAt(['/beta/signup']);
    expect(screen.queryByLabelText('아이디')).toBeNull();
    expect(screen.getByLabelText('이메일')).toHaveAttribute('type', 'email');
    expect(screen.getByRole('checkbox', { name: /만 14세 이상/ })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: /이용약관/ })).toBeVisible();
  });

  it('가입 요청에는 아이디가 없고, 성공하면 표식을 탭에 두고 인증번호를 한 번 요청한 뒤 코드 화면으로 간다', async () => {
    signup.mockResolvedValue({ kind: 'ok', signupMarker: MARKER });
    requestCode.mockResolvedValue({ kind: 'ok' });
    renderAt(['/beta/signup']);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(await screen.findByRole('heading', { name: '인증번호를 입력해 주세요' })).toBeVisible();
    const sent = signup.mock.calls[0][0] as Record<string, unknown>;
    expect(sent).not.toHaveProperty('loginId');
    expect(sent.email).toBe(EMAIL);
    expect(requestCode).toHaveBeenCalledTimes(1);
    expect(requestCode).toHaveBeenCalledWith(EMAIL, MARKER);
    expect(readSignupMarker()).toBe(MARKER);
    // 표식과 이메일은 주소에 남지 않는다.
    expect(window.location.href).not.toContain(MARKER);
    expect(window.location.href).not.toContain(EMAIL);
  });

  it('응답에 표식이 없으면 성공으로 보지 않고 가입을 완료하지 못했다고 알린다', async () => {
    signup.mockResolvedValue({ kind: 'error', reason: 'malformed' });
    renderAt(['/beta/signup']);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('가입을 완료하지 못했어요');
    expect(requestCode).not.toHaveBeenCalled();
    expect(readSignupMarker()).toBeNull();
    expect(screen.getByLabelText('이메일')).toHaveValue(EMAIL);
  });

  it('서버가 가입을 받지 않으면(503) 잠시 뒤 다시 하라고 알리고, 입력을 남겨 다시 보낼 수 있다', async () => {
    signup.mockResolvedValue({ kind: 'error', reason: 'temporarily_unavailable' });
    renderAt(['/beta/signup']);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '지금은 가입을 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요.',
    );
    // 입력이 틀렸다는 안내는 나오지 않고, 인증번호 화면으로 넘어가지 않는다.
    expect(screen.queryByText(/입력을 확인하고/)).toBeNull();
    expect(screen.getByRole('heading', { name: '계정 만들기' })).toBeVisible();
    expect(requestCode).not.toHaveBeenCalled();
    expect(readSignupMarker()).toBeNull();
    expect(screen.getByLabelText('이메일')).toHaveValue(EMAIL);
    expect(screen.getByRole('checkbox', { name: /이용약관/ })).toBeChecked();
    await waitFor(() => expect(screen.getByRole('button', { name: '가입하기' })).toBeEnabled());
  });

  it('표식을 저장하지 못하면 인증으로 넘어가지 않는다', async () => {
    signup.mockResolvedValue({ kind: 'ok', signupMarker: MARKER });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    renderAt(['/beta/signup']);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('가입을 완료하지 못했어요');
    expect(requestCode).not.toHaveBeenCalled();
  });

  it('표식이 이 탭에 없으면 입력칸 없이 가입을 시작한 창에서 이어 달라고 안내하고, 다시 가입하게 한다', () => {
    renderAt(['/beta/signup/code']);
    expect(
      screen.getByText('가입을 시작한 창에서 이어서 해 주세요. 창을 닫았다면 다시 가입해 주세요.'),
    ).toBeVisible();
    expect(screen.queryByLabelText('인증번호 6자리')).toBeNull();
    expect(screen.getByRole('link', { name: '다시 가입하기' })).toHaveAttribute(
      'href',
      '/beta/signup',
    );
  });

  it('인증번호가 맞으면 표식을 지우고 끝났다고 알린다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    confirmCode.mockResolvedValue({ kind: 'ok' });
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    expect(await screen.findByRole('heading', { name: '이메일 인증이 끝났어요' })).toBeVisible();
    expect(confirmCode).toHaveBeenCalledWith({
      email: EMAIL,
      signupMarker: MARKER,
      code: '123456',
    });
    expect(readSignupMarker()).toBeNull();
  });

  it('인증번호가 틀리거나 만료되면 같은 안내를 보이고 표식은 남긴다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    confirmCode.mockResolvedValue({ kind: 'error', reason: 'invalid_input' });
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '인증번호가 맞지 않거나 더 이상 쓸 수 없어요',
    );
    expect(readSignupMarker()).toBe(MARKER);
  });

  it('인증번호 칸이 잘못되면 칸에 오류를 연결하고 서버에 보내지 않는다', () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    const input = screen.getByLabelText('인증번호 6자리');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'signup-code-error');
    expect(input).toHaveFocus();
    expect(confirmCode).not.toHaveBeenCalled();
    clearSignupMarker();
  });
});

describe('이메일 가입 화면 보강(RPL-673 2차)', () => {
  beforeEach(async () => {
    googleState.on = false;
    window.sessionStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it('인증번호 화면에 스팸함 안내와 로그인 링크가 항상 보이고, 가입 여부는 말하지 않는다', () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    expect(screen.getByText(/메일이 오지 않나요\? 스팸함을 확인해 주세요/)).toBeVisible();
    expect(screen.getByRole('link', { name: '로그인' })).toHaveAttribute('href', '/login');
    expect(document.body.textContent).not.toMatch(/이미 가입된|가입되어 있|계정이 있/);
  });

  it('다시 받기가 먼저이고 여러 번 안 되면 다시 가입하라고 안내한다', () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    expect(
      screen.getByText(
        /맞지 않거나 시간이 지났다면 .인증번호 다시 받기.를 눌러 주세요\. 여러 번 해도/,
      ),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: '다시 가입' })).toHaveAttribute('href', '/beta/signup');
  });

  it('인증번호 오류는 입력 칸과 aria로 이어지고 버튼 위에 있다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    vi.spyOn(devAiAuth, 'confirmSignupCode').mockResolvedValue({
      kind: 'error',
      reason: 'invalid_input',
    });
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    const alert = await screen.findByText(/인증번호가 맞지 않거나 더 이상 쓸 수 없어요/);
    expect(alert.id).toBe('signup-code-message');
    const input = screen.getByLabelText('인증번호 6자리');
    expect(input.getAttribute('aria-describedby')).toContain('signup-code-message');
    const button = screen.getByRole('button', { name: '인증 확인하기' });
    expect(alert.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('인증을 마치면 옛 인증 화면과 같이 Claude 연결 링크와 로그인 화면 링크를 준다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    vi.spyOn(devAiAuth, 'confirmSignupCode').mockResolvedValue({ kind: 'ok' });
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    expect(await screen.findByRole('link', { name: 'Claude에 연결하기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.connect,
    );
    expect(screen.getByRole('link', { name: '로그인 화면으로' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.login,
    );
  });

  it('가입 화면에 Google 가입 버튼과 같은 안내가 나온다', () => {
    googleState.on = true;
    renderAt(['/beta/signup']);
    expect(
      screen.getByText('Google로 가입하면 비밀번호 입력과 이메일 인증이 필요 없어요.'),
    ).toBeVisible();
    expect(screen.getByText('또는 이메일로 가입')).toBeVisible();
  });

  it('아이디로 가입한 사람은 옛 인증 화면으로 안내된다', () => {
    renderAt(['/beta/signup']);
    expect(screen.getByRole('link', { name: '이메일 인증하기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.emailVerification,
    );
    expect(screen.getByText('아이디로 가입하고 이메일 인증을 못 마쳤나요?')).toBeVisible();
  });
});

describe('이메일 가입 화면 검수 수정(RPL-673 3차)', () => {
  const LIVE = 'omai.devai.signupMarker';
  beforeEach(async () => {
    googleState.on = false;
    window.sessionStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it('인증번호 화면은 입력한 이메일을 별도 줄에 보여 준다', () => {
    window.sessionStorage.setItem(LIVE, MARKER);
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    expect(screen.getByText(`입력한 이메일: ${EMAIL}`)).toBeVisible();
  });

  it('다시 가입 링크는 살아 있는 표식을 지우지 않고, 이어서 하기 버튼을 보인다', () => {
    window.sessionStorage.setItem(LIVE, MARKER);
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    fireEvent.click(screen.getByRole('link', { name: '다시 가입' }));
    expect(screen.getByLabelText('이메일', { exact: true })).toHaveValue(EMAIL);
    expect(screen.getByRole('link', { name: '인증번호 입력 이어서 하기' })).toBeVisible();
    expect(readSignupMarker()).toBe(MARKER);
    expect(document.body.textContent).not.toMatch(/이미 가입 중|이미 가입된|가입되어 있/);
  });

  it('진행 중인 표식이 있으면 가입하기를 한 번 더 눌러야 새 가입이 가고, 처음에는 표식을 덮지 않는다', async () => {
    window.sessionStorage.setItem(LIVE, MARKER);
    const signup = vi
      .spyOn(devAiAuth, 'signupByEmail')
      .mockResolvedValue({ kind: 'ok', signupMarker: 'synthetic-marker-new-0123456789' });
    vi.spyOn(devAiAuth, 'requestSignupCode').mockResolvedValue({ kind: 'ok' });
    renderAt(['/beta/signup']);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(signup).not.toHaveBeenCalled();
    expect(readSignupMarker()).toBe(MARKER);
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(await screen.findByRole('heading', { name: '인증번호를 입력해 주세요' })).toBeVisible();
    expect(signup).toHaveBeenCalledTimes(1);
    expect(readSignupMarker()).toBe('synthetic-marker-new-0123456789');
  });

  it('서버 오류·네트워크 오류는 번호 오류가 아니라 잠시 뒤 다시 시도 안내다', async () => {
    window.sessionStorage.setItem(LIVE, MARKER);
    vi.spyOn(devAiAuth, 'confirmSignupCode').mockResolvedValue({
      kind: 'error',
      reason: 'temporarily_unavailable',
    } as never);
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    expect(
      await screen.findByText('지금은 처리할 수 없어요. 잠시 뒤 다시 시도해 주세요.'),
    ).toBeVisible();
    expect(screen.queryByText(/더 이상 쓸 수 없어요/)).toBeNull();
  });

  it('인증을 마친 뒤 새로고침해도(state done) 완료 화면이 유지된다', () => {
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, done: true } }]);
    expect(screen.getByRole('heading', { name: '이메일 인증이 끝났어요' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Claude에 연결하기' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.connect,
    );
  });

  it('코드 화면과 완료 화면은 제목으로 초점을 옮긴다', () => {
    window.sessionStorage.setItem(LIVE, MARKER);
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    expect(document.getElementById('signup-code-title')).toHaveFocus();
  });

  it('인증번호 재요청 접수는 오류 상자가 아니라 안내이고, 확인되지 않은 시간·횟수를 말하지 않는다', async () => {
    window.sessionStorage.setItem(LIVE, MARKER);
    vi.spyOn(devAiAuth, 'requestSignupCode').mockResolvedValue({ kind: 'ok' });
    renderAt([{ pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } }]);
    fireEvent.click(screen.getByRole('button', { name: '인증번호 다시 받기' }));
    const note = await screen.findByText(/인증번호 요청을 접수했어요/);
    expect(note).toHaveAttribute('role', 'status');
    expect(note.textContent).not.toMatch(/\d+\s*(분|초|번)/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('약관이 바뀌면 기존 약관 변경 안내를 쓴다', async () => {
    vi.spyOn(devAiAuth, 'signupByEmail').mockResolvedValue({
      kind: 'error',
      reason: 'terms_changed',
    } as never);
    renderAt(['/beta/signup']);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: '가입하기' }));
    expect(await screen.findByText('약관이나 개인정보 처리방침이 바뀌었습니다')).toBeVisible();
  });
});

describe('첫 인증번호 요청이 요청 과다(429)로 막힌 경우', () => {
  it('서버가 준 대기 시간을 분 단위로 알려 준다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    renderAt([
      {
        pathname: '/beta/signup/code',
        state: { email: EMAIL, sent: false, sendLimited: true, retryAfter: 120 },
      },
    ]);
    expect(await screen.findByText(/약 2분 뒤 다시 시도해 주세요/)).toBeVisible();
    expect(screen.queryByText('인증번호를 보내지 못했어요. 다시 받기를 눌러 주세요.')).toBeNull();
  });

  it('대기 시간이 없으면 "잠시 뒤 다시" 문장으로 안내한다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    renderAt([
      { pathname: '/beta/signup/code', state: { email: EMAIL, sent: false, sendLimited: true } },
    ]);
    expect(await screen.findByText(/잠시 뒤 다시 시도해 주세요/)).toBeVisible();
  });
});

describe('이어서 하기: 이메일 없이 온 경우', () => {
  const TYPED = 'typed@example.test';
  let requestCode: ReturnType<typeof vi.spyOn>;
  let confirmCode: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    requestCode = vi.spyOn(devAiAuth, 'requestSignupCode');
    confirmCode = vi.spyOn(devAiAuth, 'confirmSignupCode');
    vi.spyOn(devAiAuth, 'legalCurrent').mockResolvedValue({
      kind: 'ok',
      current: LEGAL_CURRENT_OK,
    });
    // 서버 버전 조회를 미리 끝내 둔다(화면은 끝난 결과를 첫 그림부터 쓴다).
    await loadLegalCurrent();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('표식이 있으면 이메일 없이 와도 이어서 하기 버튼이 보인다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    renderAt(['/beta/signup']);
    expect(await screen.findByRole('link', { name: '인증번호 입력 이어서 하기' })).toHaveAttribute(
      'href',
      '/beta/signup/code',
    );
  });

  it('표식이 없으면 이어서 하기 버튼이 없다', () => {
    renderAt(['/beta/signup']);
    expect(screen.queryByRole('link', { name: '인증번호 입력 이어서 하기' })).toBeNull();
  });

  it('이메일을 다시 입력하면 그 이메일로 인증번호를 확인한다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    confirmCode.mockResolvedValue({ kind: 'error', reason: 'invalid_input' });
    renderAt(['/beta/signup/code']);
    fireEvent.change(await screen.findByLabelText('이메일', { exact: true }), {
      target: { value: TYPED },
    });
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(await screen.findByText(`입력한 이메일: ${TYPED}`)).toBeVisible();
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    await screen.findByText(/맞지 않거나 시간이 지났다면/);
    expect(confirmCode).toHaveBeenCalledWith({
      email: TYPED,
      signupMarker: MARKER,
      code: '123456',
    });
  });

  it('다시 받기도 입력한 이메일로 요청한다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    requestCode.mockResolvedValue({ kind: 'ok' });
    renderAt(['/beta/signup/code']);
    fireEvent.change(await screen.findByLabelText('이메일', { exact: true }), {
      target: { value: TYPED },
    });
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    fireEvent.click(await screen.findByRole('button', { name: '인증번호 다시 받기' }));
    await waitFor(() => expect(requestCode).toHaveBeenCalledWith(TYPED, MARKER));
  });

  it('새로고침하면 입력한 이메일은 남지 않고, 저장소에도 쓰지 않는다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    const first = renderAt(['/beta/signup/code']);
    fireEvent.change(await screen.findByLabelText('이메일', { exact: true }), {
      target: { value: TYPED },
    });
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(await screen.findByText(`입력한 이메일: ${TYPED}`)).toBeVisible();
    const stored =
      JSON.stringify({ ...window.sessionStorage }) + JSON.stringify({ ...window.localStorage });
    expect(stored.includes(TYPED)).toBe(false);
    first.unmount();
    renderAt(['/beta/signup/code']);
    expect(await screen.findByLabelText('이메일', { exact: true })).toHaveValue('');
  });
});

// 화면 이동 상태(history.state)를 DOM으로 옮겨 시험한다. 이메일이 실제로 넘어갔는지 확인하는 용도다.
function LocationProbe() {
  const location = useLocation();
  return <pre data-testid="probe">{JSON.stringify(location.state ?? null)}</pre>;
}

function renderWithProbe(
  path: string,
  entries?: Parameters<typeof MemoryRouter>[0]['initialEntries'],
) {
  return render(
    <MemoryRouter initialEntries={entries ?? [path]}>
      <Routes>
        <Route
          path="/beta/signup"
          element={
            <>
              <EmailOnlySignupForm />
              <LocationProbe />
            </>
          }
        />
        <Route
          path="/beta/signup/code"
          element={
            <>
              <EmailOnlySignupCodePage />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('이어서 하기 뒤 수정 네 가지', () => {
  const TYPED = 'typed@example.test';

  beforeEach(async () => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('이메일 바꾸기로 이메일 입력 화면에 돌아가고, 다시 가입 이동에는 다시 입력한 이메일을 넘기지 않는다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    renderWithProbe('/beta/signup/code', ['/beta/signup/code']);
    fireEvent.change(await screen.findByLabelText('이메일', { exact: true }), {
      target: { value: TYPED },
    });
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(await screen.findByText(`입력한 이메일: ${TYPED}`)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '이메일 바꾸기' }));
    expect(await screen.findByLabelText('이메일', { exact: true })).toHaveValue('');
    // 다시 입력 화면에서 다시 가입으로 가면 이메일이 넘어가지 않는다.
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    fireEvent.change(screen.getByLabelText('이메일', { exact: true }), {
      target: { value: TYPED },
    });
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(await screen.findByText(`입력한 이메일: ${TYPED}`)).toBeVisible();
    fireEvent.click(screen.getByRole('link', { name: '다시 가입' }));
    expect(await screen.findByTestId('probe')).toHaveTextContent('null');
  });

  it('이메일 형식이 틀리면 초점이 이메일 칸으로 간다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    renderWithProbe('/beta/signup/code', ['/beta/signup/code']);
    fireEvent.click(await screen.findByRole('button', { name: '계속하기' }));
    expect(screen.getByLabelText('이메일', { exact: true })).toHaveFocus();
  });

  it('인증 완료 뒤 화면 이동 상태에는 완료 표시만 있고 이메일이 없다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    const confirm = vi.spyOn(devAiAuth, 'confirmSignupCode').mockResolvedValue({ kind: 'ok' });
    renderWithProbe('/beta/signup/code', [
      { pathname: '/beta/signup/code', state: { email: EMAIL, sent: true } },
    ]);
    fireEvent.change(screen.getByLabelText('인증번호 6자리'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    expect(await screen.findByRole('heading', { name: '이메일 인증이 끝났어요' })).toBeVisible();
    expect(confirm).toHaveBeenCalled();
    expect(JSON.parse(screen.getByTestId('probe').textContent ?? 'null')).toEqual({ done: true });
  });

  it('계속하기를 두 번 눌러도 다음 화면의 확인 버튼이 요청을 보내지 않는다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    const confirm = vi.spyOn(devAiAuth, 'confirmSignupCode');
    renderWithProbe('/beta/signup/code', ['/beta/signup/code']);
    fireEvent.change(await screen.findByLabelText('이메일', { exact: true }), {
      target: { value: TYPED },
    });
    const button = screen.getByRole('button', { name: '계속하기' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText(`입력한 이메일: ${TYPED}`)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('이메일 바꾸기는 앞선 번호와 오류를 지운다', () => {
  it('확인이 실패한 뒤 이메일을 바꾸면 번호와 오류 안내가 남지 않는다', async () => {
    window.sessionStorage.setItem('omai.devai.signupMarker', MARKER);
    const confirm = vi
      .spyOn(devAiAuth, 'confirmSignupCode')
      .mockResolvedValue({ kind: 'error', reason: 'invalid_input' });
    renderWithProbe('/beta/signup/code', ['/beta/signup/code']);
    fireEvent.change(await screen.findByLabelText('이메일', { exact: true }), {
      target: { value: 'first@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    fireEvent.change(await screen.findByLabelText('인증번호 6자리'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: '인증 확인하기' }));
    expect(await screen.findByText(/인증번호가 맞지 않거나 더 이상 쓸 수 없어요/)).toBeVisible();
    expect(document.getElementById('signup-code-message')).not.toBeNull();
    expect(confirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '이메일 바꾸기' }));
    fireEvent.change(await screen.findByLabelText('이메일', { exact: true }), {
      target: { value: 'second@example.test' },
    });
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    expect(await screen.findByText('입력한 이메일: second@example.test')).toBeVisible();
    expect(screen.getByLabelText('인증번호 6자리')).toHaveValue('');
    expect(document.getElementById('signup-code-message')).toBeNull();
  });
});
