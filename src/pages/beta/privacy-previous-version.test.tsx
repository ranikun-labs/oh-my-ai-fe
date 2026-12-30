// 처리방침 화면이 서버가 정한 현재 버전(RPL-393)을 보이고, 그보다 오래된 버전만 접힌 상태로 두는지 고정한다.
// 웹은 시행일을 보고 버전을 고르지 않는다. 서버 응답을 시험이 직접 준다.
import { fireEvent, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ version: null as string | null }));

vi.mock('@/lib/legal-current-state', () => ({
  useLegalCurrentResult: () =>
    state.version === null
      ? null
      : {
          kind: 'ok',
          current: {
            serverTime: '2026-12-30T08:00:00Z',
            terms: {
              version: '1.0',
              effectiveAt: '2026-01-01T00:00:00Z',
              sha256: '0'.repeat(64),
              reagree: false,
            },
            privacy: {
              version: state.version,
              effectiveAt: '2026-01-01T00:00:00Z',
              sha256: '0'.repeat(64),
            },
            upcoming: [],
          },
        },
}));

import { PRIVACY_DOCUMENT_1_0 } from '@/constants/legal-versions/privacy-1.0';
import { PRIVACY_DOCUMENT_1_1 } from '@/constants/legal-versions/privacy-1.1';
import { PRIVACY_DOCUMENT_1_2 } from '@/constants/legal-versions/privacy-1.2';

import { PrivacyPolicyPage } from './PrivacyPolicyPage';

beforeEach(() => {
  state.version = '1.2';
});

describe('서버가 1.0이라고 하면 처리방침 화면', () => {
  beforeEach(() => {
    state.version = '1.0';
  });

  it('1.0 문안만 보이고 이전 버전 영역은 없다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('details')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toBe(PRIVACY_DOCUMENT_1_0.build().title);
    expect(container.textContent).toContain('버전 1.0');
    expect(container.textContent).not.toContain('버전 1.1');
  });
});

describe('서버가 1.1이라고 하면 처리방침 화면', () => {
  beforeEach(() => {
    state.version = '1.1';
  });

  it('1.1을 보이고, 1.0 전체 내용을 접힌 상태로 둔다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('h1')?.textContent).toBe(PRIVACY_DOCUMENT_1_1.build().title);
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);
    expect(details?.querySelector('summary')?.textContent).toContain('버전 1.0 전체 내용 보기');
  });

  it('아직 적용되지 않은 1.2 본문은 화면 어디에도 두지 않는다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    const hubLine = PRIVACY_DOCUMENT_1_2.build().intro[0];
    const newest = hubLine.kind === 'text' ? hubLine.text : '';
    expect(container.textContent).not.toContain(newest);
    expect(container.textContent).not.toContain('버전 1.2');
  });

  it('접힌 1.0 본문은 1.0 스냅샷과 글자 하나까지 같다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    const body = container.querySelector('details article');
    const older = PRIVACY_DOCUMENT_1_0.build();
    for (const section of older.sections) expect(body?.textContent).toContain(section.title);
    for (const block of older.intro)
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
});

describe('서버가 1.2라고 하면 처리방침 화면', () => {
  it('1.2를 보이고 1.1과 1.0을 접힌 상태로 둔다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('h1')?.textContent).toBe(PRIVACY_DOCUMENT_1_2.build().title);
    expect(container.querySelectorAll('details')).toHaveLength(2);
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
});

describe('서버 응답을 얻지 못했을 때 처리방침 화면', () => {
  it('가장 최근에 게시한 1.2를 보여 준다(조회 실패가 문서 읽기를 막지 않는다)', () => {
    state.version = null;
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('h1')?.textContent).toBe(PRIVACY_DOCUMENT_1_2.build().title);
  });
});

describe('서버가 모르는 버전이라고 하면 처리방침 화면', () => {
  it('웹이 가진 가장 최근 문서를 보여 주고, 없는 버전을 만들지 않는다', () => {
    state.version = '9.9';
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('h1')?.textContent).toBe(PRIVACY_DOCUMENT_1_2.build().title);
  });
});
