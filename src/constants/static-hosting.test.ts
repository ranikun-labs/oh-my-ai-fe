import headersText from '../../public/_headers?raw';
import wranglerText from '../../wrangler.jsonc?raw';

// 정적 호스팅 설정 파일을 고정한다. 배포 후 실제 응답 헤더 검증은 NOT_RUN이다(docs/deploy/cloudflare.md 6장).
const nonEmptyLines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

// wrangler.jsonc를 파싱한다. 의존성을 늘리지 않으려고 줄 단위 주석과 끝 쉼표만 지운 뒤 JSON.parse한다.
// 이 파일에는 문자열 안의 // 나 쉼표가 없으므로 이 방식으로 충분하다.
export function parseWranglerJsonc(text: string): unknown {
  const withoutComments = text
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');
  return JSON.parse(withoutComments.replace(/,(\s*[}\]])/g, '$1'));
}

// 배포 설정 계약. 어긋난 항목의 목록을 돌려준다(빈 배열이면 통과).
export function wranglerContractErrors(config: unknown): string[] {
  const errors: string[] = [];
  if (typeof config !== 'object' || config === null) return ['config is not an object'];
  const c = config as Record<string, unknown>;
  const assets = (c.assets ?? {}) as Record<string, unknown>;
  if (c.name !== 'devai') errors.push('name must be devai');
  if (c.workers_dev !== false) errors.push('workers_dev must be false');
  if (c.preview_urls !== false) errors.push('preview_urls must be false');
  if (assets.directory !== './dist') errors.push('assets.directory must be ./dist');
  if (assets.not_found_handling !== 'single-page-application')
    errors.push('assets.not_found_handling must be single-page-application');
  if (assets.html_handling !== 'auto-trailing-slash')
    errors.push('assets.html_handling must be auto-trailing-slash');
  for (const key of ['main', 'routes', 'route', 'account_id', 'vars', 'secrets']) {
    if (key in c) errors.push(`${key} must not be set (Owner Gate)`);
  }
  if (/account_id|secret|custom_domain|pattern/i.test(JSON.stringify(c)))
    errors.push('config mentions an account, secret, domain, or pattern');
  return errors;
}

describe('static hosting config', () => {
  // SPA fallback은 wrangler.jsonc의 assets.not_found_handling이 맡는다. _redirects의 "/* /index.html 200"은
  // Workers Static Assets가 자산 요청에도 적용할 수 있어 두지 않는다(근거: docs/deploy/cloudflare.md).
  it('does not ship a _redirects file', () => {
    const publicFiles = Object.keys(import.meta.glob('../../public/*'));
    expect(publicFiles.filter((file) => file.endsWith('/_redirects'))).toEqual([]);
    expect(publicFiles).toContain('../../public/_headers');
  });

  it('sets the fixed security headers and a report-only CSP on every path', () => {
    const [first, ...rest] = nonEmptyLines(headersText);
    expect(first).toBe('/*');
    const headers = Object.fromEntries(
      rest.map((line) => {
        const [name, ...value] = line.split(': ');
        return [name, value.join(': ')];
      }),
    );
    expect(headers).toEqual({
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      // 막지 않고 위반만 보는 단계(RPL-633). 강제 CSP는 아직 없다. 자세한 값과 시험은 csp-report-only.test.ts.
      'Content-Security-Policy-Report-Only': expect.any(String),
    });
  });

  it('does not enforce a Content-Security-Policy yet', () => {
    expect(headersText).not.toMatch(/^\s*Content-Security-Policy:/im);
  });

  describe('wrangler.jsonc contract', () => {
    const config = parseWranglerJsonc(wranglerText);

    it('exists and satisfies the deploy contract', () => {
      expect(wranglerContractErrors(config)).toEqual([]);
    });

    it('has exactly the expected top-level and assets keys', () => {
      const c = config as Record<string, unknown>;
      expect(Object.keys(c).sort()).toEqual(
        ['name', 'compatibility_date', 'workers_dev', 'preview_urls', 'assets'].sort(),
      );
      expect(Object.keys(c.assets as object).sort()).toEqual(
        ['directory', 'not_found_handling', 'html_handling'].sort(),
      );
    });

    // 반례: 계약을 하나씩 어기면 검사가 실패해야 한다(검사가 항상 통과하는지 막는다).
    it.each([
      ['workers_dev true', (c: Record<string, unknown>) => (c.workers_dev = true), 'workers_dev'],
      [
        'preview_urls true',
        (c: Record<string, unknown>) => (c.preview_urls = true),
        'preview_urls',
      ],
      ['wrong name', (c: Record<string, unknown>) => (c.name = 'other'), 'name must be devai'],
      [
        'wrong directory',
        (c: Record<string, unknown>) => ((c.assets as Record<string, unknown>).directory = 'dist'),
        'assets.directory',
      ],
      [
        'no SPA fallback',
        (c: Record<string, unknown>) =>
          ((c.assets as Record<string, unknown>).not_found_handling = 'none'),
        'not_found_handling',
      ],
      [
        'html_handling changed',
        (c: Record<string, unknown>) =>
          ((c.assets as Record<string, unknown>).html_handling = 'none'),
        'html_handling',
      ],
      ['a Worker main added', (c: Record<string, unknown>) => (c.main = 'src/index.ts'), 'main'],
      [
        'routes added',
        (c: Record<string, unknown>) => (c.routes = [{ pattern: 'x.example/*' }]),
        'routes',
      ],
      ['account_id added', (c: Record<string, unknown>) => (c.account_id = 'abc'), 'account_id'],
    ])('fails when %s', (_label, mutate, expected) => {
      const mutated = structuredClone(config) as Record<string, unknown>;
      mutate(mutated);
      const errors = wranglerContractErrors(mutated);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.some((e) => e.includes(expected))).toBe(true);
    });
  });
});
