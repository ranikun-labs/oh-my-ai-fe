import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { MarkdownView } from './MarkdownView';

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
