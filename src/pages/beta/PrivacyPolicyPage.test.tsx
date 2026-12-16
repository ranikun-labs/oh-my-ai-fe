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
    expect(text).toContain('백업 보관 기간은 최대 35일이에요.');
    expect(text).toContain('순차 삭제할 예정이고');
    expect(text).toContain('AWS SES에 등록하고 검증해요');
    expect(text).toContain('모든 신청자에게 자동으로 초대가 가는 것은 아니에요.');
    expect(text).toContain('운영 방침: 연령 미충족을 알게 되면 신청을 거절해요.');
    expect(text).toContain('그 신청 정보는 삭제할 예정이에요(운영 절차 준비 중).');
    expect(text).toContain('만 14세 이상 자기확인 여부와 확인 시각(필수)');
    expect(text).toContain('만 14세 미만 신청 제한 확인에만 써요.');
    expect(text).toContain(
      '신청한 날부터 30일이 지나면 만료되어 더 이상 처리하지 않으며, 이후 삭제해요.',
    );
    expect(text).toContain('최대 90일 보관 후 삭제해요(삭제 처리에 시간이 걸릴 수 있어요).');
    expect(text).toContain(
      '삭제를 요청하면 접수 후 30일 이내에 처리하고, 더 필요 없어진 정보는 지체 없이 파기해요.',
    );
    expect(text).toContain('수집한 정보는 마케팅에 활용하지 않아요.');
    expect(text).toContain(
      '신청 정보(이메일·이름·소개)와 연령 자기확인 여부·확인 시각: 수집·이용 동의',
    );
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

  it('keeps the full /privacy document free of unconfirmed wording and guaranteed deletion days', () => {
    renderAt('/privacy');
    // 공통 하단 고지(PublicNotice)까지 포함한 전체 본문을 검사한다.
    const body = document.body.textContent ?? '';
    // '예정이에요(운영 절차 준비 중)'은 검증 전 절차 표시로 허용한다.
    for (const phrase of ['확인 필요', '미실시', '검토 중', '게시일에 확정', '구현']) {
      expect(body).not.toContain(phrase);
    }
    // 처리 기한 30일(삭제 요청)은 Owner 기준이라 허용하고, 삭제·파기 기한을 보장하는 표현만 막는다.
    expect(body).not.toMatch(/\d+일 이내 (삭제|파기)/);
    expect(body).not.toContain('90일 이내 삭제');
    expect(body).not.toMatch(/연령 인증/);
    expect(body).toContain('support@ranikunlabs.com');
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
    // 접수 준비 중에는 신청 양식 대신 안내만 보이므로 체크박스가 없다. 링크가 체크박스를 늘리지 않는다.
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });
});
