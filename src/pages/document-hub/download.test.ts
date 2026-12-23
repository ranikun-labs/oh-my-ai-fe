import { describe, expect, it } from 'vitest';

import { markdownFileName } from './download';

describe('markdownFileName', () => {
  it.each([
    ['1월 고객 설문 정리', '1월 고객 설문 정리.md'],
    ['../../etc/passwd', 'etc passwd.md'],
    ['a\\b:c*d?"e<f>g|h', 'a b c d e f g h.md'],
    ['줄\n바꿈\u0000', '줄 바꿈.md'],
    // 글자 방향을 뒤집는 문자
    ['보고서\u202Egnp.exe', '보고서 gnp.exe.md'],
    ['.env', 'env.md'],
    ['끝에 점...', '끝에 점.md'],
    ['CON', '_CON.md'],
    ['???', 'document.md'],
    ['README.md', 'README.md'],
    ['할 일.MD ', '할 일.md'],
    ['메모'.normalize('NFD'), '메모.md'],
  ])('turns %j into %j', (title, expected) => {
    expect(markdownFileName(title)).toBe(expected);
  });

  it('keeps a long name within file system limits without breaking a character', () => {
    const name = markdownFileName('😀가'.repeat(100));
    expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(204);
    expect(name).toMatch(/^(😀가)+😀?\.md$/u);
  });
});
