// 연결 해제만 열린 상태를 가짜 설정으로 만든다. 실제 빌드에서는 constants/service-open.test.tsx처럼 모두 함께 열리거나 닫힌다.
vi.mock('@/lib/beta-api/disconnect-handoff', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-handoff')>();
  return { ...actual, DISCONNECT_CONFIG: { ...actual.DISCONNECT_CONFIG, enabled: true } };
});

// 인증 스위치는 꺼짐으로 고정한다(꺼짐 경로의 3개 값 진입, 기존 보관소, 준비 중 문구). 켜짐 경로는 devai-auth-flow.enabled.test.tsx·consent-entry.scope.test.ts가 따로 시험한다.
vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));

// 해제 시작 클릭이 실제 이동(최상위 이동)을 어느 주소로 요청하는지만 본다. jsdom은 이동하지 않는다.
const assign = vi.hoisted(() => vi.fn());
vi.mock('@/lib/beta-api/disconnect-browser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/beta-api/disconnect-browser')>();
  return {
    ...actual,
    flowDeps: () => ({ ...actual.flowDeps(), assign }),
    startFlowDeps: () => ({ ...actual.startFlowDeps(), assign }),
  };
});

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

describe('beta landing readiness states', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('shows login as disabled with a preparing label and no fake sign-in', () => {
    renderAt('/');
    const login = screen.getByRole('button', { name: /로그인/ });
    expect(login).toBeDisabled();
    expect(within(login).getByText('준비 중')).toBeVisible();
    expect(screen.queryByRole('link', { name: '로그인' })).toBeNull();
  });

  it('sends the old apply address to the sign-up page while the feature is off', () => {
    renderAt('/beta');
    expect(screen.getByRole('heading', { level: 1, name: '계정 만들기' })).toBeVisible();
    expect(screen.queryAllByRole('button', { name: '가입 준비 중' })).toHaveLength(0);
    expect(screen.queryByLabelText('이름')).toBeNull();
    expect(screen.queryByRole('button', { name: '신청 준비 중' })).toBeNull();
  });

  it('never shows the received message while the apply API is not live', () => {
    renderAt('/beta/result');
    expect(
      screen.getByRole('heading', { name: '신청 결과를 이 화면에서 확인할 수 없어요' }),
    ).toBeVisible();
    expect(screen.queryByText('접수되었습니다')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(
      '접수가 닫혔다는 뜻이 아니라, 이 화면에서 결과를 보여 줄 수 없다는 뜻이에요',
    );
    expect(screen.queryByText(/잠시 후 다시 시도/)).toBeNull();
    expect(screen.getByText(/이메일 인증을 마친 뒤 로그인해요/)).toBeVisible();
    expect(
      screen.getByText(/로그인한 계정으로 Claude에 커스텀 커넥터를 등록하고 허용해요/),
    ).toBeVisible();
  });

  it('keeps invite acceptance disabled and explains the single use and the sign-up step', () => {
    renderAt('/invite');
    expect(screen.getByRole('heading', { name: '초대 링크 확인' })).toBeVisible();
    expect(screen.getByRole('button', { name: '초대 수락 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/초대가 1회 사용돼요/)).toBeVisible();
    expect(screen.getByText(/가입·로그인 화면으로 이어져요/)).toBeVisible();
    expect(screen.getByRole('link', { name: '로그인 화면으로 이동' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('shows only the valid or invalid states, with the invalid copy and inquiry guidance', () => {
    renderAt('/invite');
    expect(screen.getByText('링크를 쓸 수 없습니다.')).toBeVisible();
    expect(screen.getByText(/문의 채널/)).toBeVisible();
    expect(screen.queryByText(/만료됨|이미 사용됨|재발급/)).toBeNull();
  });

  it('sets a no-referrer policy only while the invite screen is mounted', () => {
    const { unmount } = renderAt('/invite');
    expect(document.head.querySelector('meta[name="referrer"]')).toHaveAttribute(
      'content',
      'no-referrer',
    );
    unmount();
    expect(document.head.querySelector('meta[name="referrer"]')).toBeNull();
  });

  it('clears the token from the address bar on entry and never renders it', () => {
    window.history.replaceState(null, '', '/invite#t=secret-token-value');
    const spy = vi.spyOn(window.history, 'replaceState');
    renderAt('/invite');
    expect(spy).toHaveBeenCalledWith(null, '', '/invite');
    expect(screen.queryByText(/secret-token-value/)).toBeNull();
    spy.mockRestore();
  });

  it('does not read or store a token from the removed /invite/:token path', () => {
    renderAt('/invite/xyz');
    expect(window.sessionStorage.length).toBe(0);
    expect(window.sessionStorage.getItem('omai.beta.inviteToken')).toBeNull();
    expect(screen.queryByRole('heading', { name: '초대 링크 확인' })).toBeNull();
    // 제품 Not Found 문구로 바뀌었다(Starter 문구 제거). 토큰 미저장 검사는 그대로 둔다.
    expect(screen.getByText('페이지를 찾을 수 없어요')).toBeVisible();
  });

  it('shows login as preparing when no account service URL is configured', () => {
    renderAt('/login');
    expect(screen.getByRole('button', { name: '로그인 준비 중' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /계정 서비스로 계속/ })).toBeNull();
  });

  it('redirects the old /status address to the availability section of /connect', () => {
    renderAt('/status');
    expect(screen.getByRole('heading', { name: '평소 쓰는 AI에 연결해요' })).toBeVisible();
    expect(document.getElementById('availability')).not.toBeNull();
    const section = document.querySelector<HTMLElement>('section#availability')!;
    expect(within(section).getByRole('row', { name: /^Claude 웹 / })).toBeVisible();
    expect(within(section).getByText(/실시간 상태가 아니에요/)).toBeVisible();
  });

  it.each(['clients', 'availability', 'disconnect'])(
    'scrolls to the section an address with #%s points to',
    (hash) => {
      const seen: string[] = [];
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function () {
        seen.push(this.id);
      };
      try {
        renderAt(`/connect#${hash}`);
      } finally {
        Element.prototype.scrollIntoView = original;
      }
      // 합쳐지기 전의 주소도 같은 표가 있는 곳으로 간다.
      expect(new Set(seen)).toEqual(new Set([hash === 'clients' ? 'availability' : hash]));
    },
  );

  it('redirects the old /oauth/disconnect address to the disconnect section of /connect', () => {
    renderAt('/oauth/disconnect');
    expect(screen.getByRole('heading', { name: '평소 쓰는 AI에 연결해요' })).toBeVisible();
    expect(document.getElementById('disconnect')).not.toBeNull();
    const start = screen.getByRole('button', { name: '연결 해제 시작' });
    expect(start).toBeEnabled();
    assign.mockClear();
    fireEvent.click(start);
    // ①은 OAuth 호스트의 /disconnect/start 로 최상위 이동 한 번만 한다. 서버 준비 확인(wake)은 거치지 않는다.
    expect(assign).toHaveBeenCalledTimes(1);
    const target = new URL(assign.mock.calls[0][0] as string);
    expect(target.origin).toBe('https://oauth.devai.ranikunlabs.com');
    expect(target.pathname).toBe('/disconnect/start');
    expect(target.searchParams.get('clientId')).toBe('devai-claude');
    expect(target.searchParams.get('disconnectKey')).toMatch(/^[0-9a-f]{64}$/);
    expect(screen.getByText(/다시 연결이 필요해요/)).toBeVisible();
  });

  it('describes the home use cases as being prepared until the connection is verified', () => {
    const { container } = renderAt('/');
    const moments = container.querySelector<HTMLElement>(
      'section[aria-labelledby="moments-title"]',
    );
    expect(moments).not.toBeNull();
    expect(moments!.querySelector('h2')).toHaveTextContent('준비하고 있습니다');
    expect(moments!.textContent).not.toMatch(/연결돼요|사용할 수 있어요|사용 가능|제공해요\./);
  });

  it('keeps the invite state unknown and the token in session storage after a hash link', () => {
    window.history.replaceState(null, '', '/invite#t=hash-token-9');
    const spy = vi.spyOn(window.history, 'replaceState');
    renderAt('/invite');
    expect(spy).toHaveBeenCalledWith(null, '', '/invite');
    expect(window.sessionStorage.getItem('omai.beta.inviteToken')).toBe('hash-token-9');
    expect(screen.queryByText('링크를 쓸 수 없습니다.')).toBeNull();
    expect(screen.getByRole('button', { name: '초대 수락 · 준비 중' })).toBeDisabled();
    spy.mockRestore();
  });

  it('shows the blocked guidance when the hash token cannot be stored', () => {
    window.history.replaceState(null, '', '/invite#t=r03-token');
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    renderAt('/invite');
    spy.mockRestore();
    expect(screen.getByText('이 링크는 이 탭에서 열 수 없어요.')).toBeVisible();
    expect(screen.getByText('새 탭에서 다시 열어 주세요.')).toBeVisible();
  });

  it('re-reads the stored token after a refresh instead of marking the link invalid', () => {
    window.sessionStorage.setItem('omai.beta.inviteToken', 'stored-token-7');
    renderAt('/invite');
    expect(screen.queryByText('링크를 쓸 수 없습니다.')).toBeNull();
    expect(window.sessionStorage.getItem('omai.beta.inviteToken')).toBe('stored-token-7');
  });

  it('keeps consent and disconnect actions disabled with server-preparing guidance', () => {
    const { unmount } = renderAt('/oauth/consent');
    expect(screen.getByRole('button', { name: '허용하기 · 준비 중' })).toBeDisabled();
    expect(screen.getByText(/아직 연결 준비 중이에요/)).toBeVisible();
    unmount();
    renderAt('/oauth/disconnect');
    expect(screen.getByRole('button', { name: '연결 해제 시작' })).toBeEnabled();
    expect(screen.getByText(/다시 연결이 필요해요/)).toBeVisible();
  });

  it('lists client support statuses exactly as the Beta contract states them', () => {
    renderAt('/connect');
    const table = screen.getAllByRole('table')[0];
    expect(
      within(table).getByRole('row', { name: /Claude 웹 문서상 가능 · 미검증/ }),
    ).toBeVisible();
    expect(within(table).getByRole('row', { name: /Claude Code 준비 중/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /Codex 준비 중/ })).toBeVisible();
    expect(within(table).getByRole('row', { name: /ChatGPT 웹 준비 중/ })).toBeVisible();
    expect(within(table).getAllByText(/문서상 가능/)).toHaveLength(1);
    expect(screen.getByText(/서버 주소를 직접 등록해도 지금은 연결되지/)).toBeVisible();
    expect(screen.getByText(/Your own OAuth client/)).toBeVisible();
    expect(screen.getAllByText(/잠시 뒤 다시 시도해 주세요/)[0]).toBeVisible();
    expect(document.body.textContent).not.toMatch(/2분|깨어나|고급 설정/);
    // 아직 없는 주소를 있는 것처럼 보이지 않는다. 연결 화면은 문장으로, 가이드는 막힌 버튼으로 알린다.
    expect(document.querySelector('#add')).toHaveTextContent('연결 정보를 준비하고 있어요.');
    expect(document.querySelector('#add button, #add code')).toBeNull();
    // 연결 요청 없이 허용 화면을 열면 오류 안내만 나온다. 이 화면에서는 그곳으로 보내지 않는다.
    expect(document.querySelector('a[href="/oauth/consent"]')).toBeNull();
    expect(screen.getByText(/Dev AI 도구를 Claude에서 연결해요/)).toBeVisible();
    // 연결 화면의 문구를 바꿔도 가이드의 문장은 그대로다.
    cleanup();
    renderAt('/guide');
    expect(screen.getByText('준비 중', { selector: 'code' })).toBeVisible();
    expect(screen.getByRole('button', { name: '주소 복사 · 준비 중' })).toBeDisabled();
    expect(
      screen.getByText('추가(Add)한 뒤 연결(Connect)을 누르고, Dev AI에 로그인해 권한을 허용해요.'),
    ).toBeVisible();
  });

  it('goes from registering to allowing to the first request on one screen, with reference below', () => {
    const { container } = renderAt('/connect');
    const headings = screen.getAllByRole('heading', { level: 2 }).map((el) => el.textContent);
    expect(headings).toEqual([
      '1단계 Claude에 등록해요',
      '2단계 로그인하고 허용해요',
      '3단계 첫 질문을 보내요',
      '연결이 안 될 때',
      '지원하는 AI',
      '연결 해제',
    ]);
    // 목차의 모든 항목이 같은 화면의 구역으로 간다.
    const toc = Array.from(container.querySelectorAll('nav[aria-label="연결 안내 목차"] a'), (a) =>
      a.getAttribute('href')!.slice(1),
    );
    expect(toc).toEqual(['add', 'allow', 'ask', 'trouble', 'availability', 'disconnect']);
    for (const id of toc) expect(container.querySelector(`section#${id}`)).not.toBeNull();
    const allow = container.querySelector('section#allow')!;
    // 연결을 누르다 가입한 사람은 등록을 이미 마쳤다.
    // 다시 등록하지 않게 등록 순서보다 먼저, 한 번만 알린다.
    const registered = '이미 등록했다면 Claude에서 연결(Connect)을 다시 눌러요.';
    const steps = container.querySelector('#add ol')!;
    expect(steps.previousElementSibling).toHaveTextContent(registered);
    expect(container.textContent!.split(registered)).toHaveLength(2);
    expect(allow).toHaveTextContent('등록만으로는 연결이 끝나지 않아요.');
    expect(allow).toHaveTextContent('요청 앱과 허용 범위를 확인한 뒤 허용해요.');
    expect(allow).toHaveTextContent('로그인한 뒤 10분 안에 허용해야 해요.');
    const ask = container.querySelector('section#ask')!;
    // 아직 쓸 수 없는 빌드에서는 예시가 지금 되는 것처럼 보이지 않게 한다.
    expect(ask).toHaveTextContent('아래 기능은 아직 쓸 수 없어요.');
    expect(ask).toHaveTextContent('Dev AI 도구가 한 번 호출되면 연결이 끝난 것으로 봐요.');
    const trouble = container.querySelector('section#trouble')!;
    expect(trouble).toHaveTextContent('서버가 잠시 응답하지 않아요');
    expect(trouble).toHaveTextContent('다시 연결이 필요해요');
    expect(container.textContent).not.toMatch(/문서 찾기|연결 해제: 더 이상/);
  });

  it('copies the first request, which the home page also shows, and reports a failure honestly', async () => {
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    try {
      const { container } = renderAt('/connect');
      const requests = Array.from(container.querySelectorAll('#ask .beta-req')).map(
        (el) => el.textContent!,
      );
      expect(requests).toHaveLength(3);
      // 알림에 문장이 들어 있어 두 번째 복사도 알림이 바뀐다.
      for (const text of requests.slice(0, 2)) {
        fireEvent.click(screen.getByRole('button', { name: `“${text}” 복사` }));
        expect(
          await screen.findByText(
            `“${text}” 문장을 복사했어요. Dev AI를 연결한 Claude의 새 대화에 붙여 넣어 보내 주세요.`,
          ),
        ).toBeVisible();
        expect(writeText).toHaveBeenLastCalledWith(text);
        // 방금 누른 버튼 하나만 글자가 바뀐다.
        const done = screen.getAllByText('복사됨');
        expect(done).toHaveLength(1);
        expect(done[0]).toHaveAccessibleName(`“${text}” 복사`);
      }
      fireEvent.click(screen.getByRole('button', { name: `“${requests[2]}” 복사` }));
      const failed = await screen.findByText(/^복사가 안 됐어요/);
      expect(failed).toBeVisible();
      expect(failed).toHaveClass('look-warn');
      cleanup();
      const home = renderAt('/').container.textContent;
      for (const text of requests) expect(home).toContain(`“${text}”`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('separates removing the connection in Claude from revoking Dev AI permission', () => {
    const { container } = renderAt('/connect');
    const section = container.querySelector<HTMLElement>('section#disconnect');
    expect(section).not.toBeNull();
    const terms = Array.from(section!.querySelectorAll('dt')).map((dt) => dt.textContent);
    expect(terms).toEqual(['Claude에서 제거', 'Dev AI 권한 폐기']);
    // 한쪽만 끊고 끝났다고 여기지 않게, 두 방법보다 먼저 한 번만 알린다.
    const both = '두 곳에서 따로 끊어요. Claude에서 제거해도 Dev AI에 허용한 권한은 남아요.';
    expect(section!.querySelector('dl')!.previousElementSibling).toHaveTextContent(both);
    expect(section!.textContent!.split('Claude에서 제거해도')).toHaveLength(2);
    // 시작 버튼과 실패했을 때의 뜻이 권한 폐기 아래에 함께 있다. 평소 안내는 경고처럼 보이지 않는다.
    const revoke = section!.querySelectorAll('dd')[1];
    expect(revoke).toHaveTextContent('Dev AI 서버에서 허용한 권한을 폐기해요.');
    expect(
      within(revoke as HTMLElement).getByRole('button', { name: '연결 해제 시작' }),
    ).toBeEnabled();
    expect(revoke).toHaveTextContent(
      '버튼을 누른 뒤 오류가 나오면 해제가 끝난 것이 아니에요. 허용한 권한이 그대로 남아 있어요.',
    );
    expect(container.querySelector('#add ol')).toHaveTextContent(
      '서버 주소와 클라이언트 ID를 둘 다 넣어야 연결돼요.',
    );
    expect(container.querySelector('.look-warn')).toBeNull();
    expect(section!.textContent).not.toMatch(/문서 찾기/);
  });

  it('never presents the guidance as a live connection state', () => {
    renderAt('/connect');
    expect(screen.getByText(/실제 연결 상태는 아직 확인할 수 없어요/)).toBeVisible();
    expect(screen.queryByText(/연결됨/)).toBeNull();
  });

  it('opens the in-product guide and never an external repository link', () => {
    renderAt('/');
    const guide = screen.getAllByRole('link', { name: /사용 가이드/ })[0];
    expect(guide).toHaveAttribute('href', '/guide');
    expect(document.body.innerHTML).not.toMatch(/github\.com|oh-my-ai|README/i);
  });
});
