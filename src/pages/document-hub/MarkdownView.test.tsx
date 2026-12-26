import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { parser } from './markdown-parser';
import { MarkdownView } from './MarkdownView';

afterEach(() => vi.restoreAllMocks());

const LIMIT = 102_400;

it('parses text up to the save limit, counted in bytes', async () => {
  render(<MarkdownView source={`# 제목\n\n${'a'.repeat(LIMIT - 10)}`} />);
  expect(await screen.findByRole('heading', { name: '제목' })).toBeVisible();
});

it.each([
  ['ascii', 'a'.repeat(LIMIT)],
  ['korean', '가'.repeat(Math.ceil(LIMIT / 3))],
])('shows the source of %s text that is too long to save', (_, body) => {
  const { container } = render(<MarkdownView source={`# 제목\n\n${body}`} />);
  expect(container).toHaveTextContent('글이 너무 길어서 원문 그대로 보여 줘요.');
  expect(container).toHaveTextContent('# 제목');
  expect(screen.queryByRole('heading')).toBeNull();
  expect(screen.queryByRole('status')).toBeNull();
});

const broken = (source: string) => {
  throw new TypeError(`읽지 못함: ${source}`);
};
it.each([
  ['parsing', (source: string) => broken(source)],
  // 토큰은 나왔지만 화면 요소로 바꾸다가 실패한다.
  [
    'building the elements',
    (source: string) =>
      [{ type: 'image', nesting: 0, content: '', attrGet: () => broken(source) }] as never,
  ],
])('shows the source when %s fails, and formats again after a change', async (_, fail) => {
  const parse = vi.spyOn(parser, 'parse').mockImplementation(fail);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { container, rerender } = render(<MarkdownView source="# 비밀 제목" />);
  await waitFor(() =>
    expect(container).toHaveTextContent('서식을 보여 줄 수 없어서 원문 그대로 보여 줘요.'),
  );
  expect(container).toHaveTextContent('# 비밀 제목');
  // 콘솔에는 오류 종류만 남고 글 내용은 없다.
  const logged = log.mock.calls
    .flat()
    .map((value) => (value instanceof Error ? `${value.message} ${value.stack}` : String(value)))
    .join('\n');
  expect(logged).toContain('Markdown failed: TypeError');
  expect(logged).not.toContain('비밀');

  parse.mockRestore();
  rerender(<MarkdownView source="# 고친 제목" />);
  expect(await screen.findByRole('heading', { name: '고친 제목' })).toBeVisible();
  expect(container).not.toHaveTextContent('원문 그대로');
});
