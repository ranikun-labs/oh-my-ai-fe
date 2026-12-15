import headersText from '../../public/_headers?raw';

// 정적 호스팅 설정 파일을 고정한다. 배포 후 실제 응답 헤더 검증은 NOT_RUN이다(별도 확인 항목).
const nonEmptyLines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

describe('static hosting config', () => {
  // SPA fallback은 wrangler.jsonc의 assets.not_found_handling이 맡는다. _redirects의 "/* /index.html 200"은
  // Workers Static Assets가 자산 요청에도 적용할 수 있어 두지 않는다(근거: docs/deploy/cloudflare.md).
  it('does not ship a _redirects file', () => {
    const publicFiles = Object.keys(import.meta.glob('../../public/*'));
    expect(publicFiles.filter((file) => file.endsWith('/_redirects'))).toEqual([]);
    expect(publicFiles).toContain('../../public/_headers');
  });

  it('sets the fixed security headers on every path', () => {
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
    });
  });

  it('does not define a Content-Security-Policy yet', () => {
    expect(headersText).not.toMatch(/Content-Security-Policy/i);
  });
});
