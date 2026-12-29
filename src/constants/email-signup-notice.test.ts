// 이메일로만 가입하는 화면(RPL-673)의 문안이 스위치에 따라 나뉘는지 고정한다.
// 꺼진 빌드는 기존 문안과 같아야 하고(legal-hub-off.json이 처리방침 전체를 고정한다), 켜진 빌드는 아이디를 받는다고 쓰지 않는다.
import { describe, expect, it } from 'vitest';

import { EMAIL_ONLY_SIGNUP_NOTICE_ITEMS, SIGNUP_NOTICE } from './signup-notice';
import { buildPrivacyPolicy } from './privacy-policy';
import { LEGAL_OWNER_FIELDS } from './legal-owner-fields';

const OFF_ID_ROW = '아이디, 이메일, 비밀번호(원래 값은 저장하지 않음), 계정 번호';
const ON_ID_ROW =
  '아이디(직접 정한 아이디. 이메일로 가입하면 서버가 만든 내부 아이디이며 화면에 보이지 않습니다), 이메일, 비밀번호(원래 값은 저장하지 않음), 계정 번호';

const accountRow = (doc: ReturnType<typeof buildPrivacyPolicy>) => {
  const table = doc.sections[0].blocks.find((block) => block.kind === 'table');
  const row = table && table.kind === 'table' ? table.rows[0] : undefined;
  if (!row) throw new Error('가입·이용 행이 없습니다');
  return row[1];
};

describe('이메일로만 가입하는 화면의 처리방침 (스위치 꺼짐)', () => {
  it('꺼진 기본 처리방침의 가입·이용 행은 지금 문구 그대로다', () => {
    expect(accountRow(buildPrivacyPolicy(LEGAL_OWNER_FIELDS))).toContain(OFF_ID_ROW);
    expect(accountRow(buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: false }))).toContain(
      OFF_ID_ROW,
    );
    expect(accountRow(buildPrivacyPolicy(LEGAL_OWNER_FIELDS))).not.toContain('내부 아이디');
  });
});

describe('이메일로만 가입하는 화면의 처리방침 (스위치 켜짐)', () => {
  it('아이디 설명에 서버가 만든 내부 아이디와 "보이지 않습니다"가 같은 괄호 안에 있다', () => {
    const on = accountRow(buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: true }));
    expect(on).toContain(ON_ID_ROW);
    expect(on).toContain('서버가 만든 내부 아이디이며 화면에 보이지 않습니다');
  });

  it('본문은 가입·이용 행 한 칸만 다르고, 버전과 머리말 문장만 더 바뀐다', () => {
    const off = buildPrivacyPolicy(LEGAL_OWNER_FIELDS);
    const on = buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: true });
    expect(JSON.stringify(on.sections).replace(ON_ID_ROW, OFF_ID_ROW)).toBe(
      JSON.stringify(off.sections),
    );
    expect(on.meta).toContain('버전 1.1');
    expect(off.meta).toContain('버전 1.0');
    expect(off.meta).toBe('시행일: 2026-12-24 · 버전 1.0');
  });

  it('1.1 머리말은 아이디 설명의 변경 전·후를 나란히 적고, 시행 전 고정 문장을 둔다', () => {
    const on = buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: true });
    const first = on.intro[0];
    expect(first.kind === 'text' && first.text).toContain('변경 전(1.0): 아이디.');
    expect(first.kind === 'text' && first.text).toContain('변경 후(1.1): 아이디(직접 정한 아이디.');
    expect(
      on.intro.some(
        (b) =>
          b.kind === 'text' &&
          b.text.includes('시행일 전까지는 이 화면 맨 아래의 1.0이 적용됩니다'),
      ),
    ).toBe(true);
  });
});

describe('이메일로만 가입하는 화면의 가입 전 안내', () => {
  const receive = (items: readonly { label: string; text: string }[]) =>
    items.find((item) => item.label === '받는 정보:')?.text ?? '';

  it('받는 정보에 아이디가 없고 이메일과 비밀번호를 받는다', () => {
    const text = receive(EMAIL_ONLY_SIGNUP_NOTICE_ITEMS);
    expect(text).not.toContain('아이디');
    expect(text).toContain('이메일');
    expect(text).toContain('비밀번호');
  });

  it('나머지 항목은 기존 안내와 글자 하나까지 같다', () => {
    expect(EMAIL_ONLY_SIGNUP_NOTICE_ITEMS.slice(1)).toEqual(SIGNUP_NOTICE.items.slice(1));
  });

  it('꺼진 기본 안내의 받는 정보는 아이디를 그대로 적는다', () => {
    expect(receive(SIGNUP_NOTICE.items)).toContain('아이디');
  });
});
