import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { LegalDocumentView } from '@/components/beta/LegalDocumentView';
import type { LegalDocument } from '@/constants/legal-document';
import { LEGAL_OWNER_FIELDS, listBlankLegalFields } from '@/constants/legal-owner-fields';
import { PRIVACY_PRE_PUBLISH_OPEN_ITEMS } from '@/constants/privacy-open-items';
import { buildPrivacyPolicy } from '@/constants/privacy-policy';
import { PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { buildTerms } from '@/constants/terms';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

const main = () => document.querySelector('main') as HTMLElement;
const mainText = () => main().textContent ?? '';

function allTexts(doc: LegalDocument): string[] {
  const blocks = [...doc.intro, ...doc.sections.flatMap((section) => section.blocks)];
  return [
    doc.title,
    doc.meta,
    ...doc.sections.map((section) => section.title),
    ...blocks.flatMap((block) => {
      if (block.kind === 'text') return [block.text];
      return block.kind === 'list' ? block.items : [...block.head, ...block.rows.flat()];
    }),
  ];
}

const PAGES = [
  ['/privacy', buildPrivacyPolicy(LEGAL_OWNER_FIELDS), 12],
  ['/terms', buildTerms(LEGAL_OWNER_FIELDS), 10],
] as const;

describe('개인정보 처리방침과 이용약관 화면', () => {
  it('두 경로를 SPA 라우트로 등록한다', () => {
    expect(BETA_ROUTE_PATHS.privacy).toBe('/privacy');
    expect(BETA_ROUTE_PATHS.terms).toBe('/terms');
  });

  it.each(PAGES)('%s는 상수 파일의 문구를 빠짐없이 보여 준다', (path, doc, sectionCount) => {
    renderAt(path);
    expect(screen.getByRole('heading', { level: 1, name: doc.title })).toBeVisible();
    expect(within(main()).getAllByRole('heading', { level: 2 })).toHaveLength(sectionCount);
    const text = mainText();
    for (const part of allTexts(doc)) expect(text).toContain(part);
  });

  it.each(PAGES)('%s는 채우지 않은 칸이 있으면 초안 표시를 유지한다', (path) => {
    renderAt(path);
    const draft = within(main()).queryByText('초안 — 확정 전 정책이 아니에요');
    const blanks = listBlankLegalFields(LEGAL_OWNER_FIELDS);
    const expected = path === '/terms' ? blanks.includes('effectiveDate') : blanks.length > 0;
    expect(draft !== null).toBe(expected);
  });

  it('확정본이면 초안 표시가 없다', () => {
    render(<LegalDocumentView id="t" document={PAGES[1][1]} draft={false} />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('핵심 약속과 연락처를 보여 준다', () => {
    renderAt('/privacy');
    const text = mainText();
    expect(text).toContain('Ranikun Labs(개인 운영)');
    expect(text).toContain('만 14세 미만의 가입을 받지 않습니다.');
    expect(text).toContain('최대 35일');
    expect(text).toContain(PRIVACY_NOTICE.deletionRequestChannel ?? '__none__');
  });

  it('표는 이름이 있고 키보드로 움직일 수 있는 영역 안에 있다', () => {
    renderAt('/privacy');
    const tables = within(main()).getAllByRole('table');
    expect(tables).toHaveLength(4);
    for (const table of tables) {
      const region = table.parentElement as HTMLElement;
      expect(region).toHaveAttribute('tabindex', '0');
      expect(region).toHaveAccessibleName(/표$/);
    }
  });

  it.each(PAGES)('%s에 개발 상태·내부 표현과 옛 신청 안내가 없다', (path) => {
    renderAt(path);
    const text = mainText();
    for (const phrase of [
      '확인 필요',
      '구현',
      '미실시',
      '검토 중',
      '게시일에 확정',
      '연령 인증',
      '처리할 수 있',
      'ap-northeast-2',
      '[확인',
      '제3자 제공이 아니',
      '국외 이전이 없',
      '초대',
      '신청할 수 없어요',
      '운영 절차 준비 중',
      '접근 기록',
    ]) {
      expect(text).not.toContain(phrase);
    }
    expect(text).not.toMatch(/GitHub|oh-my-ai|README|Jira|Confluence|RPL-|#475/);
    // 삭제·파기 날짜를 보장하는 표현은 쓰지 않는다.
    expect(document.body.textContent).not.toMatch(/\d+일 이내 (삭제|파기)/);
  });

  it('records every unconfirmed or unimplemented item in the internal open list', () => {
    const items = PRIVACY_PRE_PUBLISH_OPEN_ITEMS.map((row) => row.item).join('|');
    for (const keyword of [
      '처리 위탁 수탁자와 SES',
      '처리 전 신청 30일',
      '목적',
      '국외 이전',
      '백업',
      '보호 담당',
      '시행일',
      '법무 검토',
      '10일 이내 결과 통지',
      '삭제 요청 처리 문구',
      '신청 동의 문구의 거부 권리',
      '저장 위치',
    ]) {
      expect(items).toContain(keyword);
    }
    const mustHaveStatus = PRIVACY_PRE_PUBLISH_OPEN_ITEMS.find((row) => row.item.includes('위탁'));
    expect(mustHaveStatus?.note).toContain('Amazon Web Services');
    expect(mustHaveStatus?.note).toContain('계약 주체 확인 필요');
  });

  it('바닥글에서 처리방침과 이용약관으로 갈 수 있다', () => {
    renderAt('/');
    expect(screen.getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.privacy,
    );
    expect(screen.getByRole('link', { name: '이용약관' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.terms,
    );
  });
});
