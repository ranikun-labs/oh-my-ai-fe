import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { candidateLiterals } from '../../scripts/check-hub-off-bundle.mjs';
import {
  CANDIDATE_COPY,
  buildHubPrivacyPolicy,
  buildHubTerms,
  hubCandidate,
} from './document-hub-candidates';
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
      '탈퇴가 처리되면 글, 카테고리, 사용량을 지웁니다. 지우는 시점은 [확인 중]입니다.',
      '문서를 웹에서 하나씩 지우면 화면에서는 바로 사라지고, 문서 번호와 지운 시각만 담은 삭제 표시가 남습니다. 삭제 표시를 보관하는 기간은 [확인 중]입니다. 지운 문서는 운영 백업에 정해진 기간 남습니다. 그 기간과 되살릴 수 있는지는 [확인 중]입니다.',
      '지운 카테고리도 운영 백업에 남으며, 그 기간은 [확인 중]입니다.',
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
    expect(text).toContain('운영 백업에 정해진 기간 남습니다');
    expect(text).not.toContain('웹에서 지우면 바로 사라집니다');
  });

  it('says the deletion mark period and that deleted categories also stay in backups', () => {
    const text = JSON.stringify([buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS)]);
    expect(text).toContain('삭제 표시를 보관하는 기간은 [확인 중]');
    expect(text).toContain('지운 카테고리도 운영 백업에 남으며, 그 기간은 [확인 중]');
  });

  it('keeps the unknown backup period and deletion reversibility as unconfirmed', () => {
    const text = JSON.stringify([buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS)]);
    expect(text).not.toContain('지운 뒤 운영 백업에는 최대 35일');
    expect(text).not.toContain('지운 날부터 최대 35일 남습니다');
    expect(text).not.toContain('되돌릴 수 없습니다');
    expect(CANDIDATE_COPY.guideWho).toContain('서버가 막을 수 없어요');
  });
});
