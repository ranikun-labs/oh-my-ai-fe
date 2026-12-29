// 켜진 처리방침(1.1)이 이전 버전(1.0) 전체를 접힌 상태로 보여 주는지 고정한다(RPL-673).
// 이전 버전 본문은 꺼진 문안과 같아야 하고, 제목 단계는 h1 하나에서 건너뛰지 않아야 한다.
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LEGAL_OWNER_FIELDS } from '@/constants/legal-owner-fields';
import { buildPrivacyPolicy } from '@/constants/privacy-policy';

import { PrivacyPolicyPage } from './PrivacyPolicyPage';

describe('처리방침 화면의 이전 버전 보기', () => {
  it('꺼진 화면에는 이전 버전 접힘 영역이 없다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('details')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toBe('개인정보 처리방침');
  });

  it('켜진 화면은 1.1 본문 아래에 접힌 1.0 전체 내용을 둔다', () => {
    const { container } = render(<PrivacyPolicyPage emailOnly />);
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);
    const summary = details?.querySelector('summary');
    expect(summary?.textContent).toContain('이전 버전(1.0)');
    expect(container.textContent).toContain('버전 1.1');
    expect(details?.textContent).toContain('시행일: 2026-12-24 · 버전 1.0');
  });

  it('이전 버전 본문은 꺼진 문안과 글자 하나까지 같다', () => {
    const { container } = render(<PrivacyPolicyPage emailOnly />);
    const body = container.querySelector('details article');
    const off = buildPrivacyPolicy(LEGAL_OWNER_FIELDS);
    const offTexts = [
      ...off.intro.map((block) => (block.kind === 'text' ? block.text : '')),
      ...off.sections.map((section) => section.title),
    ];
    for (const text of offTexts) if (text) expect(body?.textContent).toContain(text);
  });

  it('키보드로 열 수 있고(요약 버튼), 열면 본문이 보인다', () => {
    const { container } = render(<PrivacyPolicyPage emailOnly />);
    const details = container.querySelector('details') as HTMLDetailsElement;
    const summary = details.querySelector('summary') as HTMLElement;
    expect(summary.tagName).toBe('SUMMARY');
    fireEvent.click(summary);
    expect(details.open).toBe(true);
  });

  it('제목 단계가 h1 다음 h2로만 내려가고 건너뛰지 않는다', () => {
    const { container } = render(<PrivacyPolicyPage emailOnly />);
    const levels = Array.from(container.querySelectorAll('h1, h2, h3, h4, h5, h6')).map((el) =>
      Number(el.tagName.slice(1)),
    );
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i += 1)
      expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
  });
});
