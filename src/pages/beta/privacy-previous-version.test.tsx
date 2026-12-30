// 처리방침 화면이 시행일 값에 따라 1.0 또는 1.1을 보이고, 1.1일 때 이전 1.0을 접힌 상태로 두는지 고정한다(RPL-673).
// 시행일은 시험이 직접 넣는다. 실제 저장소의 값에 기대지 않는다.
import { fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ date: null as string | null }));

// 이 시험들은 처리방침 1.2와 이용약관 1.1을 게시하지 않은 화면을 본다. 실제 기록의 게시 판정은 privacy-policy-hub.test.tsx가 고정한다.
vi.mock('@/constants/document-hub-legal', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/constants/document-hub-legal')>();
  const privacy = { ...mod.PRIVACY_HUB_LEGAL, ownerFixed: false };
  const terms = { ...mod.TERMS_HUB_LEGAL, ownerFixed: false };
  return {
    ...mod,
    HUB_PRIVACY_OWNER_FIXED: false,
    HUB_TERMS_OWNER_FIXED: false,
    PRIVACY_HUB_LEGAL: privacy,
    TERMS_HUB_LEGAL: terms,
    hubPrivacyPublished: (legal = privacy) => mod.hubPrivacyPublished(legal),
    hubTermsPublished: (legal = terms) => mod.hubTermsPublished(legal),
  };
});

vi.mock('@/constants/legal-owner-fields', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/constants/legal-owner-fields')>();
  return {
    ...mod,
    get EMAIL_PRIVACY_EFFECTIVE_DATE() {
      return state.date;
    },
  };
});

import { LEGAL_OWNER_FIELDS } from '@/constants/legal-owner-fields';
import { buildPrivacyPolicy } from '@/constants/privacy-policy';

import { PrivacyPolicyPage } from './PrivacyPolicyPage';

beforeEach(() => {
  state.date = null;
});

describe('시행일이 없을 때 처리방침 화면', () => {
  it('지금의 1.0 문안만 보이고 이전 버전 영역은 없다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('details')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toBe('개인정보 처리방침');
    expect(container.textContent).toContain('버전 1.0');
    expect(container.textContent).not.toContain('버전 1.1');
  });
});

describe('시행일이 정해졌을 때 처리방침 화면', () => {
  beforeEach(() => {
    state.date = '2030-01-31';
  });

  it('1.1을 보이고, 시행일 전까지는 1.0이 적용된다는 고정 문장을 둔다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.textContent).toContain(
      '시행일: 2030-01-31 · 변경 안내일: 2026-12-29 · 버전 1.1',
    );
    expect(container.textContent).toContain('시행일 전까지는 이 화면 맨 아래의 1.0이 적용됩니다.');
    expect(container.textContent).toContain(
      '변경 후(1.1): 아이디(직접 정한 아이디. 이메일로 가입하면 서버가 만든 내부 아이디이며 화면에 보이지 않습니다).',
    );
  });

  it('1.1 아래에 접힌 1.0 전체 내용을 두고, 1.0의 시행일을 함께 보여 준다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);
    expect(details?.querySelector('summary')?.textContent).toContain('버전 1.0 전체 내용 보기');
    expect(details?.textContent).toContain('시행일: 2026-12-24 · 버전 1.0');
  });

  it('이전 버전 본문은 꺼진 문안과 글자 하나까지 같다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    const body = container.querySelector('details article');
    const off = buildPrivacyPolicy(LEGAL_OWNER_FIELDS);
    for (const section of off.sections) expect(body?.textContent).toContain(section.title);
    for (const block of off.intro)
      if (block.kind === 'text') expect(body?.textContent).toContain(block.text);
  });

  it('요약을 눌러 열 수 있다(키보드로도 같은 요약 요소)', () => {
    const { container } = render(<PrivacyPolicyPage />);
    const details = container.querySelector('details') as HTMLDetailsElement;
    const summary = details.querySelector('summary') as HTMLElement;
    expect(summary.tagName).toBe('SUMMARY');
    fireEvent.click(summary);
    expect(details.open).toBe(true);
  });

  it('제목 단계가 h1 하나에서 시작해 건너뛰지 않는다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    const levels = Array.from(container.querySelectorAll('h1, h2, h3, h4, h5, h6')).map((el) =>
      Number(el.tagName.slice(1)),
    );
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i += 1)
      expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
  });

  it('날짜가 달력 날짜가 아니면 1.0으로 돌아간다', () => {
    state.date = '2030-02-30';
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('details')).toBeNull();
    expect(container.textContent).toContain('버전 1.0');
  });
});
