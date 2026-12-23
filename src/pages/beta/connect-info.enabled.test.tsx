// 연결 정보가 채워진 빌드에서 안내 문구가 서로 어긋나지 않는지, 가입을 닫은 빌드와 연 빌드로 나눠 검사한다.
import { render, screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { MemoryRouter } from 'react-router';

vi.mock('@/lib/beta-api/connection-info', () => ({
  MCP_CONNECTION_INFO: { serverUrl: 'https://mcp.example.test/mcp', clientId: 'client-1' },
}));

afterEach(() => {
  vi.doUnmock('@/constants/signup-open');
  vi.resetModules();
});

const setSignup = (open: boolean) => {
  vi.resetModules();
  vi.doMock('@/constants/signup-open', () => ({ SIGNUP_OPEN: open }));
};
const show = (Page: ComponentType) =>
  render(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  ).container.textContent ?? '';
const connect = async () => show((await import('@/pages/beta/ConnectPage')).ConnectPage);

describe('connect page with connection info', () => {
  it.each([false, true])(
    'has no approval condition or not-yet-open copy (sign-up %s)',
    async (open) => {
      setSignup(open);
      const text = await connect();
      expect(text).not.toMatch(/운영자 승인|운영자가 승인|승인된 계정|승인 대기/);
      expect(screen.getByRole('button', { name: '클라이언트 ID 복사' })).toBeEnabled();
      expect(text).not.toMatch(/V0\.1 출시 예정|로그인 연결이 열린 뒤 가능해요/);
      expect(text).not.toMatch(/출시했|출시됐|검증 완료/);
      for (const client of ['Claude Code', 'Codex', 'ChatGPT 웹']) {
        expect(screen.getByRole('row', { name: `${client} 준비 중` })).toBeVisible();
      }
      expect(text).toContain('Claude Code·Codex·ChatGPT는 준비 중이에요.');
    },
  );

  it.each([
    ['connect', 1],
    ['guide', 2],
  ] as const)('puts each value inside the step that uses it (%s)', async (page, first) => {
    setSignup(true);
    if (page === 'connect') await connect();
    else show((await import('@/pages/beta/GuidePage')).GuidePage);
    const list = screen.getByRole('button', { name: '서버 주소 복사' }).closest('ol')!;
    const steps = Array.from(list.children);
    expect(steps[first]).toHaveTextContent('https://mcp.example.test/mcp');
    expect(steps[first + 1]).toHaveTextContent('client-1');
    expect(document.body.textContent!.match(/client-1/g)).toHaveLength(1);
  });

  it('stays unverified while sign-up is closed', async () => {
    setSignup(false);
    const text = await connect();
    expect(text).toContain('연결 정보 공개 · 연결은 확인 중');
    expect(text).toContain('아직 연결을 확인하는 단계예요.');
    expect(text).toContain('아직 검증하지 않았어요');
    expect(text).not.toContain('Claude 웹 연결 사용 가능');
    expect(screen.getByRole('row', { name: /^Claude 웹 문서상 가능 · 미검증/ })).toBeVisible();
    expect(screen.getByRole('row', { name: /^Claude 연결 확인 안 됨/ })).toBeVisible();
  });

  it('says only Claude web can be used once sign-up is open', async () => {
    setSignup(true);
    const text = await connect();
    expect(text).toContain('Claude 웹 연결 사용 가능');
    expect(text).not.toMatch(/검증하지 않았어요|미검증|확인 안 됨|확인 중|확인하는 단계/);
    expect(screen.getByRole('row', { name: /^Claude 웹 사용 가능/ })).toBeVisible();
    expect(screen.getByRole('row', { name: /^Claude 연결 사용 가능/ })).toBeVisible();
  });

  it.each([
    [false, 'preparing'],
    [true, 'available'],
  ] as const)('sets the single feature status (sign-up %s → %s)', async (open, status) => {
    setSignup(open);
    const { V01_FEATURE_AVAILABILITY, V01_FEATURE_COPY } = await import('@/constants/availability');
    expect(V01_FEATURE_AVAILABILITY).toBe(status);
    const guide = show((await import('@/pages/beta/GuidePage')).GuidePage);
    for (const copy of Object.values(V01_FEATURE_COPY[status])) expect(guide).toContain(copy);
  });
});
