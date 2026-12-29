// RPL-626: 가입 화면의 개인정보 안내와 필수 확인란. 모든 값은 합성 데이터다.
// 가입이 열린 빌드를 시험한다. 닫힌 빌드는 constants/signup-switch.test.tsx에 있다.
vi.mock('@/constants/signup-open', () => ({ SIGNUP_OPEN: true }));

const mocks = vi.hoisted(() => ({ signup: vi.fn(), requestVerification: vi.fn() }));

vi.mock('@/lib/devai-auth', () => ({
  devAiAuth: {
    isAvailable: () => true,
    signup: mocks.signup,
    requestEmailVerification: mocks.requestVerification,
  },
}));

vi.mock('@/constants/legal-owner-fields', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/constants/legal-owner-fields')>()),
  EMAIL_PRIVACY_EFFECTIVE_DATE: null,
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { legalDisplayText } from '@/constants/legal-document';
import { SIGNUP_CONFIRMATIONS, SIGNUP_NOTICE } from '@/constants/signup-notice';
import { EmailSignupPage } from '@/pages/beta/EmailSignupPage';

const PASSWORD = 'synthetic-pw-123';

function setup() {
  render(
    <MemoryRouter initialEntries={['/beta/signup']}>
      <Routes>
        <Route path="/beta/signup" element={<EmailSignupPage />} />
        <Route path="/beta/verify-email" element={<p>verify-screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
const age = () => screen.getByRole('checkbox', { name: '(필수) 만 14세 이상이에요.' });
const terms = () => screen.getByRole('checkbox', { name: '(필수) 이용약관을 읽었고 동의해요.' });
const submit = () => fireEvent.click(screen.getByRole('button', { name: '가입하기' }));

function fillFields() {
  const values = {
    아이디: 'synthetic01',
    이메일: 'synthetic01@example.test',
    비밀번호: PASSWORD,
    '비밀번호 확인': PASSWORD,
  };
  for (const [label, value] of Object.entries(values))
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  mocks.signup.mockReset().mockResolvedValue({ kind: 'ok' });
  mocks.requestVerification.mockReset().mockResolvedValue({ kind: 'ok' });
});

describe('가입 화면: 안내와 필수 확인', () => {
  it('제출 버튼 앞에 안내와 해제된 확인란 2개가 있고 처리방침에는 확인란이 없다', () => {
    setup();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toEqual([age(), terms()]);
    for (const box of boxes) {
      expect(box).not.toBeChecked();
      expect(box).toBeRequired();
    }
    const title = screen.getByRole('heading', { level: 2, name: SIGNUP_NOTICE.title });
    const button = screen.getByRole('button', { name: '가입하기' });
    for (const [before, after] of [
      [title, age()],
      [terms(), button],
    ])
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const item of SIGNUP_NOTICE.items)
      expect(screen.getByText(legalDisplayText(item.text))).toBeVisible();
  });

  it('처리방침과 이용약관은 입력이 사라지지 않게 새 탭으로 연다', () => {
    setup();
    for (const [name, href] of [
      [SIGNUP_NOTICE.privacyLink, '/privacy'],
      ['이용약관', '/terms'],
    ]) {
      const link = screen.getByRole('link', { name });
      expect(link).toHaveAttribute('href', href);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAccessibleDescription('새 탭에서 열려요.');
    }
  });

  it.each([
    ['둘 다 해제', false, false],
    ['연령만 체크', true, false],
    ['약관만 체크', false, true],
  ])('%s이면 요청하지 않고 처음 빠진 확인란으로 초점을 옮긴다', (_name, checkAge, checkTerms) => {
    setup();
    fillFields();
    if (checkAge) fireEvent.click(age());
    if (checkTerms) fireEvent.click(terms());
    submit();
    expect(mocks.signup).not.toHaveBeenCalled();
    expect(checkAge ? terms() : age()).toHaveFocus();
    expect(screen.queryByText(SIGNUP_CONFIRMATIONS.age.error) === null).toBe(checkAge);
    expect(screen.queryByText(SIGNUP_CONFIRMATIONS.terms.error) === null).toBe(checkTerms);
    if (!checkAge) {
      expect(age()).toHaveAttribute('aria-invalid', 'true');
      expect(age()).toHaveAccessibleDescription(SIGNUP_CONFIRMATIONS.age.error);
    }
    if (!checkTerms) {
      expect(terms()).toHaveAttribute('aria-invalid', 'true');
      expect(terms()).toHaveAccessibleDescription(SIGNUP_CONFIRMATIONS.terms.error);
    }
  });

  it('입력 칸이 틀리면 확인란보다 앞에 있는 그 칸으로 초점을 옮긴다', () => {
    setup();
    submit();
    expect(screen.getByLabelText('아이디')).toHaveFocus();
    fillFields();
    fireEvent.change(screen.getByLabelText('비밀번호 확인'), { target: { value: 'different-1' } });
    submit();
    expect(screen.getByLabelText('비밀번호 확인')).toHaveFocus();
  });

  it('첫 제출 전에는 오류가 없고, 제출 뒤에는 도움말 자리에 오류 하나만 보인다', () => {
    setup();
    for (const label of ['아이디', '이메일', '비밀번호', '비밀번호 확인'])
      fireEvent.blur(screen.getByLabelText(label));
    fireEvent.change(screen.getByLabelText('아이디'), { target: { value: 'a' } });
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
    expect(document.querySelector('[aria-invalid]')).toBeNull();
    submit();
    for (const id of ['login-id', 'email', 'password']) {
      expect(document.getElementById(`signup-${id}-hint`)).toBeNull();
      expect(document.getElementById(`signup-${id}-error`)).toBeVisible();
    }
    expect(screen.getAllByText(/4~32자로 입력해 주세요/)).toHaveLength(1);
  });

  it('둘 다 체크하면 입력 3개와 확인 2개, 약관 버전만 보내고, 그 값을 저장소·주소에 남기지 않는다', async () => {
    localStorage.clear();
    sessionStorage.clear();
    const url = window.location.href;
    setup();
    fillFields();
    submit();
    fireEvent.click(age());
    fireEvent.click(terms());
    expect(screen.queryByText(SIGNUP_CONFIRMATIONS.age.error)).toBeNull();
    submit();
    await waitFor(() => expect(screen.getByText('verify-screen')).toBeVisible());
    expect(mocks.signup.mock.calls).toEqual([
      [
        {
          loginId: 'synthetic01',
          email: 'synthetic01@example.test',
          password: PASSWORD,
          ageConfirmed: true,
          termsAgreed: true,
          termsVersion: '1.0',
          privacyNoticeVersion: '1.0',
        },
      ],
    ]);
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(window.location.href).toBe(url);
  });
});
