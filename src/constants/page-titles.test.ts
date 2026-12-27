import { describe, expect, it } from 'vitest';

import { BASE_DOCUMENT_TITLE, documentTitleFor } from '@/constants/page-titles';

describe('documentTitleFor', () => {
  it('끝 슬래시가 있어도 없어도 같은 화면 제목을 준다', () => {
    expect(documentTitleFor('/login')).toBe('로그인 · Dev AI');
    expect(documentTitleFor('/login/')).toBe('로그인 · Dev AI');
    expect(documentTitleFor('/beta/signup/')).toBe('가입 · Dev AI');
    expect(documentTitleFor('/privacy/')).toBe('개인정보 처리방침 · Dev AI');
  });

  it('목록에 없는 주소와 루트는 기본 제목이다', () => {
    expect(documentTitleFor('/')).toBe(BASE_DOCUMENT_TITLE);
    expect(documentTitleFor('/no-such-page')).toBe(BASE_DOCUMENT_TITLE);
    expect(documentTitleFor('/no-such-page/')).toBe(BASE_DOCUMENT_TITLE);
  });
});
