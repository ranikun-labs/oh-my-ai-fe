import { describe, expect, it } from 'vitest';

import { LEGAL_FILES } from './legal-hash.mjs';
import {
  legalFilesFromSource,
  latestSuccessSha,
  rollbackDecision,
  successCandidates,
  verifiedDeploySuccess,
  legalContentMatch,
  serverLegalDecision,
  parseLegalCurrent,
  mergeStatusPages,
  STATUS_MAX_PAGES,
  legalDocPath,
  bytesSha256,
  webLegalFacts,
  serverLegalRollbackAllowed,
  legalGateDecision,
} from './web-release-policy.mjs';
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

const SRC = (files) =>
  `export const LEGAL_FILES = [\n${files.map((f) => `  '${f}',`).join('\n')}\n];\n`;
const HEAD_SRC = SRC(LEGAL_FILES);
const BASE = 'a'.repeat(40);
const gate = (over) =>
  legalGateDecision({
    baseSha: BASE,
    isAncestor: true,
    changedFiles: ['src/components/Foo.tsx'],
    baseSource: HEAD_SRC,
    headSource: HEAD_SRC,
    ...over,
  });

describe('법률 목록 텍스트 읽기(실행 없이)', () => {
  it('현재 legal-hash.mjs의 LEGAL_FILES 전체를 같은 순서로 읽는다', () => {
    expect(legalFilesFromSource(HEAD_SRC)).toEqual(LEGAL_FILES);
    expect(LEGAL_FILES.length).toBe(20);
  });
  it('목록이 없거나 깨졌으면 null', () => {
    expect(legalFilesFromSource(undefined)).toBeNull();
    expect(legalFilesFromSource('export const OTHER = 1;')).toBeNull();
    expect(legalFilesFromSource('export const LEGAL_FILES = [];')).toBeNull();
  });
});

describe('기준 배포 SHA 고르기', () => {
  it('최신순에서 최신 상태가 success인 첫 배포의 SHA를 쓴다', () => {
    const deps = [
      { id: 3, sha: 'c'.repeat(40) },
      { id: 2, sha: 'b'.repeat(40) },
      { id: 1, sha: 'a'.repeat(40) },
    ];
    expect(latestSuccessSha(deps, { 3: 'failure', 2: 'success', 1: 'success' })).toBe(
      'b'.repeat(40),
    );
  });
  it('success가 없으면 null(기준 모름)', () => {
    expect(latestSuccessSha([{ id: 1, sha: BASE }], { 1: 'in_progress' })).toBeNull();
    expect(latestSuccessSha([], {})).toBeNull();
    expect(latestSuccessSha(undefined, undefined)).toBeNull();
  });
});

describe('법률 승인 판정(legalGateDecision)', () => {
  it('일반 코드 변경은 승인 없음', () => {
    expect(gate({})).toMatchObject({ legalChanged: false, reason: 'no-legal-change' });
  });
  it('법률 문서만 바꾸면(해시 파일은 그대로) 승인 필요', () => {
    const d = gate({ changedFiles: [LEGAL_FILES[0]] });
    expect(d).toMatchObject({
      legalChanged: true,
      reason: 'legal-file-changed',
      files: [LEGAL_FILES[0]],
    });
  });
  it('문서와 기준 파일을 같은 변경에 함께 넣어도 승인 필요(우회 차단)', () => {
    const d = gate({ changedFiles: [LEGAL_FILES[0], 'scripts/legal-approved.json'] });
    expect(d.legalChanged).toBe(true);
    expect(d.files).toEqual([LEGAL_FILES[0], 'scripts/legal-approved.json']);
  });
  it('기준 파일 해시 코드만 바꿔도 승인 필요', () => {
    expect(gate({ changedFiles: ['scripts/legal-hash.mjs'] }).legalChanged).toBe(true);
  });
  it('목록에서 파일을 뺀 변경도 승인 필요(기준 쪽 목록 포함)', () => {
    const headWithout = SRC(LEGAL_FILES.slice(1));
    const removed = LEGAL_FILES[0];
    const d = gate({ changedFiles: [removed], headSource: headWithout });
    expect(d).toMatchObject({ legalChanged: true, reason: 'legal-file-changed' });
  });
  it('목록 밖 파일은 법률 변경이 아니다', () => {
    expect(gate({ changedFiles: ['src/constants/routes.ts'] }).legalChanged).toBe(false);
  });
  it('기준 SHA를 모르면 승인 필요', () => {
    expect(gate({ baseSha: null })).toMatchObject({ legalChanged: true, reason: 'base-unknown' });
    expect(gate({ baseSha: 'xyz' })).toMatchObject({ legalChanged: true, reason: 'base-unknown' });
  });
  it('기준이 조상 커밋이 아니면 승인 필요', () => {
    expect(gate({ isAncestor: false })).toMatchObject({
      legalChanged: true,
      reason: 'base-not-ancestor',
    });
    expect(gate({ isAncestor: undefined })).toMatchObject({ legalChanged: true });
  });
  it('변경 목록을 못 읽으면 승인 필요', () => {
    expect(gate({ changedFiles: null })).toMatchObject({
      legalChanged: true,
      reason: 'diff-unknown',
    });
  });
  it('기준이나 현재 목록을 텍스트로 못 읽으면 승인 필요', () => {
    expect(gate({ baseSource: null })).toMatchObject({
      legalChanged: true,
      reason: 'legal-list-unknown',
    });
    expect(gate({ headSource: 'broken' })).toMatchObject({
      legalChanged: true,
      reason: 'legal-list-unknown',
    });
  });
  it('수동 release는 항상 승인 필요', () => {
    expect(gate({ manualRelease: true })).toMatchObject({
      legalChanged: true,
      reason: 'manual-release',
    });
  });
  it('되돌리기 뒤처럼 기준이 없으면 승인 필요', () => {
    expect(gate({ baseSha: null, changedFiles: [] }).legalChanged).toBe(true);
  });
});

describe('되돌리기 법률 적합성 판정(MAJOR-01, RPL-393)', () => {
  const T = 'b'.repeat(40); // 되돌릴 대상 SHA
  const L = 'c'.repeat(40); // 현재 공개 SHA
  const ok = {
    versionFound: true,
    targetTag: T,
    isAncestor: true,
    hasSuccessRecord: true,
    liveTag: L,
    legalMatch: 'match',
    serverLegalMatch: 'match',
  };
  const decide = (over) => rollbackDecision({ ...ok, ...over });

  it('정상 version은 통과한다', () => {
    expect(decide({})).toEqual({ allowed: true, reason: 'ok' });
  });
  it('없는 version이면 차단', () => {
    expect(decide({ versionFound: false })).toMatchObject({
      allowed: false,
      reason: 'version-missing',
    });
  });
  it('태그가 없거나 형식이 틀리면 차단', () => {
    expect(decide({ targetTag: null })).toMatchObject({ allowed: false, reason: 'tag-invalid' });
    expect(decide({ targetTag: 'abc' })).toMatchObject({ allowed: false, reason: 'tag-invalid' });
  });
  it('main의 조상이 아니면 차단', () => {
    expect(decide({ isAncestor: false })).toMatchObject({ allowed: false, reason: 'not-ancestor' });
    expect(decide({ isAncestor: undefined })).toMatchObject({
      allowed: false,
      reason: 'not-ancestor',
    });
  });
  it('devai-web 성공 배포 기록이 없으면(자동 배포 이전 옛 버전) 차단', () => {
    expect(decide({ hasSuccessRecord: false })).toMatchObject({
      allowed: false,
      reason: 'no-success-record',
    });
  });
  it('현재 공개 버전을 모르면 차단', () => {
    expect(decide({ liveTag: null })).toMatchObject({ allowed: false, reason: 'live-unknown' });
    expect(decide({ liveTag: 'xyz' })).toMatchObject({ allowed: false, reason: 'live-unknown' });
  });
  it('법률 문구가 현재 공개와 다르면 차단', () => {
    expect(decide({ legalMatch: 'mismatch' })).toMatchObject({
      allowed: false,
      reason: 'legal-mismatch',
    });
  });
  it('법률 비교를 못 하면(조회 실패·파일 없음) 차단', () => {
    expect(decide({ legalMatch: 'unknown' })).toMatchObject({
      allowed: false,
      reason: 'legal-unknown',
    });
    expect(decide({ legalMatch: undefined })).toMatchObject({
      allowed: false,
      reason: 'legal-unknown',
    });
  });
  it('조회 실패(version 조회 결과 없음)는 차단', () => {
    expect(decide({ versionFound: undefined })).toMatchObject({
      allowed: false,
      reason: 'version-missing',
    });
  });
});

describe('법률 문구 내용 비교(legalContentMatch)', () => {
  const list = ['a.ts', 'b.ts'];
  it('같은 목록·같은 내용은 match', () => {
    expect(
      legalContentMatch(list, { 'a.ts': 'x', 'b.ts': 'y' }, list, { 'a.ts': 'x', 'b.ts': 'y' }),
    ).toBe('match');
  });
  it('내용이 다르면 mismatch', () => {
    expect(
      legalContentMatch(list, { 'a.ts': 'x', 'b.ts': 'y' }, list, { 'a.ts': 'x', 'b.ts': 'z' }),
    ).toBe('mismatch');
  });
  it('목록이 달라 한쪽에만 있는 파일이 있으면 unknown(차단)', () => {
    expect(
      legalContentMatch(['a.ts', 'b.ts'], { 'a.ts': 'x', 'b.ts': 'y' }, ['a.ts'], { 'a.ts': 'x' }),
    ).toBe('unknown');
  });
  it('읽지 못한 파일이 있으면 unknown', () => {
    expect(legalContentMatch(list, { 'a.ts': 'x' }, list, { 'a.ts': 'x', 'b.ts': 'y' })).toBe(
      'unknown',
    );
  });
});
describe('배포 성공 이력 판정(RPL-393 MAJOR-01 보완)', () => {
  const T = 'b'.repeat(40);
  const deployJob = (sha, conclusion = 'success') => ({
    name: 'deploy',
    conclusion,
    head_sha: sha,
  });
  const rollbackJob = (sha) => ({ name: 'rollback', conclusion: 'success', head_sha: sha });
  const run = (id) => `https://github.com/o/r/actions/runs/${id}`;

  it('성공 상태 후보는 이력 전체에서 모은다(이후 inactive로 바뀐 기록도 포함)', () => {
    const deps = [{ id: 7, sha: T }];
    const statuses = {
      7: [
        { state: 'inactive', log_url: run(11) },
        { state: 'success', log_url: run(11) },
        { state: 'in_progress', log_url: run(10) },
      ],
    };
    expect(successCandidates(deps, statuses)).toEqual([{ deploymentSha: T, runId: '11' }]);
  });

  it('성공 이력이 inactive로 바뀌었어도 deploy job 성공이면 통과한다', () => {
    const cands = successCandidates([{ id: 7, sha: T }], {
      7: [{ state: 'success', log_url: run(11) }],
    });
    expect(verifiedDeploySuccess(T, cands, { 11: [deployJob(T)] })).toBe(true);
  });

  it('rollback job이 만든 success만 있으면 차단', () => {
    const cands = successCandidates([{ id: 8, sha: T }], {
      8: [{ state: 'success', log_url: run(12) }],
    });
    expect(verifiedDeploySuccess(T, cands, { 12: [rollbackJob(T)] })).toBe(false);
  });

  it('deploy job이 실패했고 success 기록도 없으면 차단', () => {
    const cands = successCandidates([{ id: 9, sha: T }], {
      9: [{ state: 'failure', log_url: run(13) }],
    });
    expect(cands).toEqual([]);
    expect(verifiedDeploySuccess(T, cands, { 13: [deployJob(T, 'failure')] })).toBe(false);
  });

  it('deploy job의 conclusion이 success가 아니면 차단', () => {
    const cands = successCandidates([{ id: 9, sha: T }], {
      9: [{ state: 'success', log_url: run(14) }],
    });
    expect(verifiedDeploySuccess(T, cands, { 14: [deployJob(T, 'cancelled')] })).toBe(false);
  });

  it('job의 head_sha가 대상 SHA와 다르면 차단', () => {
    const cands = successCandidates([{ id: 9, sha: T }], {
      9: [{ state: 'success', log_url: run(15) }],
    });
    expect(verifiedDeploySuccess(T, cands, { 15: [deployJob('c'.repeat(40))] })).toBe(false);
  });

  it('실행 job을 읽지 못했거나 실행 주소가 없으면 차단', () => {
    const cands = successCandidates([{ id: 9, sha: T }], {
      9: [{ state: 'success', log_url: 'https://example.invalid/x' }],
    });
    expect(cands).toEqual([{ deploymentSha: T, runId: null }]);
    expect(verifiedDeploySuccess(T, cands, {})).toBe(false);
    const ok = successCandidates([{ id: 9, sha: T }], {
      9: [{ state: 'success', log_url: run(16) }],
    });
    expect(verifiedDeploySuccess(T, ok, { 16: null })).toBe(false);
  });

  it('성공 기록 조회 실패는 판정 전에 차단한다', () => {
    expect(
      rollbackDecision({
        versionFound: true,
        targetTag: T,
        isAncestor: true,
        hasSuccessRecord: true,
        liveTag: 'c'.repeat(40),
        legalMatch: 'match',
        lookupOk: false,
      }),
    ).toEqual({ allowed: false, reason: 'lookup-failed' });
  });
});

describe('서버 유효 법률과 대상 웹의 일치(PR 128 MAJOR-01)', () => {
  const H1 = 'a'.repeat(64);
  const H2 = 'b'.repeat(64);
  const server = (over = {}) => ({
    terms: { version: '1.0', effectiveAt: '2026-12-24T00:00:00+09:00', sha256: H1, reagree: true },
    privacy: { version: '1.2', effectiveAt: '2026-12-30T17:00:00+09:00', sha256: H2 },
    ...over,
  });
  const webSame = {
    termsVersion: '1.0',
    termsSha256: H1,
    privacyVersion: '1.2',
    privacySha256: H2,
  };

  it('서버 1.2·웹 1.1 상황은 차단된다(버전 다름)', () => {
    const s = server({ privacy: { version: '1.2', effectiveAt: 'x', sha256: H2 } });
    const web = { ...webSame, privacyVersion: '1.1' };
    expect(serverLegalDecision({ status: 'ok', server: s, web })).toBe('mismatch');
  });
  it('버전은 같고 해시만 다르면 차단된다', () => {
    const s = server({ terms: { version: '1.0', effectiveAt: 'x', sha256: H2, reagree: true } });
    expect(serverLegalDecision({ status: 'ok', server: s, web: webSame })).toBe('mismatch');
  });
  it('웹 쪽 해시를 얻을 수 없으면 unknown(차단)', () => {
    expect(
      serverLegalDecision({
        status: 'ok',
        server: server(),
        web: { ...webSame, termsSha256: null },
      }),
    ).toBe('unknown');
  });
  it('버전과 해시가 모두 같으면 match', () => {
    expect(serverLegalDecision({ status: 'ok', server: server(), web: webSame })).toBe('match');
  });
  it('404(기존 방식)는 server-404로 차단된다', () => {
    expect(serverLegalDecision({ status: 'http-404', server: null, web: webSame })).toBe(
      'server-404',
    );
  });
  it('503은 server-503으로 차단된다', () => {
    expect(serverLegalDecision({ status: 'http-503', server: null, web: webSame })).toBe(
      'server-503',
    );
  });
  it('시간 초과는 server-timeout으로 차단된다', () => {
    expect(serverLegalDecision({ status: 'timeout', server: null, web: webSame })).toBe(
      'server-timeout',
    );
  });
  it('형식이 틀리면 server-format으로 차단된다', () => {
    expect(parseLegalCurrent({ terms: { version: '1.0' } })).toBeNull();
    expect(parseLegalCurrent(null)).toBeNull();
    expect(serverLegalDecision({ status: 'ok', server: null, web: webSame })).toBe('server-format');
    const ok = parseLegalCurrent({
      terms: { version: '1.0', effectiveAt: 'x', sha256: H1 },
      privacy: { version: '1.2', effectiveAt: 'x', sha256: H2 },
    });
    expect(ok).toEqual({
      terms: { version: '1.0', sha256: H1 },
      privacy: { version: '1.2', sha256: H2 },
    });
  });
  it('rollbackDecision은 서버 판정이 match가 아니면 차단한다', () => {
    const base = {
      versionFound: true,
      targetTag: 'b'.repeat(40),
      isAncestor: true,
      hasSuccessRecord: true,
      liveTag: 'c'.repeat(40),
      legalMatch: 'match',
      lookupOk: true,
      historyTruncated: false,
    };
    expect(rollbackDecision({ ...base, serverLegalMatch: 'match' })).toEqual({
      allowed: true,
      reason: 'ok',
    });
    expect(rollbackDecision({ ...base, serverLegalMatch: 'mismatch' })).toMatchObject({
      allowed: false,
      reason: 'server-legal-mismatch',
    });
    expect(rollbackDecision({ ...base, serverLegalMatch: 'server-404' })).toMatchObject({
      allowed: false,
      reason: 'server-404',
    });
    expect(rollbackDecision({ ...base })).toMatchObject({
      allowed: false,
      reason: 'server-legal-unknown',
    });
  });
});

describe('배포 상태 이력 페이지(PR 128 MINOR-01)', () => {
  const T = 'b'.repeat(40);
  const full = (n) =>
    Array.from({ length: n }, (_, i) => ({
      state: 'in_progress',
      log_url: `https://github.com/o/r/actions/runs/${1000 + i}`,
    }));

  it('101건째 success를 읽는다(100건 페이지 + 1건)', () => {
    const page1 = full(100);
    const page2 = [{ state: 'success', log_url: 'https://github.com/o/r/actions/runs/77' }];
    const merged = mergeStatusPages([page1, page2]);
    expect(merged).toEqual({ items: [...page1, ...page2], truncated: false, ok: true });
    const cands = successCandidates([{ id: 1, sha: T }], { 1: merged.items });
    expect(cands).toEqual([{ deploymentSha: T, runId: '77' }]);
    expect(
      verifiedDeploySuccess(T, cands, {
        77: [{ name: 'deploy', conclusion: 'success', head_sha: T }],
      }),
    ).toBe(true);
  });
  it('상한(5페이지)까지 꽉 찼으면 truncated로 표시한다', () => {
    const pages = Array.from({ length: STATUS_MAX_PAGES }, () => full(100));
    expect(mergeStatusPages(pages).truncated).toBe(true);
  });
  it('한 페이지라도 읽지 못하면 ok가 false다', () => {
    expect(mergeStatusPages([full(3), null]).ok).toBe(false);
  });
  it('잘린 이력은 history-truncated로 차단한다', () => {
    const base = {
      versionFound: true,
      targetTag: T,
      isAncestor: true,
      hasSuccessRecord: true,
      liveTag: 'c'.repeat(40),
      legalMatch: 'match',
      serverLegalMatch: 'match',
      lookupOk: true,
    };
    expect(rollbackDecision({ ...base, historyTruncated: true })).toMatchObject({
      allowed: false,
      reason: 'history-truncated',
    });
  });
});

describe('서버 버전과 대상 SHA 원본 파일 바이트 일치(PR 128 보완 3)', () => {
  const T = 'b'.repeat(40);
  const sha = (text) => bytesSha256(Buffer.from(text));
  const serverBody = (termsText, privacyText, over = {}) => ({
    serverTime: '2026-12-30T10:00:00+09:00',
    terms: {
      version: '1.0',
      effectiveAt: '2026-12-24T00:00:00+09:00',
      sha256: sha(termsText),
      reagree: true,
    },
    privacy: { version: '1.2', effectiveAt: '2026-12-30T17:00:00+09:00', sha256: sha(privacyText) },
    upcoming: [],
    ...over,
  });
  const facts = (server, termsBytes, privacyBytes, moduleOk = true) =>
    webLegalFacts({ server, termsBytes, privacyBytes, moduleOk });
  const decide = (server, f) => serverLegalDecision({ status: 'ok', server, web: f });

  it('문서 경로는 엄격한 숫자 버전만 쓴다', () => {
    expect(legalDocPath('terms', '1.0')).toBe('src/legal/terms-1.0.json');
    expect(legalDocPath('privacy', '1.2')).toBe('src/legal/privacy-1.2.json');
    expect(legalDocPath('terms', '../x')).toBeNull();
    expect(legalDocPath('terms', '1.0/../../etc')).toBeNull();
    expect(legalDocPath('terms', '1')).toBeNull();
    expect(legalDocPath('privacy', '1.2.3')).toBeNull();
    expect(legalDocPath('privacy', '')).toBeNull();
  });

  it('약관과 처리방침 원본 바이트 해시가 서버와 둘 다 같으면 일치', () => {
    const s = serverBody('TERMS', 'PRIV');
    expect(decide(s, facts(s, Buffer.from('TERMS'), Buffer.from('PRIV')))).toBe('match');
  });
  it('약관만 다르면 mismatch', () => {
    const s = serverBody('TERMS', 'PRIV');
    expect(decide(s, facts(s, Buffer.from('TERMS changed'), Buffer.from('PRIV')))).toBe('mismatch');
  });
  it('처리방침만 다르면 mismatch', () => {
    const s = serverBody('TERMS', 'PRIV');
    expect(decide(s, facts(s, Buffer.from('TERMS'), Buffer.from('PRIV changed')))).toBe('mismatch');
  });
  it('파일이 없으면(지금 main 구조) unknown으로 차단', () => {
    const s = serverBody('TERMS', 'PRIV');
    expect(decide(s, facts(s, null, Buffer.from('PRIV')))).toBe('unknown');
    expect(decide(s, facts(s, Buffer.from('TERMS'), null))).toBe('unknown');
  });
  it('이상한 버전 문자열이면 파일을 고르지 않고 unknown', () => {
    const s = serverBody('TERMS', 'PRIV', {
      terms: {
        version: '../x',
        effectiveAt: '2026-12-24T00:00:00+09:00',
        sha256: sha('TERMS'),
        reagree: true,
      },
    });
    expect(decide(s, facts(s, Buffer.from('TERMS'), Buffer.from('PRIV')))).toBe('unknown');
  });
  it('서버 응답 형식이 틀리면 파일을 고르지 않고 unknown', () => {
    expect(
      decide(
        null,
        webLegalFacts({
          server: null,
          termsBytes: Buffer.from('x'),
          privacyBytes: Buffer.from('y'),
          moduleOk: true,
        }),
      ),
    ).toBe('server-format');
  });
  it('대상 SHA 웹에 서버 버전을 가입에 쓰는 모듈이 없으면 unknown', () => {
    const s = serverBody('TERMS', 'PRIV');
    expect(decide(s, facts(s, Buffer.from('TERMS'), Buffer.from('PRIV'), false))).toBe('unknown');
  });
});

describe('복구 공통 법률 게이트(PR 128 보완 4)', () => {
  it('일치만 복구를 허용한다', () => {
    expect(serverLegalRollbackAllowed('match')).toEqual({ allowed: true, reason: 'ok' });
  });
  it.each([
    ['mismatch', 'server-legal-mismatch'],
    ['unknown', 'server-legal-unknown'],
    ['server-404', 'server-404'],
    ['server-503', 'server-503'],
    ['server-timeout', 'server-timeout'],
    ['server-format', 'server-format'],
    [undefined, 'server-legal-unknown'],
  ])('%s면 차단하고 사유 %s를 남긴다', (input, reason) => {
    expect(serverLegalRollbackAllowed(input)).toEqual({ allowed: false, reason });
  });
  it('자동 되돌리기의 제외 조건은 그대로 남는다(법률 파일 변경, 베타·인증 변경, SHA 모름)', () => {
    expect(autoRollbackDecision({ prevSha: null, changedFiles: [] })).toMatchObject({
      allowed: false,
      reason: 'prev-sha-unknown',
    });
    expect(autoRollbackDecision({ prevSha: 'a'.repeat(40), changedFiles: null })).toMatchObject({
      allowed: false,
      reason: 'diff-unknown',
    });
    expect(
      autoRollbackDecision({ prevSha: 'a'.repeat(40), changedFiles: [LEGAL_FILES[0]] }),
    ).toMatchObject({ allowed: false, reason: 'legal-files-changed' });
    expect(
      autoRollbackDecision({ prevSha: 'a'.repeat(40), changedFiles: ['src/lib/beta-api/x.ts'] }),
    ).toMatchObject({ allowed: false, reason: 'beta-api-or-auth-changed' });
    expect(
      autoRollbackDecision({ prevSha: 'a'.repeat(40), changedFiles: ['src/app/x.tsx'] }),
    ).toEqual({ allowed: true, reason: 'ok' });
  });
});
