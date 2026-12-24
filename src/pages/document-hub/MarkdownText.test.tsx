import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MarkdownText } from './MarkdownText';

describe('MarkdownText', () => {
  it('shows headings, lists, bold and code as elements', () => {
    const { container } = render(
      <MarkdownText
        source={'# 제목\n- **굵게**\n- `코드`\n\n3. 셋\n4. 넷\n\n```\n<b>x</b>\n# 그대로\n```'}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: '제목' })).toBeVisible();
    expect(container.querySelector('li strong')).toHaveTextContent('굵게');
    expect(container.querySelector('ol')).toHaveAttribute('start', '3');
    expect(container.querySelector('pre')).toHaveTextContent('<b>x</b> # 그대로');
  });

  it('never turns saved text into HTML, images or unsafe links', () => {
    const source = [
      '<img src=x onerror=alert(1)><script>alert(1)</script>',
      '![그림](https://example.com/a.png)',
      '[a](javascript:alert(1)) [b](JaVaScRiPt:alert) [c](data:text/html,x) [d](//example.com) [e](/login)',
      '[안전](https://example.com/x)',
    ].join('\n\n');
    const { container } = render(<MarkdownText source={source} />);
    expect(container.querySelectorAll('img, script, iframe, style, object')).toHaveLength(0);
    expect(container).toHaveTextContent('<img src=x onerror=alert(1)>');
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://example.com/x');
    expect(links[0]).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it.each(['# ', '- ', '1. '])('stays fast on %j with 100,000 spaces and U+2028', (mark) => {
    const started = performance.now();
    render(<MarkdownText source={`${mark}${' '.repeat(100_000)}가\u2028나`} />);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('starts a new line at every line separator', () => {
    render(<MarkdownText source={'# 하나\r\n# 둘\r# 셋\u2028# 넷\u2029# 다섯'} />);
    expect(screen.getAllByRole('heading').map((item) => item.textContent)).toEqual([
      '하나',
      '둘',
      '셋',
      '넷',
      '다섯',
    ]);
  });

  it('stays fast on a long hostile line', () => {
    const started = performance.now();
    render(<MarkdownText source={'['.repeat(100_000) + '\n' + '**a'.repeat(30_000)} />);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
