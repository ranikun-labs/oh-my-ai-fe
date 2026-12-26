import { render, screen, within } from '@testing-library/react';
import MarkdownIt from 'markdown-it';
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
    // 브라우저는 //가 없는 주소를 지금 사이트 안 주소로 연다.
    '[a](https:/login)',
    '[a](https:login)',
    '[a](HTTPS:/login)',
    '[a](https:\\\\login)',
    '<https:login>',
    '[a](https://)',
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

  it('opens exactly the address that was checked', () => {
    show('[a](HTTPS://Example.com/a/../b) [b](https:///example.com/c) [c](https://예시.com)');
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual([
      'https://example.com/b',
      'https://example.com/c',
      expect.stringMatching(/^https:\/\/xn--[a-z0-9-]+\.com\/$/),
    ]);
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

  // 분석한 뒤에 원문으로 돌리면 이미 늦으므로, 분석을 시작하지 않는지 확인한다.
  // markdown-it 15.1.0은 그림 안에 그림과 대괄호가 겹치고 줄이 많으면 느리다(15.2.1에서 고침).
  it.each([
    ['closed', `${'!['.repeat(25)}${'['.repeat(24)}`, `${']'.repeat(24)}${'](x)'.repeat(25)}`],
    ['open', `${'!['.repeat(25)}${'['.repeat(24)}`, ''],
    ['hidden closers', '![`]`'.repeat(25), '](x)'.repeat(25)],
  ])('shows the source instead of parsing deeply nested pictures (%s)', (_, head, tail) => {
    const parse = vi.spyOn(MarkdownIt.prototype, 'parse');
    for (const line of ['\n', '\r', '\r\n', '\u2028']) {
      const { container, unmount } = render(
        <MarkdownText source={`${head}${`a${line}`.repeat(48_000)}${tail}`} />,
      );
      expect(container).toHaveTextContent('원문 그대로 보여 줘요');
      expect(parse).not.toHaveBeenCalled();
      unmount();
    }
    show('확인');
    expect(parse).toHaveBeenCalledOnce();
    parse.mockRestore();
  });

  // 가드를 통과할 만큼 작은데 분석이 무거운 글이다. 가드에 걸려 분석을 건너뛰면 이 시험은 의미가 없다.
  // markdown-it 15.1.0에서는 이 입력이 수백 ms 걸렸고, 15.2.1에서는 수십 ms다.
  it('shows deeply nested pictures and brackets within the time limit', () => {
    const source = `${'!['.repeat(10)}${'['.repeat(38)}${'a\n'.repeat(48_000)}${']'.repeat(38)}${'](https://example.com/a)'.repeat(10)}`;
    const started = performance.now();
    const box = show(source);
    // 가드에 걸려 원문만 보이면 시간 시험이 의미가 없으므로, 서식이 실제로 그려졌는지 확인한다.
    expect(box).not.toHaveTextContent('원문 그대로 보여 줘요');
    expect(box.textContent).toContain('(그림: ');
    expect(performance.now() - started).toBeLessThan(300);
  });

  // 울타리를 인용 안에 두면 markdown-it 분석이 줄 수의 제곱으로 느리다. 가드에 걸려 원문으로 보여야 한다.
  it('shows quoted code fences and references of 100,000 characters without hanging', () => {
    for (const unit of ['>````\n[a]: https://example.com\n', '>````\nabc\n', '>```\nabc\n>```\n']) {
      const started = performance.now();
      const box = show(fill(unit));
      expect(box).toHaveTextContent('글이 복잡해서 원문 그대로 보여 줘요.');
      expect(performance.now() - started).toBeLessThan(1000);
    }
  });

  // 울타리 대신 빈 줄로 나뉜 인용 코드는 가드에 걸리지 않고 서식으로 보여야 한다.
  it('still shows quoted code that is split by blank lines', () => {
    const box = show('> ```\n> a\n> ```\n\n'.repeat(2000));
    expect(box).not.toHaveTextContent('원문 그대로 보여 줘요');
    expect(box.querySelectorAll('blockquote pre')).toHaveLength(2000);
  });

  // 제목·목록·표·코드·참조 링크가 섞인 평범한 긴 글은 가드와 토큰 한도에 걸리면 안 된다.
  it('keeps an ordinary 100,000 character document formatted with dozens of references', () => {
    const refs = Array.from({ length: 40 }, (_, i) => `[참고 ${i}]: https://example.com/ref/${i}`);
    const section = (n: number) =>
      `## 제목 ${n}\n\n- 항목 [링크](https://example.com/a) **굵게**\n- 둘째 \`코드\`\n- 셋째 *기울임*\n\n` +
      `| 칸 | 값 |\n|---|---|\n| 1 | 2 |\n\n\`\`\`js\nconst a = 1;\n\`\`\`\n\n` +
      `${'가나다라 마바사 아자차카타파하 '.repeat(40)}[참고 ${n % 40}][].\n\n`;
    const body = Array.from({ length: 50 }, (_, n) => section(n)).join('');
    const source = `# 긴 글\n\n${body}${refs.join('\n')}\n`;
    expect(new TextEncoder().encode(source).length).toBeGreaterThan(90_000);
    const box = show(source);
    expect(box).not.toHaveTextContent('원문 그대로 보여 줘요');
    expect(box.querySelectorAll('h3')).toHaveLength(50);
    expect(box.querySelectorAll('table')).toHaveLength(50);
    expect(box.querySelectorAll('pre')).toHaveLength(50);
    expect(box.querySelectorAll('li')).toHaveLength(150);
    expect(box.querySelectorAll('a[href^="https://example.com/a"]')).toHaveLength(50);
  });

  it('still shows an ordinary document with many pictures', () => {
    const list = `- ![사진](https://example.com/${'a'.repeat(100)}.png)\n`.repeat(100);
    const box = show(`# 사진첩\n\n${list}\n${'가나다라 마바사.\n\n'.repeat(3000)}`);
    expect(box.querySelectorAll('li')).toHaveLength(100);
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
