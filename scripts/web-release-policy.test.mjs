import { describe, expect, it } from 'vitest';

import { LEGAL_FILES } from './legal-hash.mjs';
import {
  activeVersions,
  autoRollbackDecision,
  hubProbePasses,
  isMainHead,
  isVersionId,
  parseChangedFiles,
  shouldSkipDeploy,
  singleLiveVersion,
  tagFromVersionView,
  uploadedVersionId,
} from './web-release-policy.mjs';

const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const ID_1 = '095f00a7-23a7-43b7-a227-e4c97cab5f22';
const ID_2 = '1a88955c-2fbd-4a72-9d9b-3ba1e59842f2';

describe('주소와 main 끝 확인', () => {
  it('main 끝과 같은 전체 SHA만 통과한다', () => {
    expect(isMainHead(SHA_A, SHA_A)).toBe(true);
    expect(isMainHead(SHA_A, SHA_B)).toBe(false);
    expect(isMainHead(SHA_A.slice(0, 10), SHA_A.slice(0, 10))).toBe(false);
    expect(isMainHead(null, SHA_A)).toBe(false);
  });

  it('version id는 UUID 형식만 통과한다', () => {
    expect(isVersionId(ID_1)).toBe(true);
    expect(isVersionId(ID_1.toUpperCase())).toBe(true);
    expect(isVersionId(`${ID_1} `)).toBe(false);
    expect(isVersionId('; rm -rf /')).toBe(false);
    expect(isVersionId('')).toBe(false);
  });
});

describe('허브 확인(실행 시각 기준, 빌드 로그와 무관)', () => {
  it('미인증 401만 통과하고 404·200·오류는 모두 막는다', () => {
    expect(hubProbePasses(401)).toBe(true);
    expect(hubProbePasses(404)).toBe(false);
    expect(hubProbePasses(200)).toBe(false);
    expect(hubProbePasses(0)).toBe(false);
  });
});

describe('version-upload 기록 읽기(wrangler 4.173.1 출력 구조)', () => {
  const line = (obj) => JSON.stringify(obj);

  it('version-upload 줄에서 version_id를 읽는다', () => {
    const text = [
      line({ type: 'other', version: 1 }),
      line({ type: 'version-upload', version: 1, worker_name: 'devai', version_id: ID_1 }),
    ].join('\n');
    expect(uploadedVersionId(text)).toBe(ID_1);
  });

  it('기록이 없거나 이름이 다르거나 UUID가 아니면 null이다', () => {
    expect(uploadedVersionId('')).toBeNull();
    expect(
      uploadedVersionId(line({ type: 'version-upload', worker_name: 'other', version_id: ID_1 })),
    ).toBeNull();
    expect(
      uploadedVersionId(line({ type: 'version-upload', worker_name: 'devai', version_id: 'x' })),
    ).toBeNull();
    expect(uploadedVersionId('not json\n')).toBeNull();
  });
});

describe('공개 version 읽기', () => {
  const status = {
    versions: [{ version_id: ID_1, percentage: 100 }],
  };

  it('100%로 공개 중인 version 하나를 찾는다', () => {
    expect(activeVersions(status)).toEqual([{ id: ID_1, percentage: 100 }]);
    expect(singleLiveVersion(status)).toBe(ID_1);
  });

  it('나뉘어 공개 중이면 현재 version을 모른다(null)', () => {
    const split = {
      versions: [
        { version_id: ID_1, percentage: 60 },
        { version_id: ID_2, percentage: 40 },
      ],
    };
    expect(singleLiveVersion(split)).toBeNull();
  });

  it('공개 중인 version이 없으면 null이다', () => {
    expect(singleLiveVersion({})).toBeNull();
    expect(singleLiveVersion({ versions: [] })).toBeNull();
  });

  it('version 보기 결과에서 tag(main SHA)를 읽고, 형식이 틀리면 null이다', () => {
    expect(tagFromVersionView({ annotations: { 'workers/tag': SHA_A } })).toBe(SHA_A);
    expect(tagFromVersionView({ annotations: { 'workers/tag': 'not-a-sha' } })).toBeNull();
    expect(tagFromVersionView({})).toBeNull();
  });
});

describe('같은 SHA 건너뛰기', () => {
  it('같은 SHA가 공개 중이면 자동 실행은 건너뛴다', () => {
    expect(shouldSkipDeploy({ liveTag: SHA_A, sha: SHA_A, manualRelease: false })).toBe(true);
  });

  it('수동 release면 같은 SHA여도 다시 올린다', () => {
    expect(shouldSkipDeploy({ liveTag: SHA_A, sha: SHA_A, manualRelease: true })).toBe(false);
  });

  it('다른 SHA이거나 현재 tag를 모르면 건너뛰지 않는다', () => {
    expect(shouldSkipDeploy({ liveTag: SHA_B, sha: SHA_A, manualRelease: false })).toBe(false);
    expect(shouldSkipDeploy({ liveTag: null, sha: SHA_A, manualRelease: false })).toBe(false);
  });
});

describe('자동 되돌리기 제외 조건', () => {
  it('직전 SHA를 모르면 되돌리지 않는다', () => {
    expect(autoRollbackDecision({ prevSha: null, changedFiles: [] })).toEqual({
      allowed: false,
      reason: 'prev-sha-unknown',
    });
    expect(autoRollbackDecision({ prevSha: 'abc', changedFiles: [] }).allowed).toBe(false);
  });

  it('diff를 읽지 못하면 되돌리지 않는다', () => {
    expect(autoRollbackDecision({ prevSha: SHA_A, changedFiles: null }).allowed).toBe(false);
  });

  it('법률 문구 파일(LEGAL_FILES) 중 하나라도 바뀌었으면 되돌리지 않는다', () => {
    for (const file of LEGAL_FILES) {
      expect(autoRollbackDecision({ prevSha: SHA_A, changedFiles: [file] })).toEqual({
        allowed: false,
        reason: 'legal-files-changed',
      });
    }
  });

  it('src/lib/beta-api 또는 src/lib/devai-auth가 바뀌었으면 되돌리지 않는다', () => {
    for (const file of ['src/lib/beta-api/login.ts', 'src/lib/devai-auth/session.ts']) {
      expect(autoRollbackDecision({ prevSha: SHA_A, changedFiles: ['src/a.ts', file] })).toEqual({
        allowed: false,
        reason: 'beta-api-or-auth-changed',
      });
    }
  });

  it('그 밖의 변경만 있으면 직전 version으로 되돌린다', () => {
    expect(
      autoRollbackDecision({
        prevSha: SHA_A,
        changedFiles: ['src/pages/Home.tsx', 'src/lib/beta-api-like/other.ts'],
      }),
    ).toEqual({ allowed: true, reason: 'ok' });
  });

  it('diff 줄 파싱은 빈 줄을 버린다', () => {
    expect(parseChangedFiles('a.ts\n\nb.ts\n')).toEqual(['a.ts', 'b.ts']);
    expect(parseChangedFiles(undefined)).toEqual([]);
  });
});
