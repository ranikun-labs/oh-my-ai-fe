import { fireEvent, render, screen } from '@testing-library/react';

import { RequestExamples } from '@/components/beta/RequestExamples';

const TEXT = '이번 주 내 글 목록을 보여 줘';
const BUTTON = `“${TEXT}” 복사`;

describe('RequestExamples copy button', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is reachable by keyboard, keeps focus after copy, and reports the result in a status region', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<RequestExamples requests={[TEXT]} />);
    const button = screen.getByRole('button', { name: BUTTON });
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('tabindex', '-1');
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    expect(await screen.findByText(/문장을 복사했어요/)).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(TEXT);
    // 같은 노드가 남아 있어야 초점이 버튼에 머문다. 다시 그려지면 초점이 body로 떨어진다.
    expect(screen.getByRole('button', { name: BUTTON })).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(button).toHaveTextContent('복사됨');
    const statuses = screen.getAllByRole('status');
    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toHaveTextContent(`“${TEXT}” 문장을 복사했어요.`);
  });

  it('reports a failed copy in the same status region and keeps the button focused', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<RequestExamples requests={[TEXT]} />);
    const button = screen.getByRole('button', { name: BUTTON });
    button.focus();
    fireEvent.click(button);
    expect(
      await screen.findByText('복사가 안 됐어요. 문장을 직접 선택해 복사해 주세요.'),
    ).toBeVisible();
    expect(document.activeElement).toBe(button);
    expect(screen.getByRole('button', { name: BUTTON })).toHaveTextContent(/^복사$/);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });
});
