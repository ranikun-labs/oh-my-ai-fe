import MarkdownIt from 'markdown-it';
import { describe, expect, it, vi } from 'vitest';

import { BLOCK_RULES, MAX_WORK, parseMarkdown, parser } from './markdown-parser';

const SIZE = 100_000;
const fill = (unit: string) => unit.repeat(Math.floor(SIZE / unit.length));
const plain = () => {
  const md = new MarkdownIt({ html: false, linkify: false, maxNesting: 50 });
  md.validateLink = (url) => /^(https?:\/\/|mailto:)/i.test(url);
  return md;
};
function measure(source: string) {
  const used = { work: 0 };
  const started = performance.now();
  const tokens = parseMarkdown(source, used);
  return { tokens, work: used.work, ms: performance.now() - started };
}

describe('the work limit', () => {
  it.each([
    ['headings', fill('># a\nabc\n')],
    ['rules', fill('>---\nabc\n')],
    ['fences and short lines', '>```\na\n'.repeat(1999) + 'a\n'.repeat(41_000)],
    ['fences and quoted lines', '>```\na\n'.repeat(1500) + '>\n'.repeat(44_000)],
    ['indented code', fill('>     a\nabc\n')],
    ['fences in a list', fill('> - ```\nabc\n')],
    ['headings with short answers', fill('> ### Q1\nyes it is\n')],
    ['tables', fill('> | a | b |\n> |---|---|\n> | 1 | 2 |\n답변\n')],
  ])('stops long repeated quotes of %s', (_, source) => {
    const { tokens, work, ms } = measure(source);
    expect(tokens).toBeNull();
    // 넘는 순간 멈춘다. 한 번에 더하는 양은 많아야 글의 줄 수 x 2다.
    expect(work).toBeGreaterThan(MAX_WORK);
    expect(work).toBeLessThan(MAX_WORK + SIZE * 2);
    expect(ms).toBeLessThan(5000);
  });

  it.each([
    ['quoted headings with 30 character answers', fill(`> ## 질문 하나\n${'가'.repeat(30)}\n`)],
    ['1,001 quoted code blocks', '> ```\n> a\n> ```\n>\n'.repeat(1001)],
    [
      'a technical document with many fences',
      '## 설치\n\n설명입니다.\n\n```sh\npnpm install\n```\n\n> 참고\n>\n> ```js\n> const a = 1;\n> ```\n\n'.repeat(
        1200,
      ),
    ],
    ['ordinary text', fill(`## 제목\n\n${'가나다라 마바사. '.repeat(20)}\n\n- 하나\n- 둘\n\n`)],
  ])('keeps %s formatted', (_, source) => {
    const { tokens, work } = measure(source);
    expect(tokens).not.toBeNull();
    expect(work).toBeLessThan(MAX_WORK);
  });

  it('starts from zero for every text', () => {
    const first = measure('> # a\nb\n').work;
    expect(first).toBeGreaterThan(0);
    expect(measure(fill('># a\nabc\n')).tokens).toBeNull();
    expect(measure('> # a\nb\n').work).toBe(first);
  });

  it('does not hide other errors', () => {
    const parse = vi.spyOn(parser, 'parse').mockImplementation(() => {
      throw new TypeError('broken');
    });
    expect(() => parseMarkdown('글')).toThrow('broken');
    parse.mockRestore();
  });
});

describe('the wrapped rules', () => {
  // 실패하면 markdown-it의 규칙이 바뀐 것이다. BLOCK_RULES를 맞추고 한도를 다시 잰다.
  const listed = (md: InstanceType<typeof MarkdownIt>) =>
    md.block.ruler.__rules__.map(({ name, alt }) => [name, alt] as const);

  it('match the rules of the installed library', () => {
    expect(listed(new MarkdownIt())).toEqual(Object.entries(BLOCK_RULES));
    expect(listed(parser)).toEqual(Object.entries(BLOCK_RULES));
  });

  it('leave only the reference rule unwrapped', () => {
    const original = new MarkdownIt().block.ruler.getRules('');
    const same = parser.block.ruler.getRules('').map((rule, i) => rule === original[i]);
    expect(Object.keys(BLOCK_RULES).filter((_, i) => same[i])).toEqual(['reference']);
  });

  it.each([
    '# 하나\n둘\n===\n\n---\n| a | b |\n|---|---|\n| 1 | 2 |\n문단\n- 하나\n  > 둘\n  셋\n1. 넷',
    '> # 제목\n이어짐\n> ```\n> 코드\n밖\n\n    들여쓴 코드\n\n<div>\n글',
    // 참조 바로 뒤에 들여쓴 줄이 오면 코드가 아니라 문단이다. 참조 규칙을 감싸면 달라진다.
    '[a]: https://example.com\n    이어진 줄\n\n[a]',
    '> [a]: https://example.com\n    이어진 줄\n\n[a]',
  ])('give the same tokens as the library (%#)', (source) => {
    expect(parseMarkdown(source)).toEqual(plain().parse(source, {}));
  });
});
