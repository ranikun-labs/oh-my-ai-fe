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
