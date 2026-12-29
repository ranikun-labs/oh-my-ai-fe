// 문서 허브 스위치가 꺼진 빌드의 처리방침·이용약관·가입 안내 출력이 공개된 문구와 글자 하나까지 같은지 고정한다(RPL-633).
// 기준은 허브 작업 전 origin/dev에서 뽑은 JSON(__fixtures__/legal-hub-off.json)이다.
import { describe, expect, it } from 'vitest';

import { SIGNUP_NOTICE_DOCUMENT } from '../../scripts/legal-fields-gate';
import baseline from './__fixtures__/legal-hub-off.json';
import { CANDIDATE_COPY } from './document-hub-candidates';
import { LEGAL_OWNER_FIELDS } from './legal-owner-fields';
import { buildPrivacyPolicy } from './privacy-policy';
import { HUB_PRIVACY_COPY } from './privacy-policy-hub';
import { buildTerms } from './terms';
import { HUB_TERMS_COPY } from './terms-hub';

describe('document hub off build keeps the published legal copy', () => {
  it('matches the baseline for privacy policy, terms and signup notice', () => {
    expect({
      privacy: buildPrivacyPolicy(LEGAL_OWNER_FIELDS),
      terms: buildTerms(LEGAL_OWNER_FIELDS),
      signupNotice: SIGNUP_NOTICE_DOCUMENT,
    }).toEqual(baseline);
  });

  it('never includes a candidate sentence in the default documents', () => {
    const text = JSON.stringify([
      buildPrivacyPolicy(LEGAL_OWNER_FIELDS),
      buildTerms(LEGAL_OWNER_FIELDS),
    ]);
    for (const value of Object.values({
      ...HUB_PRIVACY_COPY,
      ...HUB_TERMS_COPY,
      ...CANDIDATE_COPY,
    }))
      expect(text).not.toContain(value);
  });
});
