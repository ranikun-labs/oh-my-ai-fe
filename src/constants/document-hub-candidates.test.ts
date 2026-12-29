import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { candidateLiterals } from '../../scripts/check-hub-off-bundle.mjs';
import { DOCUMENT_HUB_LEGAL } from './document-hub-legal';
import { HUB_PRIVACY_COPY } from './privacy-policy-hub';
import { buildHubTerms, HUB_TERMS_COPY } from './terms-hub';
import { CANDIDATE_COPY, buildHubPrivacyPolicy, hubCandidate } from './document-hub-candidates';
import { buildPrivacyPolicy } from './privacy-policy';
import { PUBLISHED_COPY, type CopyKey } from './document-hub-copy';
import { LEGAL_OWNER_FIELDS } from './legal-owner-fields';

const ALL_COPY: Partial<Record<CopyKey, string>> = {
  ...HUB_PRIVACY_COPY,
  ...HUB_TERMS_COPY,
  ...CANDIDATE_COPY,
};
const SOURCE = ['document-hub-candidates.ts', 'privacy-policy-hub.ts', 'terms-hub.ts']
  .map((name) => readFileSync(path.resolve(__dirname, name), 'utf8'))
  .join('\n');
// 법률 확인으로 기간이 확정됐다고 가정한 기록. 문장이 확정값으로 읽히는지 볼 때만 쓴다.
const CONFIRMED = {
  ...DOCUMENT_HUB_LEGAL,
  periods: {
    backup: { days: 35, confirmed: true },
    withdrawal: { days: 5, confirmed: true },
    deletionMark: { days: 40, confirmed: true },
  },
};

const KEYS = Object.keys(ALL_COPY) as CopyKey[];

describe('document hub candidate copy (RPL-633)', () => {
  it.each(KEYS)('%s: candidate differs from the published text and never widens 100일', (key) => {
    expect(ALL_COPY[key]).not.toBe(PUBLISHED_COPY[key]);
    expect(ALL_COPY[key]).not.toContain('100일');
  });

  it('hubCandidate returns the guide and connect copy', () => {
    expect(hubCandidate('guideLead')).toBe(CANDIDATE_COPY.guideLead);
  });

  it('AI access to saved documents is never written as something that works today', () => {
    for (const text of [
      HUB_PRIVACY_COPY.aiDelivery,
      JSON.stringify(buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS).sections[0]),
      HUB_TERMS_COPY.termsUse,
      CANDIDATE_COPY.guideWho,
      CANDIDATE_COPY.guideRole,
    ]) {
      expect(text).toMatch(/글 기능이 열린 뒤/);
      expect(text).toMatch(/문서 권한을 따로 허용한 때에만/);
    }
    expect(CANDIDATE_COPY.guideLead).not.toMatch(/AI가[^.]*글을/);
  });

  it('every candidate literal in the source is a bundle marker (no candidate is left out)', () => {
    const markers = candidateLiterals(SOURCE);
    const must = [
      ...Object.values(ALL_COPY),
      '24시간 뒤에는 새 요청으로 봅니다. 실제로 지워지기까지 며칠 더 걸릴 수 있습니다.',
      '문서 허브 호출 횟수 기록',
      '탈퇴가 처리되면 바로 글을 볼 수 없게 합니다. 글, 카테고리, 사용량을 지우는 기한은 [확인 중]입니다. 지운 뒤 운영 백업에는 최대 {백업} 남을 수 있습니다. 백업을 복원하면 탈퇴한 이용자의 문서를 다시 지웁니다.',
      '문서를 웹에서 하나씩 지우면 화면에서 바로 볼 수 없게 되고, 문서 번호와 지운 시각만 담은 삭제 표시가 남습니다. 삭제 표시는 제목·본문 없이 {삭제표시} 보관합니다. 지운 문서는 운영 백업에 최대 {백업} 남습니다. 백업을 되살리면, 되살아난 문서 가운데 이미 지운 것은 지운 기록을 보고 다시 지웁니다. 이 방법은 {백업} 안의 백업에서 작동합니다.',
      '지운 카테고리도 운영 백업에 최대 {백업} 남습니다.',
      '이용자가 글에 적은 다른 사람의 정보를 지우는 요청과 처리 방법은 [확인 중]입니다.',
      '기존 이용자에게 이 안내를 확인받는 방법과 기록은 [확인 중]입니다.',
    ];
    for (const value of must) expect(markers).toContain(value);
    expect(markers.length).toBeGreaterThanOrEqual(must.length);
  });

  it('builds the candidate privacy policy and terms with the hub rows and the hub date slot', () => {
    const privacy = JSON.stringify(buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS));
    expect(privacy).toContain('문서 허브 호출 횟수 기록');
    expect(privacy).toContain(HUB_PRIVACY_COPY.toolBullet);
    expect(privacy).toContain('시행일: [확인 중]');
    expect(JSON.stringify(buildHubTerms(LEGAL_OWNER_FIELDS))).toContain(HUB_TERMS_COPY.termsUse);
  });

  it('termsDisconnect says the AI can read until the granted access ends', () => {
    expect(HUB_TERMS_COPY.termsDisconnect).toContain('글 기능이 열린 뒤에');
    expect(HUB_TERMS_COPY.termsDisconnect).toContain('이미 받은 접근 권한이 끝날 때까지');
  });

  it('says that a deleted document leaves a deletion mark and stays in backups for a period', () => {
    const text = JSON.stringify([buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, CONFIRMED)]);
    expect(text).toContain('문서 번호와 지운 시각만 담은 삭제 표시가 남습니다');
    expect(text).toContain('운영 백업에 최대 35일 남습니다');
    expect(text).not.toContain('웹에서 지우면 바로 사라집니다');
  });

  it('states the confirmed deletion mark period (40일) and backup period (35일) for categories', () => {
    const text = JSON.stringify([buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, CONFIRMED)]);
    expect(text).toContain('삭제 표시는 제목·본문 없이 40일 보관합니다');
    expect(text).toContain('지운 카테고리도 운영 백업에 최대 35일 남습니다');
  });

  it('makes no 5-day deletion promise and never calls the notice step 동의', () => {
    const text = JSON.stringify([buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS, CONFIRMED)]);
    expect(text).not.toContain('5일 안에 지웁니다');
    expect(text).toContain('지우는 기한은 [확인 중]입니다');
    expect(readFileSync(path.resolve(__dirname, 'privacy-policy-hub.ts'), 'utf8')).not.toContain(
      '동의',
    );
    expect(text).not.toContain('법적 삭제 기한');
    expect(text).not.toContain('7일');
    expect(text).toContain('되살아난 문서 가운데 이미 지운 것은 지운 기록을 보고 다시 지웁니다');
    expect(text).toContain('1.2에서 바뀐 점');
    expect(text).not.toContain('되돌릴 수 없습니다');
    expect(CANDIDATE_COPY.guideWho).toContain('서버가 막을 수 없어요');
  });
});

describe('document hub privacy candidate version (RPL-633 v2)', () => {
  it('the candidate is version 1.2 and the published policy stays 1.0 on its own path', () => {
    expect(buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS).meta).toContain('버전 1.2');
    expect(buildPrivacyPolicy(LEGAL_OWNER_FIELDS).meta).toContain('버전 1.0');
  });
});
