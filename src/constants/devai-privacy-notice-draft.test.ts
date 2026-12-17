import { DEVAI_PRIVACY_NOTICE_DRAFT } from '@/constants/devai-privacy-notice-draft';

// 테스트 파일을 뺀 모든 소스를 문자열로 읽어 초안을 import하는 곳이 없는지 본다.
const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('개인정보 고지 초안', () => {
  it('목적과 수신 범위를 담고 미게시 상태다', () => {
    expect(DEVAI_PRIVACY_NOTICE_DRAFT.status).toContain('NOT_PUBLISHED');
    expect(DEVAI_PRIVACY_NOTICE_DRAFT.purposes.join(' ')).toContain('이메일 인증 메일 발송');
    expect(DEVAI_PRIVACY_NOTICE_DRAFT.mailRecipientScope).toContain('가입');
  });

  it('어떤 화면·컴포넌트도 초안을 import하지 않는다(화면 노출 금지)', () => {
    const files = Object.keys(sources);
    expect(files.length).toBeGreaterThan(50);
    const offenders = files.filter(
      (file) =>
        !file.endsWith('devai-privacy-notice-draft.ts') &&
        sources[file].includes('devai-privacy-notice-draft'),
    );
    expect(offenders).toEqual([]);
  });
});
