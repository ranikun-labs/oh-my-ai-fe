import { describe, expect, it } from 'vitest';

import { legalDocumentTexts } from '../legal-document';
import { LEGAL_OWNER_FIELDS } from '../legal-owner-fields';
import baseline from './__fixtures__/rendered-text.json';
import { PRIVACY_DOCUMENT_1_0 } from './privacy-1.0';
import { PRIVACY_DOCUMENT_1_1 } from './privacy-1.1';
import { PRIVACY_DOCUMENT_1_2 } from './privacy-1.2';
import { TERMS_DOCUMENT_1_0 } from './terms-1.0';
import { TERMS_DOCUMENT_1_1 } from './terms-1.1';

// 분리 전(HEAD f0fbcd1의 빌더)이 만든 문서의 렌더링 텍스트 기준값이다. 분리 후에도 한 글자라도 달라지면 실패해야 한다.
const CASES = {
  'terms-1.0': TERMS_DOCUMENT_1_0,
  'terms-1.1': TERMS_DOCUMENT_1_1,
  'privacy-1.0': PRIVACY_DOCUMENT_1_0,
  'privacy-1.1': PRIVACY_DOCUMENT_1_1,
  'privacy-1.2': PRIVACY_DOCUMENT_1_2,
} as const;

describe('버전별 문서 파일의 렌더링 텍스트', () => {
  for (const [key, doc] of Object.entries(CASES)) {
    it(key + '은 분리 전 텍스트와 같다', () => {
      expect(legalDocumentTexts(doc.build(LEGAL_OWNER_FIELDS))).toEqual(
        (baseline as Record<string, string[]>)[key],
      );
    });
  }

  it('문서 메타의 버전 표기가 파일의 버전과 맞다', () => {
    for (const doc of Object.values(CASES)) {
      expect(doc.build(LEGAL_OWNER_FIELDS).meta.endsWith('버전 ' + doc.version)).toBe(true);
    }
  });
});
