import { describe, expect, it } from 'vitest';

import { legalDocumentTexts } from '../legal-document';
import { LEGAL_OWNER_FIELDS } from '../legal-owner-fields';
import { buildPrivacyPolicy } from '../privacy-policy';
import { buildHubPrivacyPolicy } from '../privacy-policy-hub';
import { buildTerms } from '../terms';
import baseline from './__fixtures__/rendered-text.json';
import { PRIVACY_DOCUMENT_1_0 } from './privacy-1.0';
import { PRIVACY_DOCUMENT_1_1 } from './privacy-1.1';
import { PRIVACY_DOCUMENT_1_2 } from './privacy-1.2';
import { TERMS_DOCUMENT_1_0 } from './terms-1.0';

const base = baseline as Record<string, string[]>;

// 게시한 스냅샷 파일(src/legal/*.json)이 그대로 화면에 나온다.
describe('게시한 파일을 그대로 보여 준다', () => {
  const SNAPSHOTS = {
    'terms-1.0': TERMS_DOCUMENT_1_0,
    'privacy-1.0': PRIVACY_DOCUMENT_1_0,
    'privacy-1.1': PRIVACY_DOCUMENT_1_1,
    'privacy-1.2': PRIVACY_DOCUMENT_1_2,
  } as const;
  for (const [key, doc] of Object.entries(SNAPSHOTS)) {
    it(key + ' 파일의 본문이 기준값과 같다', () => {
      expect(legalDocumentTexts(doc.build())).toEqual(base[key]);
    });
    it(key + ' 파일의 메타 버전 표기가 파일의 버전과 맞다', () => {
      expect(doc.build().meta.endsWith('버전 ' + doc.version)).toBe(true);
    });
  }
});

// 빌더의 현재 빌드 값(운영자 칸, 기록, 스위치)으로 만든 본문이 게시 파일과 다르면 실패한다.
// 값을 바꿨다면 새 버전 파일을 만들어야 한다. 게시한 파일을 고치지 않는다.
describe('빌드 값이 게시한 파일과 어긋나면 실패한다', () => {
  const BUILDS = {
    'terms-1.0': () => buildTerms(LEGAL_OWNER_FIELDS),
    'privacy-1.0': () => buildPrivacyPolicy(LEGAL_OWNER_FIELDS),
    'privacy-1.1': () => buildPrivacyPolicy(LEGAL_OWNER_FIELDS, { emailOnly: true }),
    'privacy-1.2': () => buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS),
  } as const;
  for (const [key, build] of Object.entries(BUILDS)) {
    it(key + ' 빌더 결과가 게시 파일 본문과 같다', () => {
      expect(legalDocumentTexts(build())).toEqual(base[key]);
    });
  }
});
