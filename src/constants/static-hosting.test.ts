import headersText from '../../public/_headers?raw';
import redirectsText from '../../public/_redirects?raw';

// 정적 호스팅 설정 파일을 고정한다. 배포 후 실제 응답 헤더 검증은 NOT_RUN이다(별도 확인 항목).
const nonEmptyLines = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

describe('static hosting config', () => {
  it('keeps the SPA fallback as the single rule', () => {
    expect(nonEmptyLines(redirectsText)).toEqual(['/* /index.html 200']);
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
