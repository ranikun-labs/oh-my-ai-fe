import { createHash } from 'node:crypto';
// 공개 웹 자동 배포 워크플로(.github/workflows/web-release.yml)의 판단 함수(RPL-393).
// 워크플로 셸은 이 함수들의 결과만 따른다. 값·토큰·계정번호는 다루지 않고 판정 결과만 돌려준다.
import { LEGAL_FILES } from './legal-hash.mjs';

export const WORKER_NAME = 'devai';
export const PUBLIC_ORIGIN = 'https://devai.ranikunlabs.com';
// 문서 허브 API 확인: 미인증 요청은 401이어야 한다(404면 라우트가 없는 것이므로 공개하지 않는다).
export const HUB_PROBE_PATH = '/api/v1/document-hub/categories';
export const HUB_API_ORIGIN = 'https://api.devai.ranikunlabs.com';
export const TOKEN_PARAMETER = '/ranikun/dev/devai-web/cloudflare-deploy-token';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FULL_SHA = /^[0-9a-f]{40}$/;

export const isVersionId = (value) => typeof value === 'string' && UUID.test(value);
export const isFullSha = (value) => typeof value === 'string' && FULL_SHA.test(value);

// 이 SHA가 아직 main 끝인지. 아니면 배포를 건너뛴다(오래된 main 실행이 새 배포를 덮지 않게 한다).
export function isMainHead(mainSha, sha) {
  return isFullSha(sha) && mainSha === sha;
}

// 문서 허브 API 확인 결과. 미인증 401만 통과한다. 404·200·네트워크 오류는 모두 중단이다.
export function hubProbePasses(status) {
  return status === 401;
}

// `wrangler versions upload`의 WRANGLER_OUTPUT_FILE_PATH 출력(JSON Lines)에서 새 version ID를 읽는다.
// wrangler 4.173.1 소스의 versionsUpload: type "version-upload", worker_name, version_id.
// 기록이 없거나 이름이 다르거나 UUID가 아니면 null이다.
export function uploadedVersionId(jsonlText, workerName = WORKER_NAME) {
  const records = String(jsonlText ?? '')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    });
  const record = records.find((r) => r && r.type === 'version-upload');
  if (!record || record.worker_name !== workerName) return null;
  return isVersionId(record.version_id) ? record.version_id : null;
}

// `wrangler deployments status --json`에서 공개 중인 version(id·비율)을 찾는다.
// 스키마는 CLI가 정하므로 version_id와 percentage를 가진 객체를 어디에 있든 모은다.
export function activeVersions(statusJson) {
  const found = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (node && typeof node === 'object') {
      if (typeof node.version_id === 'string' && typeof node.percentage === 'number') {
        found.push({ id: node.version_id, percentage: node.percentage });
      }
      Object.values(node).forEach(walk);
    }
  };
  walk(statusJson);
  return found;
}

// 공개 중인 version이 정확히 한 개이고 100%일 때만 그 version을 "현재 공개"로 본다. 나뉘어 있으면 null(모름).
export function singleLiveVersion(statusJson) {
  const live = activeVersions(statusJson).filter((v) => v.percentage > 0);
  if (live.length !== 1 || live[0].percentage !== 100) return null;
  return live[0].id;
}

// `wrangler versions view --json`의 annotations에서 tag(배포한 main SHA)를 읽는다. 없으면 null.
export function tagFromVersionView(viewJson) {
  const annotations = viewJson?.annotations ?? viewJson?.version?.annotations ?? {};
  const tag = annotations['workers/tag'] ?? viewJson?.tag ?? null;
  return isFullSha(tag) ? tag : null;
}

// 이미 같은 SHA가 공개 중이면 건너뛴다. 수동 release는 항상 다시 올린다.
export function shouldSkipDeploy({ liveTag, sha, manualRelease }) {
  return !manualRelease && isFullSha(sha) && liveTag === sha;
}

// 확인 실패 시 자동 되돌리기 허용 여부. 되돌리지 않는 조건(승인 범위):
// 법률 문구 파일이 직전 공개 SHA 대비 바뀜, 또는 src/lib/beta-api·src/lib/devai-auth가 바뀜, 또는 직전 SHA를 모름.
export function autoRollbackDecision({ prevSha, changedFiles }) {
  if (!isFullSha(prevSha)) return { allowed: false, reason: 'prev-sha-unknown' };
  if (!Array.isArray(changedFiles)) return { allowed: false, reason: 'diff-unknown' };
  if (changedFiles.some((file) => LEGAL_FILES.includes(file)))
    return { allowed: false, reason: 'legal-files-changed' };
  if (
    changedFiles.some(
      (file) => file.startsWith('src/lib/beta-api/') || file.startsWith('src/lib/devai-auth/'),
    )
  )
    return { allowed: false, reason: 'beta-api-or-auth-changed' };
  return { allowed: true, reason: 'ok' };
}

// `git diff --name-only`의 출력 줄을 배열로. 빈 줄은 버린다.
export function parseChangedFiles(text) {
  return String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

// ── 법률 변경 판정(RPL-393, Owner 2026-12-30 추가 요구) ──
// 법률 문구 파일을 바꾼 배포만 Owner 승인 환경(devai-web-legal)을 거친다. 일반 배포는 main 병합이 승인을 겸한다.
// 기준은 GitHub Deployments의 마지막 success 배포 SHA다. 같은 PR에서 문서와 기준 파일을 함께 고쳐도 우회되지 않게
// 기준 SHA 대비 "법률 목록 파일 + legal-hash.mjs + legal-approved.json" 중 하나라도 바뀌면 승인을 요구한다.
export const LEGAL_GATE_EXTRA_FILES = ['scripts/legal-hash.mjs', 'scripts/legal-approved.json'];

// legal-hash.mjs 소스를 실행하지 않고 텍스트로 LEGAL_FILES 목록을 읽는다. 읽지 못하면 null.
export function legalFilesFromSource(source) {
  if (typeof source !== 'string') return null;
  const m = source.match(/export const LEGAL_FILES = \[([\s\S]*?)\];/);
  if (!m) return null;
  const files = [...m[1].matchAll(/'([^'\n]+)'/g)].map((x) => x[1]);
  return files.length > 0 ? files : null;
}

// 마지막 success 배포 SHA. deployments는 최신순이고 latestStateById는 배포 id → 최신 상태 문자열이다.
export function latestSuccessSha(deployments, latestStateById) {
  for (const d of Array.isArray(deployments) ? deployments : []) {
    if (latestStateById?.[String(d.id)] === 'success' && isFullSha(d.sha)) return d.sha;
  }
  return null;
}

// 법률 승인이 필요한지 판정한다. 모르면 필요하다(fail-closed).
export function legalGateDecision({
  manualRelease = false,
  baseSha,
  isAncestor,
  changedFiles,
  baseSource,
  headSource,
}) {
  if (manualRelease) return { legalChanged: true, reason: 'manual-release', files: [] };
  if (!isFullSha(baseSha)) return { legalChanged: true, reason: 'base-unknown', files: [] };
  if (isAncestor !== true) return { legalChanged: true, reason: 'base-not-ancestor', files: [] };
  if (!Array.isArray(changedFiles))
    return { legalChanged: true, reason: 'diff-unknown', files: [] };
  const baseList = legalFilesFromSource(baseSource);
  const headList = legalFilesFromSource(headSource);
  if (!baseList || !headList)
    return { legalChanged: true, reason: 'legal-list-unknown', files: [] };
  const watched = new Set([...baseList, ...headList, ...LEGAL_GATE_EXTRA_FILES]);
  const files = changedFiles.filter((file) => watched.has(file));
  if (files.length > 0) return { legalChanged: true, reason: 'legal-file-changed', files };
  return { legalChanged: false, reason: 'no-legal-change', files: [] };
}

// ── 되돌리기 법률 적합성(MAJOR-01, RPL-393) ──
// 수동 되돌리기는 대상 version의 법률 문구가 현재 공개 SHA와 같을 때만 공개한다(현재 공개가 서버 동의 버전과 맞다는 전제).
// 모르거나 조회에 실패하면 차단한다(fail-closed). 우회 입력은 없다.
// 성공 상태 후보. 배포 기록의 상태 이력 전체에서 success였던 것만 모은다(이후 inactive로 바뀐 기록도 포함).
// deployments는 대상 SHA로 거른 배포 목록, statusesById는 배포 id → 상태 목록(log_url 포함)이다.
// runId는 log_url의 실행 번호다. 없으면 null이고, 그 후보는 job을 확인할 수 없어 통과하지 못한다.
export function successCandidates(deployments, statusesById) {
  const out = [];
  for (const d of Array.isArray(deployments) ? deployments : []) {
    const list = statusesById?.[String(d.id)];
    for (const st of Array.isArray(list) ? list : []) {
      if (st?.state !== 'success') continue;
      const m = typeof st.log_url === 'string' ? st.log_url.match(/\/actions\/runs\/(\d+)/) : null;
      out.push({ deploymentSha: d.sha, runId: m ? m[1] : null });
    }
  }
  return out;
}

// 성공 후보 중 실제로 devai-web 환경의 deploy job(main 배포 job)이 대상 SHA에서 성공한 것이 있는지 본다.
// rollback job이 만든 success는 deploy job이 아니므로 인정하지 않는다. job 목록을 못 읽으면(null) 인정하지 않는다.
export function verifiedDeploySuccess(sha, candidates, jobsByRunId) {
  return (Array.isArray(candidates) ? candidates : []).some((c) => {
    if (c.deploymentSha !== sha || !c.runId) return false;
    const jobs = jobsByRunId?.[c.runId];
    return (
      Array.isArray(jobs) &&
      jobs.some((j) => j.name === 'deploy' && j.conclusion === 'success' && j.head_sha === sha)
    );
  });
}

// 두 SHA의 법률 문구를 파일 내용으로 비교한다. 양쪽 목록의 합집합을 본다.
// 한쪽에만 있는 파일이나 읽지 못한 파일이 있으면 unknown(차단)이다.
export function legalContentMatch(listA, filesA, listB, filesB) {
  const names = new Set([...(listA ?? []), ...(listB ?? [])]);
  if (names.size === 0) return 'unknown';
  for (const name of names) {
    const a = filesA?.[name];
    const b = filesB?.[name];
    if (typeof a !== 'string' || typeof b !== 'string') return 'unknown';
    if (a !== b) return 'mismatch';
  }
  return 'match';
}

// 되돌리기 허용 판정. 순서대로 확인하고 처음 실패한 사유를 돌려준다.
export function rollbackDecision({
  versionFound,
  targetTag,
  isAncestor,
  hasSuccessRecord: successRecord,
  historyTruncated = false,
  liveTag,
  legalMatch,
  serverLegalMatch,
  lookupOk = true,
}) {
  if (lookupOk !== true) return { allowed: false, reason: 'lookup-failed' };
  if (versionFound !== true) return { allowed: false, reason: 'version-missing' };
  if (!isFullSha(targetTag)) return { allowed: false, reason: 'tag-invalid' };
  if (isAncestor !== true) return { allowed: false, reason: 'not-ancestor' };
  if (successRecord !== true) return { allowed: false, reason: 'no-success-record' };
  if (historyTruncated === true) return { allowed: false, reason: 'history-truncated' };
  if (!isFullSha(liveTag)) return { allowed: false, reason: 'live-unknown' };
  if (legalMatch === 'mismatch') return { allowed: false, reason: 'legal-mismatch' };
  if (legalMatch !== 'match') return { allowed: false, reason: 'legal-unknown' };
  if (serverLegalMatch !== 'match') {
    const reason = { mismatch: 'server-legal-mismatch', unknown: 'server-legal-unknown' }[
      serverLegalMatch
    ];
    return { allowed: false, reason: reason ?? serverLegalMatch ?? 'server-legal-unknown' };
  }
  return { allowed: true, reason: 'ok' };
}

// ── 서버 유효 법률과의 일치(PR 128 MAJOR-01) ──
// 서버 GET /api/v1/auth/dev-ai/legal/current(platform-services PR 263, e1e19471 DevAiLegalController)의 응답:
// { serverTime, terms: {version, effectiveAt, sha256, reagree}, privacy: {version, effectiveAt, sha256}, upcoming: [...] }.
// 서버 sha256은 서버 legal-policy.json에 문서별로 적힌 값이며, 웹의 LEGAL_FILES 20개 해시와 계산 대상이 다르다.
// 그래서 웹 쪽 문서별 해시를 같은 방식으로 얻을 수 없으면 unknown으로 차단한다(현재 구조의 한계).
export const LEGAL_CURRENT_PATH = '/api/v1/auth/dev-ai/legal/current';
const SHA256_HEX = /^[0-9a-f]{64}$/;

export function parseLegalCurrent(json) {
  const t = json?.terms;
  const p = json?.privacy;
  if (
    !t ||
    !p ||
    typeof t.version !== 'string' ||
    typeof p.version !== 'string' ||
    typeof t.effectiveAt !== 'string' ||
    typeof p.effectiveAt !== 'string' ||
    !SHA256_HEX.test(t.sha256 ?? '') ||
    !SHA256_HEX.test(p.sha256 ?? '')
  ) {
    return null;
  }
  return {
    terms: { version: t.version, sha256: t.sha256 },
    privacy: { version: p.version, sha256: p.sha256 },
  };
}

// status: 'ok' | 'http-404' | 'http-503' | 'timeout' | 그 밖. web: 대상 SHA 웹의 약관·처리방침 버전과 해시(없으면 null).
// 결과: match | mismatch | unknown | server-404 | server-503 | server-timeout | server-format | server-error
export function serverLegalDecision({ status, server, web }) {
  const STATUS = { 'http-404': 'server-404', 'http-503': 'server-503', timeout: 'server-timeout' };
  if (status !== 'ok') return STATUS[status] ?? 'server-error';
  const s = parseLegalCurrent(server);
  if (!s) return 'server-format';
  const values = [web?.termsVersion, web?.termsSha256, web?.privacyVersion, web?.privacySha256];
  if (values.some((v) => typeof v !== 'string' || v === '')) return 'unknown';
  if (s.terms.version !== web.termsVersion || s.privacy.version !== web.privacyVersion)
    return 'mismatch';
  if (s.terms.sha256 !== web.termsSha256 || s.privacy.sha256 !== web.privacySha256)
    return 'mismatch';
  return 'match';
}

// 배포 상태 이력 페이지를 합친다. 페이지 상한(STATUS_MAX_PAGES)까지 꽉 찼으면 truncated다(뒤는 못 읽었다).
export const STATUS_PAGE_SIZE = 100;
export const STATUS_MAX_PAGES = 5;
export function mergeStatusPages(pages) {
  const list = Array.isArray(pages) ? pages : [];
  const items = [];
  let ok = true;
  for (const page of list) {
    if (!Array.isArray(page)) {
      ok = false;
      break;
    }
    items.push(...page);
  }
  const last = list[list.length - 1];
  const truncated =
    ok &&
    list.length >= STATUS_MAX_PAGES &&
    Array.isArray(last) &&
    last.length === STATUS_PAGE_SIZE;
  return { items, truncated, ok };
}

// ── 서버 버전과 대상 SHA의 원본 파일 바이트 비교(PR 128 보완 3) ──
// 서버 legal-policy.json의 sha256은 웹 원본 파일(src/legal/<종류>-<버전>.json)의 바이트 해시다(Product 5de5f3d로 확인).
// 서버가 정한 버전의 파일을 대상 SHA에서 읽어 해시가 서버 값과 같을 때만 일치로 본다.
// 버전 문자열은 숫자.숫자 형식만 경로에 쓴다. 파일이 없거나 읽지 못하면 unknown이다(차단).
export const LEGAL_VERSION_FORMAT = /^\d+\.\d+$/;

export function legalDocPath(type, version) {
  if (type !== 'terms' && type !== 'privacy') return null;
  if (typeof version !== 'string' || !LEGAL_VERSION_FORMAT.test(version)) return null;
  return 'src/legal/' + type + '-' + version + '.json';
}

export function bytesSha256(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  return createHash('sha256').update(buffer).digest('hex');
}

// 서버 응답이 맞고 대상 SHA에 서버 버전 문서 파일과 서버 버전을 쓰는 모듈이 있을 때만 웹 쪽 값을 채운다.
// 하나라도 없으면 전부 null이고, serverLegalDecision이 unknown으로 판정한다.
export function webLegalFacts({ server, termsBytes, privacyBytes, moduleOk }) {
  const none = { termsVersion: null, termsSha256: null, privacyVersion: null, privacySha256: null };
  const s = parseLegalCurrent(server);
  if (!s || moduleOk !== true) return none;
  if (!legalDocPath('terms', s.terms.version) || !legalDocPath('privacy', s.privacy.version))
    return none;
  return {
    termsVersion: s.terms.version,
    termsSha256: bytesSha256(termsBytes),
    privacyVersion: s.privacy.version,
    privacySha256: bytesSha256(privacyBytes),
  };
}

// 수동·자동 복구 공통 게이트(PR 128 보완 4). 서버 법률 판정이 match일 때만 복구를 허용한다.
export function serverLegalRollbackAllowed(match) {
  if (match === 'match') return { allowed: true, reason: 'ok' };
  const reason = { mismatch: 'server-legal-mismatch', unknown: 'server-legal-unknown' }[match];
  return { allowed: false, reason: reason ?? match ?? 'server-legal-unknown' };
}
