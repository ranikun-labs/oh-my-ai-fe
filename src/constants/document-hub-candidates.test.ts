import { describe, expect, it } from 'vitest';

import {
  CANDIDATE_COPY,
  buildHubPrivacyPolicy,
  buildHubTerms,
  hubCandidate,
} from './document-hub-candidates';
import { PUBLISHED_COPY, type CopyKey } from './document-hub-copy';
import { LEGAL_OWNER_FIELDS } from './legal-owner-fields';

const KEYS = Object.keys(PUBLISHED_COPY) as CopyKey[];

describe('document hub candidate copy (RPL-633)', () => {
  it.each(KEYS)('%s: candidate differs from the published text and never widens 100일', (key) => {
    expect(CANDIDATE_COPY[key]).not.toBe(PUBLISHED_COPY[key]);
    expect(CANDIDATE_COPY[key]).not.toContain('100일');
    expect(hubCandidate(key)).toBe(CANDIDATE_COPY[key]);
  });

  it('builds the candidate privacy policy and terms with the hub rows', () => {
    const privacy = JSON.stringify(buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS));
    expect(privacy).toContain('문서 허브 호출 횟수 기록');
    expect(privacy).toContain(CANDIDATE_COPY.toolBullet);
    expect(JSON.stringify(buildHubTerms(LEGAL_OWNER_FIELDS))).toContain(CANDIDATE_COPY.termsUse);
  });
});
