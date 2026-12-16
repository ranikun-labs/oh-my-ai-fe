import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { AppRouter } from '@/app/AppRouter';
import { BETA_ROUTE_PATHS } from '@/constants/routes';
import { APPLY_FIELDS, PRIVACY_NOTICE } from '@/constants/public-notice';
import { PRIVACY_PRE_PUBLISH_OPEN_ITEMS } from '@/constants/privacy-open-items';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRouter />
    </MemoryRouter>,
  );
}

const SECTION_TITLES = ['수집 항목', '이용 목적', '보관·삭제', '제3자 제공', '이용자 권리', '문의'];

function mainText() {
  return (document.querySelector('main') as HTMLElement).textContent ?? '';
}

describe('privacy policy page', () => {
  it('registers the privacy route as a SPA path', () => {
    expect(BETA_ROUTE_PATHS.privacy).toBe('/privacy');
  });

  it('keeps the draft marker and the six section headings', () => {
    renderAt('/privacy');
    expect(screen.getByRole('heading', { level: 1, name: '개인정보 처리방침' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('초안 — 확정 전 정책이 아니에요');
    expect(screen.getByText('초안')).toBeVisible();
    const main = document.querySelector('main') as HTMLElement;
    for (const title of SECTION_TITLES) {
      expect(within(main).getByRole('heading', { level: 2, name: title })).toBeVisible();
    }
  });

  it('shows the confirmed values from the shared constants and the owner decision', () => {
    renderAt('/privacy');
    const text = mainText();
    expect(text).toContain('Ranikun Labs(개인 운영)');
    for (const field of APPLY_FIELDS) {
      expect(text).toContain(`${field.label}(${field.required ? '필수' : '선택'})`);
    }
    expect(text).toContain('신청 검토와 초대 안내에 사용');
    expect(text).toContain('만 14세 미만은 신청할 수 없어요.');
    expect(text).toContain('Ranikun Labs(개인 운영) 개인정보 보호 담당');
    expect(text).toContain('invite@notify.ranikunlabs.com');
    expect(text).toContain('백업은 최대 35일 보관 후 순차 삭제되며');
    expect(text).toContain('AWS SES에 등록하고 검증해요');
    expect(text).toContain('모든 신청자에게 자동으로 초대가 가는 것은 아니에요.');
    expect(text).toContain('연령 미충족을 알게 되면 신청을 거절하고 정보를 삭제해요.');
    expect(text).toContain(
      '신청한 날부터 30일이 지나면 만료되어 더 이상 처리하지 않으며, 이후 삭제해요.',
    );
    expect(text).toContain('최대 90일 보관 후 삭제해요(삭제 처리에 시간이 걸릴 수 있어요).');
    expect(text).toContain('삭제 요청은 지체 없이 처리하고 결과를 알려 드려요.');
    expect(text).toContain('수집한 정보는 마케팅에 활용하지 않아요.');
    expect(text).toContain('신청 정보(이메일·이름·소개): 수집·이용 동의');
    expect(text).toContain('가입 후 서비스 제공: 계약 이행');
    expect(text).toContain('기존 계정 정책을 따라요.');
    expect(text).toContain(
      '동의를 거부할 수 있어요. 다만 필수 동의를 하지 않으면 신청할 수 없어요.',
    );
    expect(PRIVACY_NOTICE.generalContactChannel).toBe('support@ranikunlabs.com');
    expect(text).toContain(PRIVACY_NOTICE.generalContactChannel ?? '__none__');
    expect(text).toContain(PRIVACY_NOTICE.deletionRequestChannel ?? '__none__');
  });

  it('keeps unconfirmed, unimplemented and dev-status wording off the public page', () => {
    renderAt('/privacy');
    const text = mainText();
    for (const phrase of [
      '확인 필요',
      '예정',
      '구현',
      '미실시',
      '검토 중',
      '게시일에 확정',
      '국외 이전',
      '시행일',
      'AWS, SES',
      'Amazon Web Services',
      '처리 위탁',
      'AWS 서울',
      'ap-northeast-2',
      '연령 인증',
      '10일',
      '파기',
      '처리할 수 있',
    ]) {
      expect(text).not.toContain(phrase);
    }
  });

  it('does not render internal asset strings', () => {
    renderAt('/privacy');
    expect(mainText()).not.toMatch(/GitHub|oh-my-ai|README|Jira|Confluence|RPL-|#475/);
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
      '삭제 요청 지체 없이',
      '신청 동의 문구의 거부 권리',
      '저장 위치',
    ]) {
      expect(items).toContain(keyword);
    }
    const mustHaveStatus = PRIVACY_PRE_PUBLISH_OPEN_ITEMS.find((row) => row.item.includes('위탁'));
    expect(mustHaveStatus?.note).toContain('Amazon Web Services');
    expect(mustHaveStatus?.note).toContain('계약 주체 확인 필요');
  });

  it('shows a link to the privacy page from the landing shell', () => {
    renderAt('/');
    const link = screen.getByRole('link', { name: '개인정보 처리방침(초안)' });
    expect(link).toHaveAttribute('href', BETA_ROUTE_PATHS.privacy);
  });

  it('shows a link to the privacy page near the apply form in the preparing state', () => {
    renderAt('/beta');
    const link = screen.getByRole('link', { name: '개인정보 처리방침(초안) 보기' });
    expect(link).toHaveAttribute('href', BETA_ROUTE_PATHS.privacy);
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  });
});
