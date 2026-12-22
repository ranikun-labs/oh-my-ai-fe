import { describe, expect, it } from 'vitest';

import { DEVAI_LOGIN_ID_PATTERN } from '@/constants/devai-auth';

// 서버 정본 DevAiLoginId.normalize(platform-services origin/dev)와 같은 경계 값을 쓴다.
// 화면은 입력을 trim한 뒤 이 패턴으로 검사하므로, 앞뒤 공백은 trim 후 값으로 판단한다(아래 마지막 케이스).
describe('DEVAI_LOGIN_ID_PATTERN: 서버 loginId 규칙과 같은 경계', () => {
  it.each([
    ['abcd', '최소 4자'],
    ['a'.repeat(32), '최대 32자'],
    ['ABcd', '대문자는 서버가 소문자로 바꾸므로 받는다'],
    ['Alice.Dev_01-x', '대소문자·구분자 혼합'],
    ['user01', '영문과 숫자'],
    ['a1b2', '숫자로 시작·끝'],
    ['a.b.c', '구분자 사이에 한 글자씩'],
  ])('허용: %s (%s)', (value) => {
    expect(DEVAI_LOGIN_ID_PATTERN.test(value)).toBe(true);
  });

  it.each([
    ['.ab1', '첫 글자가 구분자'],
    ['ab1.', '끝 글자가 구분자'],
    ['ab..cd', '구분자 연속'],
    ['ab_-cd', '서로 다른 구분자 연속'],
    ['al_-ice', '서로 다른 구분자 연속'],
    ['abc', '3자(최소 4자 미만)'],
    ['a'.repeat(33), '33자(최대 32자 초과)'],
    ['', '빈 값'],
    ['한글아이디', '한글'],
    ['alicé1', '비 ASCII 문자'],
    ['ａｌｉｃｅ', '전각 문자'],
    ['ali ce', '내부 공백'],
    ['ali\tce', '탭'],
    [' alice', '앞 공백(화면은 trim 후 검사하므로 이 패턴 단독으로는 거부)'],
    ['al@ice', '허용 밖 기호'],
    ['ali\n', '줄바꿈 포함'],
  ])('거부: %j (%s)', (value) => {
    expect(DEVAI_LOGIN_ID_PATTERN.test(value)).toBe(false);
  });

  it('화면이 trim한 값은 서버가 받는 값과 같다', () => {
    expect(DEVAI_LOGIN_ID_PATTERN.test(' abcd '.trim())).toBe(true);
  });
});
