// 처리방침 1.2의 게시 조건, 적용 시각, 화면 구성, 가입이 보내는 버전, 빌드 검사를 고정한다(RPL-633).
// 확정 기록은 시험이 직접 넣는다. 날짜는 합성 값이며 실제 시행일이 아니다.
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ legal: null as unknown }));

vi.mock('@/constants/document-hub-legal', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/constants/document-hub-legal')>();
  const current = () => (state.legal ?? mod.DOCUMENT_HUB_LEGAL) as typeof mod.DOCUMENT_HUB_LEGAL;
  return {
    ...mod,
    get HUB_LEGAL_REVIEWED() {
      return current().reviewed;
    },
    get DOCUMENT_HUB_LEGAL() {
      return current();
    },
    hubPrivacyPublished: (legal = current()) => mod.hubPrivacyPublished(legal),
  };
});

import {
  privacyBundleProblem,
  readLegalReviewed,
  LEGAL_SOURCE,
} from '../../scripts/check-hub-off-bundle.mjs';
import { findHubPrivacyGateError, findHubReviewedMismatch } from '../../scripts/document-hub-gate';
import { usePrivacyVersionAtOpen } from '@/lib/privacy-version-at-open';
import { PrivacyPolicyPage } from '@/pages/beta/PrivacyPolicyPage';

import { PUBLISHED_COPY } from './document-hub-copy';
import { hubLegalProblems, type HubLegalRecord } from './document-hub-legal';
import type { LegalDocument } from './legal-document';
import { LEGAL_OWNER_FIELDS } from './legal-owner-fields';
import { appliedPrivacyVersion, buildPrivacyPolicy } from './privacy-policy';
import { buildHubPrivacyPolicy, HUB_PRIVACY_COPY } from './privacy-policy-hub';

const yes = (days: number) => ({ days, confirmed: true });
const DONE: HubLegalRecord = {
  reviewed: true,
  effectiveDate: '2030-03-10',
  noticeDate: '2030-03-01',
  periods: { backup: yes(35), withdrawal: yes(5), deletionMark: yes(40) },
};
// 2030-03-10 00:00 한국 시간 = 2030-03-09T15:00:00Z
const BEFORE_DAY = new Date('2030-03-09T14:59:59Z');
const DAY_START = new Date('2030-03-09T15:00:00Z');
const ID_TEXT =
  '아이디(직접 정한 아이디. 이메일로 가입하면 서버가 만든 내부 아이디이며 화면에 보이지 않습니다)';

beforeEach(() => {
  state.legal = null;
});
afterEach(() => {
  vi.useRealTimers();
});

const INCOMPLETE: [string, HubLegalRecord][] = [
  ['법률 확인 전', { ...DONE, reviewed: false }],
  ['시행일 없음', { ...DONE, effectiveDate: null }],
  ['달력에 없는 시행일', { ...DONE, effectiveDate: '2030-02-30' }],
  ['1.1 시행일과 같은 날', { ...DONE, effectiveDate: '2026-12-30', noticeDate: '2026-12-29' }],
  ['변경 안내일 없음', { ...DONE, noticeDate: null }],
  ['시행일보다 늦은 변경 안내일', { ...DONE, noticeDate: '2030-03-11' }],
  ['시행일까지 7일이 안 되는 변경 안내일', { ...DONE, noticeDate: '2030-03-04' }],
  ...(['backup', 'withdrawal', 'deletionMark'] as const).map((name): [string, HubLegalRecord] => [
    `${name} 기간 미확정`,
    {
      ...DONE,
      periods: { ...DONE.periods, [name]: { ...DONE.periods[name], confirmed: false } },
    },
  ]),
];

describe('저장소의 실제 법률 기록', () => {
  it('아직 확정 전이라 1.2를 게시하지 않고, 기간 세 개도 잠정값으로 남아 있다', () => {
    expect(hubLegalProblems()).toEqual([
      'reviewed',
      'effectiveDate',
      'noticeDate',
      'periods.backup',
      'periods.withdrawal',
      'periods.deletionMark',
    ]);
    expect(appliedPrivacyVersion('2026-12-30', DAY_START)).toBe('1.1');
  });

  it('화면은 1.1과 접힌 1.0만 보인다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('article')?.textContent).toContain('버전 1.1');
    expect(container.textContent).not.toContain('1.2');
    expect(container.querySelectorAll('details')).toHaveLength(1);
  });
});

describe.each(INCOMPLETE)('기록이 덜 찼을 때: %s', (_name, legal) => {
  it('화면과 가입 버전은 1.1에 머물고, 운영 빌드는 실패한다', () => {
    state.legal = legal;
    const { container } = render(<PrivacyPolicyPage />);
    expect(container.querySelector('article')?.textContent).toContain('버전 1.1');
    expect(container.textContent).not.toContain('버전 1.2');
    expect(appliedPrivacyVersion('2026-12-30', DAY_START, legal)).toBe('1.1');
    const clean: LegalDocument = { title: 'x', meta: '', intro: [], sections: [] };
    expect(findHubPrivacyGateError(BUILD, legal, [clean])).toMatch(/\[privacy-1\.2\]/);
  });
});

describe('기록이 모두 확정됐을 때', () => {
  beforeEach(() => {
    state.legal = DONE;
  });

  it('시행일 전날 23:59:59에는 1.1, 당일 한국 시간 0시부터 1.2를 적용한다', () => {
    expect(appliedPrivacyVersion('2026-12-30', BEFORE_DAY, DONE)).toBe('1.1');
    expect(appliedPrivacyVersion('2026-12-30', DAY_START, DONE)).toBe('1.2');
  });

  it('1.2의 시행일은 1.2 날짜로 나오고, 1.1의 아이디 설명을 유지한다', () => {
    const doc = buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, DONE);
    expect(doc.meta).toBe('시행일: 2030-03-10 · 변경 안내일: 2030-03-01 · 버전 1.2');
    expect(JSON.stringify(doc.sections[0])).toContain(ID_TEXT);
  });

  it('변경 전 칸은 실제 1.1 본문, 변경 후 칸은 실제 1.2 본문에 있는 문구다', () => {
    const doc = buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, DONE);
    const table = doc.intro.find((block) => block.kind === 'table');
    const rows = table?.kind === 'table' ? table.rows : [];
    const v11 = JSON.stringify(
      buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: true }).sections,
    );
    const v12 = JSON.stringify(doc.sections);
    expect(rows).toHaveLength(11);
    for (const key of Object.keys(HUB_PRIVACY_COPY) as (keyof typeof HUB_PRIVACY_COPY)[]) {
      const row = rows.find((cells) => cells[2] === HUB_PRIVACY_COPY[key]);
      expect(row?.[1]).toBe(PUBLISHED_COPY[key]);
      expect(v11).toContain(PUBLISHED_COPY[key]);
      expect(v12).toContain(HUB_PRIVACY_COPY[key]);
    }
  });

  it('화면은 1.2 아래에 1.1 전체와 1.0 전체를 접어 두고, 두 문서는 원래 문구 그대로다', () => {
    const { container } = render(<PrivacyPolicyPage />);
    const details = [...container.querySelectorAll('details')];
    expect(details.map((item) => item.querySelector('summary')?.textContent)).toEqual([
      '버전 1.1 전체 내용 보기',
      '버전 1.0 전체 내용 보기',
    ]);
    const [v11, v10] = [true, false].map((emailOnly) =>
      buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly }),
    );
    for (const [index, doc] of [v11, v10].entries()) {
      const text = details[index].textContent ?? '';
      expect(text).toContain(doc.meta);
      for (const section of doc.sections)
        for (const block of section.blocks)
          for (const part of block.kind === 'text'
            ? [block.text]
            : block.kind === 'list'
              ? block.items
              : block.rows.flat())
            expect(text).toContain(part);
    }
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each([
    ['시행일 전날', BEFORE_DAY, '1.1'],
    ['시행일 당일 0시', DAY_START, '1.2'],
  ])('%s에 연 가입 화면은 처리방침 화면이 적용 중이라고 적은 버전을 보낸다', (_name, now, sent) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    function Probe() {
      return <output>{usePrivacyVersionAtOpen()}</output>;
    }
    render(<Probe />);
    expect(screen.getByRole('status').textContent).toBe(sent);
    // 처리방침 화면은 게시일부터 1.2를 보이고, 시행일 전에는 1.1이 적용된다고 적는다.
    const { container } = render(<PrivacyPolicyPage />);
    const top = container.querySelector('article')?.textContent ?? '';
    expect(top).toContain('시행일: 2030-03-10');
    expect(top).toContain('시행일 전까지는 이 화면 아래의 1.1이 적용됩니다.');
  });
});

const BUILD = { mode: 'production', root: '/repo', outDir: 'dist' };

describe('처리방침 1.2 빌드 검사', () => {
  it('아무것도 채우지 않은 지금 기록은 통과한다(1.2가 나오지 않는다)', () => {
    expect(findHubPrivacyGateError(BUILD)).toBeNull();
  });

  it('법률 확인 상수와 기록의 reviewed가 다르면 실패한다', () => {
    expect(findHubReviewedMismatch(false, true)).toMatch(/다릅니다/);
    expect(findHubReviewedMismatch(true, false)).toMatch(/다릅니다/);
    expect(findHubReviewedMismatch(false, false)).toBeNull();
    expect(findHubReviewedMismatch(true, true)).toBeNull();
  });

  it('기록을 모두 채워도 본문에 [확인 중]이 남아 있으면 실패하고, 0개면 통과한다', () => {
    const doc = buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, DONE);
    expect(findHubPrivacyGateError(BUILD, DONE, [doc])).toMatch(/본문의 확정 전 표시/);
    const clean = JSON.parse(
      JSON.stringify(doc).replace(/\[확인 중[^\]]*\]/g, '확정 문구'),
    ) as LegalDocument;
    expect(findHubPrivacyGateError(BUILD, DONE, [clean])).toBeNull();
  });

  it('확정하지 않은 기간은 본문에 임시 값으로 나온다', () => {
    const legal = { ...DONE, periods: { ...DONE.periods, backup: { days: 35, confirmed: false } } };
    expect(JSON.stringify(buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, legal))).toContain(
      '최대 [확인 중] 남습니다',
    );
    const text = JSON.stringify(buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, DONE));
    expect(text).toContain('최대 35일 남습니다');
    expect(text).not.toMatch(/\{[가-힣]+\}/);
  });

  it('시험용 빌드만 예외이고, 배포 폴더로는 예외를 쓸 수 없다', () => {
    const mock = { ...BUILD, mode: 'e2e-mock' };
    const legal = { ...DONE, reviewed: false };
    expect(
      findHubPrivacyGateError({ ...mock, outDir: 'node_modules/.cache/devai-e2e-mock' }, legal),
    ).toBeNull();
    expect(findHubPrivacyGateError(mock, legal)).not.toBeNull();
  });

  it('번들 검사는 확정 전이면 0개, 확정 뒤면 전부를 요구하고, 선언을 못 읽으면 실패한다', async () => {
    expect(privacyBundleProblem(false, 0, 20)).toBeNull();
    expect(privacyBundleProblem(false, 1, 20)).toMatch(/확인 전/);
    expect(privacyBundleProblem(true, 20, 20)).toBeNull();
    expect(privacyBundleProblem(true, 19, 20)).toMatch(/1개 없습니다/);
    const { readFileSync } = await import('node:fs');
    expect(readLegalReviewed(readFileSync(LEGAL_SOURCE, 'utf8'))).toBe(false);
    expect(() => readLegalReviewed('export const OTHER = true;')).toThrow(/읽지 못했습니다/);
  });
});
