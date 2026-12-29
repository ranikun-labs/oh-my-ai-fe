import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { candidateLiterals } from '../../scripts/check-hub-off-bundle.mjs';
import {
  CANDIDATE_COPY,
  HUB_PRIVACY_VERSION,
  buildHubPrivacyPolicy,
  buildHubTerms,
  hubCandidate,
} from './document-hub-candidates';
import { buildPrivacyPolicy } from './privacy-policy';
import { PUBLISHED_COPY, type CopyKey } from './document-hub-copy';
import { LEGAL_OWNER_FIELDS } from './legal-owner-fields';

const KEYS = Object.keys(PUBLISHED_COPY) as CopyKey[];
const SOURCE = readFileSync(path.resolve(__dirname, 'document-hub-candidates.ts'), 'utf8');

describe('document hub candidate copy (RPL-633)', () => {
  it.each(KEYS)('%s: candidate differs from the published text and never widens 100일', (key) => {
    expect(CANDIDATE_COPY[key]).not.toBe(PUBLISHED_COPY[key]);
    expect(CANDIDATE_COPY[key]).not.toContain('100일');
    expect(hubCandidate(key)).toBe(CANDIDATE_COPY[key]);
  });

  it('every candidate literal in the source is a bundle marker (no candidate is left out)', () => {
    const markers = candidateLiterals(SOURCE);
    const must = [
      ...Object.values(CANDIDATE_COPY),
      '24시간 뒤에는 새 요청으로 봅니다. 실제로 지워지기까지 며칠 더 걸릴 수 있습니다.',
      '문서 허브 호출 횟수 기록',
      '탈퇴가 처리되면 바로 글을 볼 수 없게 합니다. 글, 카테고리, 사용량은 탈퇴 처리한 날부터 5일(120시간) 안에 지웁니다. 지운 뒤 운영 백업에는 최대 35일 남을 수 있습니다. 백업을 복원하면 탈퇴한 이용자의 문서를 다시 지웁니다.',
      '문서를 웹에서 하나씩 지우면 화면에서 바로 볼 수 없게 되고, 문서 번호와 지운 시각만 담은 삭제 표시가 남습니다. 삭제 표시는 제목·본문 없이 40일 보관합니다. 지운 문서는 운영 백업에 최대 35일 남습니다. 백업을 되살리면, 되살아난 문서 가운데 이미 지운 것은 지운 기록을 보고 다시 지웁니다. 이 방법은 35일 안의 백업에서 작동합니다.',
      '지운 카테고리도 운영 백업에 최대 35일 남습니다.',
      '이용자가 글에 적은 다른 사람의 정보를 지우는 요청과 처리 방법은 [확인 중]입니다.',
      '처리방침이나 이용약관이 바뀌었을 때 기존 이용자에게 다시 동의를 받는지와 그 방법은 [확인 중]입니다.',
    ];
    for (const value of must) expect(markers).toContain(value);
    expect(markers.length).toBeGreaterThanOrEqual(must.length);
  });

  it('builds the candidate privacy policy and terms with the hub rows and the hub date slot', () => {
    const privacy = JSON.stringify(buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS));
    expect(privacy).toContain('문서 허브 호출 횟수 기록');
    expect(privacy).toContain(CANDIDATE_COPY.toolBullet);
    expect(privacy).toContain('시행일: [확인 중]');
    expect(JSON.stringify(buildHubTerms(LEGAL_OWNER_FIELDS))).toContain(CANDIDATE_COPY.termsUse);
  });

  it('termsDisconnect says the AI can read until the granted access ends', () => {
    expect(CANDIDATE_COPY.termsDisconnect).toContain('이미 받은 접근 권한이 끝난 뒤에는');
    expect(CANDIDATE_COPY.termsDisconnect).toContain('그 전에는 가능합니다');
  });

  it('says that a deleted document leaves a deletion mark and stays in backups for a period', () => {
    const text = JSON.stringify([buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS)]);
    expect(text).toContain('문서 번호와 지운 시각만 담은 삭제 표시가 남습니다');
    expect(text).toContain('운영 백업에 최대 35일 남습니다');
    expect(text).not.toContain('웹에서 지우면 바로 사라집니다');
  });

  it('states the confirmed deletion mark period (40일) and backup period (35일) for categories', () => {
    const text = JSON.stringify([buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS)]);
    expect(text).toContain('삭제 표시는 제목·본문 없이 40일 보관합니다');
    expect(text).toContain('지운 카테고리도 운영 백업에 최대 35일 남습니다');
  });

  it('states the confirmed 5-day withdrawal deletion and keeps only the restore-reversibility open', () => {
    const text = JSON.stringify([buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS)]);
    expect(text).toContain('5일(120시간) 안에 지웁니다');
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
    expect(HUB_PRIVACY_VERSION).toBe('1.2');
    expect(buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS).meta).toContain('버전 1.2');
    expect(buildPrivacyPolicy(LEGAL_OWNER_FIELDS).meta).toContain('버전 1.0');
  });
});
