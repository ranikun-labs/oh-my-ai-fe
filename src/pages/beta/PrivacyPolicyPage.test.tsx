import { render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
// 이 화면 시험은 이용자가 보는 기본 처리방침(1.0)을 본다. 시행일 값에 기대지 않도록 빈칸으로 고정한다(RPL-673).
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

vi.mock('@/constants/legal-owner-fields', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/constants/legal-owner-fields')>()),
  EMAIL_PRIVACY_EFFECTIVE_DATE: null,
}));

import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { LegalDocumentView } from '@/components/beta/LegalDocumentView';
import {
  legalDisplayText,
  legalDocumentTexts,
  listDocumentPlaceholders,
} from '@/constants/legal-document';
import {
  LEGAL_OWNER_FIELDS,
  VISIT_STATISTICS_ENABLED,
  listBlankLegalFields,
} from '@/constants/legal-owner-fields';
import { buildPrivacyPolicy } from '@/constants/privacy-policy';
import { PRIVACY_NOTICE } from '@/constants/public-notice';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { buildTerms } from '@/constants/terms';
import { PRIVACY_DOCUMENT_1_2 } from '@/constants/legal-versions/privacy-1.2';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

const main = () => document.querySelector('main') as HTMLElement;
const mainText = () => main().textContent ?? '';
// 접힌 이전 버전(details)을 뺀 현재 문서만 본다. 이전 버전 본문은 따로 시험한다.
const currentOnly = () => {
  const clone = main().cloneNode(true) as HTMLElement;
  clone.querySelectorAll('details').forEach((d) => d.remove());
  return clone;
};
const currentTables = () =>
  Array.from(main().querySelectorAll('table')).filter((t) => !t.closest('details'));

const PAGES = [
  // 서버 응답이 없을 때 화면이 보이는 1.2 스냅샷(src/legal/privacy-1.2.json)이 기준이다.
  ['/privacy', PRIVACY_DOCUMENT_1_2.build(), 12],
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
    expect(currentOnly().querySelectorAll('h2')).toHaveLength(sectionCount);
    const text = currentOnly().textContent ?? '';
    for (const part of legalDocumentTexts(doc)) expect(text).toContain(legalDisplayText(part));
    // 원문의 대괄호는 빌드 검사용이다. 이용자에게는 '(예정)'으로 보인다.
    expect(text).not.toMatch(/[[\]]/);
    if (listDocumentPlaceholders(doc).length > 0) expect(text).toMatch(/\d+일\(예정\)/);
  });

  it.each(PAGES)('%s는 채우지 않은 칸이나 임시 값이 있으면 초안 표시를 유지한다', (path, doc) => {
    renderAt(path);
    const draft = within(main()).queryByText('초안이에요. 아직 확정된 정책이 아니에요.');
    const blanks = listBlankLegalFields(LEGAL_OWNER_FIELDS);
    const expected =
      listDocumentPlaceholders(doc).length > 0 ||
      (path === '/terms'
        ? blanks.includes('effectiveDate')
        : blanks.length > 0 || VISIT_STATISTICS_ENABLED === null);
    expect(draft !== null).toBe(expected);
    expect(within(main()).queryByText(/버전 1\.0\(초안\)$/) !== null).toBe(expected);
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
    expect(text).toMatch(/최대 35일/);
    expect(text).toContain(PRIVACY_NOTICE.deletionRequestChannel ?? '__none__');
  });

  it('업체 이름을 같은 칸에 두 번 쓰지 않는다', () => {
    const text = legalDocumentTexts(buildPrivacyPolicy(LEGAL_OWNER_FIELDS)).join('\n');
    expect(text).toContain('Amazon Web Services Korea LLC');
    expect(text).not.toMatch(/Amazon Web Services Amazon Web Services/);
  });

  it('탈퇴해도 바로 지우지 않는 기록을 항목, 기간, 삭제 방법에서 모두 알린다', () => {
    const [collect, keep, erase] = buildPrivacyPolicy(LEGAL_OWNER_FIELDS).sections.map((section) =>
      JSON.stringify(section),
    );
    for (const part of [collect, keep]) {
      expect(part).toContain('연결 해제 요청 기록');
      expect(part).toMatch(/운영자.*접근/);
      expect(part).toMatch(/권한 변경/);
    }
    expect(collect).toContain('대상 계정을 나타내는 값(계정 번호, 아이디');
    for (const part of [collect, erase])
      expect(part).toMatch(/계정 번호, 아이디, 이메일을 바꾼 값, Google 계정 식별값/);
    expect(erase).toContain('탈퇴해도 먼저 지우지 않고');
    // 확인되지 않은 정기 삭제를 약속하지 않는다.
    expect(keep).not.toContain('정기적으로');
  });

  it('반송·신고된 주소가 남는 곳과 지우는 때, 문의 메일함의 실제 구조를 알린다', () => {
    const text = legalDocumentTexts(buildPrivacyPolicy(LEGAL_OWNER_FIELDS)).join('\n');
    expect(text).toContain('수신 거부 목록에 남으며 자동으로 삭제되지 않습니다');
    expect(text).toContain('최대 약 2일 뒤 자동 삭제 대상이 됩니다');
    expect(text).toContain('Cloudflare가 전달하고');
    expect(text).toContain('Ranikun Labs 업무 전용 Gmail 계정에 보관합니다');
    expect(text).toContain('무료 Gmail이어서 개인정보 처리를 맡기는 별도 계약은 없으며');
    expect(text).toContain('메일 내용을 자동으로 처리할 수 있습니다.');
    expect(text).toContain('운영자는 광고나 AI 학습에 쓰지 않습니다.');
    expect(text).toContain('국외의 Google 서버에 보관될 수 있습니다');
    expect(text).not.toMatch(/개인용|Workspace/);
    // 연락처는 하나다. 실제 전달받는 메일함 주소는 공개하지 않는다.
    const contacts = PAGES.flatMap(([, doc]) => legalDocumentTexts(doc)).join('\n');
    expect(contacts).not.toMatch(/@gmail\.com/);
    expect(new Set(contacts.match(/[\w.]+@ranikunlabs\.com/g))).toEqual(
      new Set(['support@ranikunlabs.com']),
    );
  });

  it('탈퇴 뒤 기한의 예외, 연결할 때의 로그인 정보, 보낸 답장의 보관을 알린다', () => {
    const [collect, keep, erase, , abroad] = buildPrivacyPolicy(LEGAL_OWNER_FIELDS).sections.map(
      (section) => JSON.stringify(section),
    );
    for (const part of [keep, erase])
      expect(part).toContain('연결 종료가 끝나지 않았거나 백업을 복원한 경우에는');
    expect(keep).toContain('최대 8시간 뒤에는 쓸 수 없고');
    for (const part of [collect, keep, abroad]) expect(part).toContain('보낸 답장');
    expect(abroad).toContain('개인정보 보호법 제28조의8');
    expect(collect).toContain('Google로 가입한 경우에는 아이디와 비밀번호를 받지 않습니다.');
  });

  it('탈퇴 뒤 100일을 모든 정보의 삭제 기한으로 읽히게 하지 않는다', () => {
    const [, keep, erase] = buildPrivacyPolicy(LEGAL_OWNER_FIELDS).sections.map((section) =>
      JSON.stringify(section),
    );
    expect(keep).toContain('탈퇴해도 모든 정보가 100일 안에 지워지는 것은 아닙니다.');
    expect(erase).toContain('같은 가입 정보는 탈퇴를 처리할 때 먼저 지웁니다.');
    expect(erase).toContain('100일은 계정 번호와 이용 중단 표시, 연결 기록에만 적용합니다.');
    expect(keep).toContain('각 정보를 지운 날부터 최대 35일');
    for (const part of [keep, erase]) {
      expect(part).toContain('탈퇴 처리일부터 100일 안에 지웁니다.');
      expect(part).toContain('마지막 삭제 뒤 최대 40일 더 남습니다.');
      expect(part).not.toContain('130');
    }
  });

  it('실제보다 강한 삭제·차단 약속을 하지 않는다', () => {
    const text = PAGES.flatMap(([, doc]) => legalDocumentTexts(doc)).join('\n');
    expect(text).not.toMatch(/즉시|곧바로|완전히|영구 삭제|모든 접속|바로 (삭제|차단|되돌)/);
    expect(text).toContain('이미 열려 있던 웹 화면의 로그인 정보는 최대 약 30분 뒤 만료됩니다.');
    expect(text).toContain('끊은 뒤에도 약 30분 동안 쓰일 수 있습니다');
  });

  it('표는 이름이 있고 키보드로 움직일 수 있는 영역 안에 있다', () => {
    renderAt('/privacy');
    const tables = currentTables();
    // 표 개수는 게시한 1.2 문서에서 센다(문서가 바뀌면 같이 바뀐다).
    expect(tables).toHaveLength(
      JSON.stringify(PRIVACY_DOCUMENT_1_2.build()).split('"kind":"table"').length - 1,
    );
    for (const table of tables) {
      const region = table.parentElement as HTMLElement;
      expect(region).toHaveAttribute('tabindex', '0');
      expect(region).toHaveAccessibleName(/표$/);
    }
  });

  it.each(PAGES)('%s에 개발 상태·내부 표현과 옛 신청 안내가 없다', (path) => {
    renderAt(path);
    // '처리할 수 있'은 운영자가 하는 일을 흐리는 말이라 막는다. Google이 메일을 다루는 방식을 알리는 이 문장만 예외다.
    const text = (currentOnly().textContent ?? '').replace(
      '메일 내용을 자동으로 처리할 수 있습니다.',
      '',
    );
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

  it('바닥글에서 처리방침과 이용약관으로 갈 수 있다', () => {
    renderAt('/');
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: '개인정보 처리방침' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.privacy,
    );
    expect(footer.getByRole('link', { name: '이용약관' })).toHaveAttribute(
      'href',
      BETA_ROUTE_PATHS.terms,
    );
  });
});
