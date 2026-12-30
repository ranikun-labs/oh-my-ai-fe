// 법률 목록이 배포마다 바뀔 때 판정이 "변경 없음"으로 새지 않는지 시험한다(RPL-393).
// 이전 배포 버전은 옛 목록(20개), 새 버전은 새 목록(LEGAL_FILES)을 가진다. 기준 SHA와 새 SHA의 목록을 모두 본다.
import { describe, expect, it } from 'vitest';

import { LEGAL_FILES } from './legal-hash.mjs';
import { legalFilesFromSource, legalGateDecision } from './web-release-policy.mjs';

// 목록 교체 전(d066433까지) 옛 목록. 옛 배포 SHA의 legal-hash.mjs가 가진 목록과 같아야 한다.
const OLD_LIST = [
  'src/constants/document-hub-candidates.ts',
  'src/constants/document-hub-copy.ts',
  'src/components/beta/LegalDocumentView.tsx',
  'src/components/beta/PublicNotice.tsx',
  'src/components/beta/SignupNotice.tsx',
  'src/components/beta/TermsChangedNotice.tsx',
  'src/constants/document-hub-legal.ts',
  'src/constants/legal-document.ts',
  'src/constants/legal-owner-fields.ts',
  'src/constants/legal-periods.ts',
  'src/constants/privacy-policy-hub.ts',
  'src/constants/privacy-policy.ts',
  'src/constants/public-notice.ts',
  'src/constants/signup-notice.ts',
  'src/constants/terms-hub.ts',
  'src/constants/terms-version.ts',
  'src/constants/terms.ts',
  'src/pages/beta/PrivacyPolicyPage.tsx',
  'src/pages/beta/TermsPage.tsx',
  'src/styles/legal.css',
];
const src = (files) =>
  `export const LEGAL_FILES = [\n${files.map((f) => `  '${f}',`).join('\n')}\n];\n`;
const BASE = 'a'.repeat(40);
const gate = (over) =>
  legalGateDecision({
    baseSha: BASE,
    isAncestor: true,
    changedFiles: ['src/components/Foo.tsx'],
    baseSource: src(OLD_LIST),
    headSource: src(LEGAL_FILES),
    ...over,
  });

describe('목록 교체 배포의 법률 변경 판정(RPL-393)', () => {
  it('새 목록을 텍스트로 읽으면 현재 LEGAL_FILES 전체와 같다', () => {
    expect(legalFilesFromSource(src(LEGAL_FILES))).toEqual(LEGAL_FILES);
  });

  it('일반 화면 변경만 있으면 목록이 달라도 법률 변경이 아니다(기준선)', () => {
    expect(gate({}).legalChanged).toBe(false);
  });

  it('옛 목록에서 새 목록으로 바뀔 때 추가된 법률 문서 파일은 변경으로 본다', () => {
    const d = gate({
      changedFiles: ['src/legal/privacy-1.2.json'],
    });
    expect(d.legalChanged).toBe(true);
    expect(d.files).toEqual(['src/legal/privacy-1.2.json']);
  });

  it('목록 파일만 고쳐도(문서 파일 변경 없이) 변경으로 본다', () => {
    expect(gate({ changedFiles: ['scripts/legal-hash.mjs'] }).legalChanged).toBe(true);
  });

  it('승인 기록만 바뀌어도 변경으로 본다', () => {
    expect(gate({ changedFiles: ['scripts/legal-approved.json'] }).legalChanged).toBe(true);
  });

  it('새 목록에서 옛 목록으로 줄어들 때(목록에서 빠진 파일 삭제)도 변경으로 본다', () => {
    const d = gate({
      baseSource: src(LEGAL_FILES),
      headSource: src(OLD_LIST),
      changedFiles: ['src/legal/terms-1.0.json'],
    });
    expect(d.legalChanged).toBe(true);
  });

  it('새 목록을 읽지 못하면 변경으로 본다(모르면 필요하다)', () => {
    expect(gate({ headSource: 'export const OTHER = 1;' })).toMatchObject({
      legalChanged: true,
      reason: 'legal-list-unknown',
    });
  });
});
