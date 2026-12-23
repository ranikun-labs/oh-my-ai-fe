import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import MarkdownText from './MarkdownText';

const show = (source: string) => render(<MarkdownText source={source} />).container;

describe('MarkdownText shows common Markdown', () => {
  it('shows headings below the document title, inline styles and rules', () => {
    const box = show('# 하나\n## 둘\n###### 여섯\n\n**굵게** *기울임* ~~취소~~ `코드`\n\n---');
    expect(screen.getByRole('heading', { level: 2, name: '하나' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 3, name: '둘' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 4, name: '여섯' })).toBeVisible();
    expect(box.querySelector('h1')).toBeNull();
    expect(box.querySelector('strong')).toHaveTextContent('굵게');
    expect(box.querySelector('em')).toHaveTextContent('기울임');
    expect(box.querySelector('s')).toHaveTextContent('취소');
    expect(box.querySelector('p code')).toHaveTextContent('코드');
    expect(box.querySelectorAll('hr')).toHaveLength(1);
  });

  it('shows nested lists and keeps the start number', () => {
    const box = show('3. 셋\n4. 넷\n   - 안쪽\n     - 더 안쪽');
    expect(box.querySelector('ol')).toHaveAttribute('start', '3');
    expect(box.querySelector('ol > li > ul > li > ul > li')).toHaveTextContent('더 안쪽');
  });

  it('shows read-only tasks', () => {
    show('- [x] 끝냄\n- [ ] **남음**\n- [y] 그냥 글');
    const [done, left, ...rest] = screen.getAllByRole('checkbox');
    expect(rest).toEqual([]);
    expect(done).toBeChecked();
    expect(left).not.toBeChecked();
    expect(done).toBeDisabled();
    expect(done.closest('li')).toHaveTextContent(/^끝냄$/);
    expect(screen.getByText('[y] 그냥 글')).toBeVisible();
  });

  it('shows a table that scrolls on its own', () => {
    show('| 이름 | 값 |\n| :-- | --: |\n| 가 | 1 |');
    const area = screen.getByRole('region', { name: '표' });
    expect(area).toHaveAttribute('tabindex', '0');
    expect(within(area).getByRole('columnheader', { name: '이름' })).toBeVisible();
    expect(within(area).getByRole('cell', { name: '1' })).toHaveStyle({ textAlign: 'right' });
  });

  it('shows quotes and code blocks without reading what is inside the code', () => {
    const box = show('> 인용\n> 둘째 줄\n\n```html\n<b>x</b>\n# 그대로\n```');
    expect(box.querySelector('blockquote p br')).not.toBeNull();
    expect(box.querySelector('pre code')?.textContent).toBe('<b>x</b>\n# 그대로');
  });

  it('starts a new line at every line separator', () => {
    show('# 하나\r\n# 둘\r# 셋\u2028# 넷\u2029# 다섯');
    expect(screen.getAllByRole('heading').map((item) => item.textContent)).toEqual([
      '하나',
      '둘',
      '셋',
      '넷',
      '다섯',
    ]);
  });
});

describe('MarkdownText does not trust saved text', () => {
  const attacks = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)><a xlink:href="javascript:alert(1)">x</a></svg>',
    '<iframe src="https://example.com"></iframe>',
    '<a href="javascript:alert(1)" onclick="alert(1)">x</a>',
    '<style>body{display:none}</style><form action=x><input name=a></form>',
    '<!-- 주석 --><![CDATA[x]]><?php x ?>',
    '![x](https://example.com/a.png)',
    '![x](https://example.com/a.svg "제목")',
    '![x](data:image/svg+xml;base64,PHN2Zz4=)',
    '![x](javascript:alert(1))',
    '[![x](https://example.com/a.png)](javascript:alert(1))',
    '| <img src=x onerror=alert(1)> |\n| - |\n| <script>1</script> |',
    '- [ ] <img src=x onerror=alert(1)>',
    '```"><img src=x onerror=alert(1)>\nx\n```',
  ];
  it.each(attacks)('keeps %j as harmless text', (source) => {
    const box = show(source);
    const allowed = /^(DIV|P|BR|A|UL|LI|INPUT|TABLE|THEAD|TBODY|TR|TH|TD|PRE|CODE)$/;
    for (const element of box.querySelectorAll('*')) {
      expect(element.tagName).toMatch(allowed);
      for (const { name } of element.attributes) expect(name).not.toMatch(/^on|^src|^srcset/);
    }
    for (const input of box.querySelectorAll('input')) expect(input.type).toBe('checkbox');
    expect(box.querySelectorAll('a')).toHaveLength(0);
  });

  it.each([
    '[a](javascript:alert(1))',
    '[a](JaVaScRiPt:alert)',
    '[a](&#106;avascript:alert)',
    '[a](java%0ascript:alert)',
    '[a](\u0001javascript:alert)',
    '[a](data:text/html,x)',
    '[a](vbscript:x)',
    '[a](file:///etc/passwd)',
    '[a](blob:https://example.com/x)',
    '[a](//example.com)',
    '[a](/login)',
    '[a](#beta-main)',
    '<javascript:alert(1)>',
    '[a][b]\n\n[b]: javascript:alert(1)',
  ])('does not open %j', (source) => {
    show(source);
    expect(screen.queryAllByRole('link')).toEqual([]);
  });

  it('opens only web and mail links, and does not tell the other site where it came from', () => {
    show('[웹](https://example.com/x) <http://example.com/> [메일](mailto:a@example.com)');
    const [web, plain, mail] = screen.getAllByRole('link');
    expect(web).toHaveAttribute('href', 'https://example.com/x');
    expect(web).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    expect(web).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(web).toHaveAttribute('target', '_blank');
    expect(plain).toHaveAttribute('href', 'http://example.com/');
    expect(mail).toHaveAttribute('href', 'mailto:a@example.com');
    expect(mail).not.toHaveAttribute('target');
  });

  it('shows a picture as its description and address', () => {
    expect(show('![고양이](https://example.com/a.png)')).toHaveTextContent(
      '(그림: 고양이, https://example.com/a.png)',
    );
  });
});

describe('MarkdownText survives large and hostile text', () => {
  const size = 100_000;
  const fill = (unit: string) => unit.repeat(Math.floor(size / unit.length));
  it.each([
    ['brackets', fill('[')],
    ['open links', fill('[a](')],
    ['nested images', `${'!['.repeat(16_000)}a${'](x)'.repeat(16_000)}`],
    ['quotes', fill('>')],
    ['emphasis', fill('*a_ ')],
    ['unclosed bold', fill('**a ')],
    ['backticks', fill('`a``')],
    ['tags', fill('<a ')],
    ['references', `[a]: https://example.com\n\n${fill('[a]')}`],
    ['wide table', `|${'a|'.repeat(20_000)}\n|${'-|'.repeat(20_000)}\n${'a\n'.repeat(10_000)}`],
    ['list items', fill('- a\n')],
    ['spaces', `# ${' '.repeat(size)}가\u2028나`],
    ['ordinary text', fill('## 제목\n\n가나다라 **마바** 사아자차카타파하 가나다라마바사.\n\n')],
  ])('shows 100,000 characters of %s without hanging', (_, source) => {
    const started = performance.now();
    const box = show(source);
    expect(box.textContent).not.toBe('');
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('never drops text that is nested too deeply', () => {
    for (const depth of [10, 46, 47, 48, 49, 50, 51, 60, 200]) {
      const { container, unmount } = render(
        <MarkdownText source={`${'> '.repeat(depth)}끝까지 보여요`} />,
      );
      expect(container).toHaveTextContent('끝까지 보여요');
      unmount();
      const list = Array.from({ length: depth }, (_, i) => `${'  '.repeat(i)}- 항목${i}`);
      const nested = render(<MarkdownText source={list.join('\n')} />);
      expect(nested.container).toHaveTextContent(`항목${depth - 1}`);
      nested.unmount();
    }
  });

  it('shows the source when the text is too complex', () => {
    const error = vi.spyOn(console, 'error');
    expect(show(fill('- a\n'))).toHaveTextContent('글이 복잡해서 원문 그대로 보여 줘요.');
    expect(error).not.toHaveBeenCalled();
  });
});
