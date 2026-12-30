// 공개 DEV 웹 배포 빌드(RPL-647). Workers Builds의 Build command에서 `pnpm deploy:build`로 부른다.
// 1) 공개 주소 변수 3개를 저장소의 승인 값(src/lib/beta-api/origin.ts)과 비교한다. 값은 출력하지 않고 이름만 알린다.
// 2) VITE_ 변수를 모두 뺀 환경에서 format·lint·typecheck·test를 돌린다(공개 변수가 있으면 시험이 깨지므로).
// 3) 원래 변수로 build를 만들고 verify:leakage를 돌린다. 한 단계라도 실패하면 0이 아닌 코드로 끝난다.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { HASH_FORMAT, LEGAL_HASH_VAR, legalHash, readLegalFiles } from './legal-hash.mjs';

export { LEGAL_HASH_VAR };

// 자동 배포 빌드가 요구하는 공개 변수. 주소 3개뿐이고 값은 승인 값과 정확히 같아야 한다(주소 규칙은 src/lib/beta-api/origin.ts의 파서와 같다).
// 기본 기능은 주소가 맞으면 모두 나온다. 기능마다 켜는 변수는 없고, 예전 변수가 남아 있어도 읽지 않는다(RPL-673).
export const REQUIRED_PUBLIC_VARS = [
  'VITE_BETA_API_ORIGIN',
  'VITE_MCP_SERVER_URL',
  'VITE_OAUTH_ISSUER_ORIGIN',
];
// 승인 값의 정본 파일. Node 스크립트는 TypeScript를 직접 가져올 수 없으므로 같은 선언을 읽는다.
export const CANONICAL_FILE = 'src/lib/beta-api/origin.ts';

// 정본 파일 텍스트에서 승인 주소를 읽는다. 선언을 찾지 못하면 null을 넣는다.
export function readCanonicalAddresses(sourceText) {
  const pick = (name) => {
    const found = sourceText.match(new RegExp(`^export const ${name} = '([^']+)'`, 'm'));
    return found ? found[1] : null;
  };
  const hosts = sourceText.match(/^export const MCP_HOST_ALLOWLIST = \['([^']+)'\]/m);
  return {
    api: pick('APPROVED_BETA_API_ORIGIN'),
    oauth: pick('APPROVED_OAUTH_ORIGIN'),
    mcpHost: hosts ? hosts[1] : null,
  };
}

const isSet = (env, name) => typeof env[name] === 'string' && env[name].trim() !== '';

// MCP 주소는 허용 호스트에서 만든 정확한 문자열(https://호스트/mcp)과 글자 단위로 같아야 한다.
// 끝 슬래시, 다른 경로, 포트, 대문자 호스트, 끝 빈칸, 끝 조각(#)은 모두 거부한다.
export function isApprovedMcpUrl(value, host) {
  return typeof value === 'string' && host !== null && value === `https://${host}/mcp`;
}

// 주소 변수 중 승인 값과 다른 이름만 돌려준다. 값은 돌려주지 않는다. 빠진 변수는 missing에서 따로 알린다.
export function addressMismatches(env, canonical) {
  const checks = {
    VITE_BETA_API_ORIGIN: (v) => v === canonical.api,
    VITE_OAUTH_ISSUER_ORIGIN: (v) => v === canonical.oauth,
    VITE_MCP_SERVER_URL: (v) => isApprovedMcpUrl(v, canonical.mcpHost),
  };
  return REQUIRED_PUBLIC_VARS.filter((name) => isSet(env, name) && !checks[name](env[name]));
}

// 공개 변수 상태. 결과에는 이름만 들어가고 값은 들어가지 않는다.
export function publicEnvProblems(env, canonical) {
  return {
    missing: REQUIRED_PUBLIC_VARS.filter((name) => !isSet(env, name)),
    address: addressMismatches(env, canonical),
  };
}

// 승인 주소 3개(정본 파일 기준). 빠진 변수만 이 값으로 채운다. 값은 로그에 출력하지 않는다.
export function approvedPublicValues(canonical) {
  return {
    VITE_BETA_API_ORIGIN: canonical.api,
    VITE_MCP_SERVER_URL: `https://${canonical.mcpHost}/mcp`,
    VITE_OAUTH_ISSUER_ORIGIN: canonical.oauth,
  };
}

// 값이 있는 변수는 그대로 둔다(다르면 앞에서 이미 막았다). 빠진 이름만 승인 값으로 넣는다.
export function fillMissingPublicVars(env, canonical, missing) {
  const values = approvedPublicValues(canonical);
  const out = { ...env };
  for (const name of missing) out[name] = values[name];
  return out;
}

export const withoutViteVars = (env) =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('VITE_')));

const CHECK_STEPS = ['format:check', 'lint', 'typecheck', 'test'];
const BUILD_STEPS = ['build', 'verify:leakage'];

// run(name, command, args, env)는 종료 코드를 돌려준다. 실패한 첫 단계에서 멈춘다.
// 법률 문구 승인 해시(RPL-647). 변수가 없거나 형식이 틀리거나 파일을 못 읽거나 값이 다르면 실패한다.
// 값과 해시는 출력하지 않는다. 승인 값이 바뀌었는지는 Owner가 Cloudflare에서 확인한다.
export function legalApprovalProblem(env, currentHash) {
  const value = env[LEGAL_HASH_VAR];
  if (typeof value !== 'string' || value.trim() === '') return 'missing';
  if (!HASH_FORMAT.test(value)) return 'format';
  if (currentHash === null || currentHash === undefined) return 'file';
  if (value !== currentHash) return 'mismatch';
  return null;
}

export function runDeployBuild({ env, run, canonical, legal }) {
  const legalKind = legalApprovalProblem(env, legal?.hash ?? null);
  if (legalKind !== null) return { ok: false, stage: 'legal', kind: legalKind };
  if (!canonical || !canonical.api || !canonical.oauth || !canonical.mcpHost) {
    return { ok: false, stage: 'canonical' };
  }
  const problems = publicEnvProblems(env, canonical);
  // 승인 주소와 다른 값만 막는다. 빠진 주소 변수는 승인 값으로 채운다(RPL-393). 주소는 공개 값이다.
  if (problems.address.length > 0) return { ok: false, stage: 'env', problems };
  const buildEnv = fillMissingPublicVars(env, canonical, problems.missing);
  const plain = withoutViteVars(env);
  for (const step of CHECK_STEPS) {
    const code = run(step, 'pnpm', [step], plain);
    if (code !== 0) return { ok: false, stage: step, code };
  }
  for (const step of BUILD_STEPS) {
    const code = run(step, 'pnpm', [step], buildEnv);
    if (code !== 0) return { ok: false, stage: step, code };
  }
  return { ok: true };
}

// 실패 종류마다 맞는 문장만 낸다. 공개 변수는 지우지 않는다.
export function failureMessages(result) {
  if (result.stage === 'legal') {
    const text = {
      missing: `[deploy:build] 법률 승인 값(${LEGAL_HASH_VAR})이 없습니다. Owner가 승인한 해시를 Cloudflare 빌드 변수에 VITE_ 없이 넣으세요.`,
      format: `[deploy:build] ${LEGAL_HASH_VAR} 형식이 틀립니다. 소문자 16진수 64자여야 합니다(값은 출력하지 않습니다). 승인된 해시를 다시 넣으세요.`,
      file: '[deploy:build] 법률 문구 파일을 읽지 못했습니다. scripts/legal-hash.mjs의 파일 목록과 저장소 구조를 확인하세요.',
      mismatch: `[deploy:build] 법률 문구가 승인 값과 다릅니다. 약관·처리방침이 바뀌었다면 Owner가 승인한 뒤 ${LEGAL_HASH_VAR}를 새 해시로 바꾸고 다시 빌드하세요. 현재 해시는 pnpm legal:hash로 확인합니다(값은 출력하지 않습니다).`,
    };
    return [text[result.kind] ?? text.mismatch];
  }
  if (result.stage === 'canonical') {
    return [
      `[deploy:build] 승인 주소 정본(${CANONICAL_FILE})을 읽지 못했습니다. 저장소 구조를 확인하세요.`,
    ];
  }
  if (result.stage !== 'env') {
    return [`[deploy:build] ${result.stage} 단계에서 실패했습니다. 공개 변수는 지우지 마세요.`];
  }
  const { missing, address } = result.problems;
  const lines = [];
  if (missing.length) {
    lines.push(
      `[deploy:build] 빠진 공개 변수: ${missing.join(', ')}. 공개 변수는 지우지 마세요. 값을 Cloudflare 설정에 다시 넣으세요.`,
    );
  }
  if (address.length) {
    lines.push(
      `[deploy:build] 승인 값과 다른 주소 변수: ${address.join(', ')}. 공개 변수는 지우지 마세요. 값을 승인 값으로 고치세요(값은 출력하지 않습니다).`,
    );
  }
  return lines;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  let canonical = null;
  try {
    canonical = readCanonicalAddresses(readFileSync(path.join(root, CANONICAL_FILE), 'utf8'));
  } catch {
    canonical = null;
  }
  let legal = { hash: null };
  try {
    legal = { hash: legalHash(readLegalFiles(root)) };
  } catch {
    legal = { hash: null };
  }
  const run = (name, command, args, env) => {
    console.log(`[deploy:build] ${name}`);
    const result = spawnSync(command, args, { stdio: 'inherit', env });
    return result.status ?? 1;
  };
  if (canonical?.api && canonical.oauth && canonical.mcpHost) {
    const filled = publicEnvProblems(process.env, canonical).missing;
    if (filled.length > 0)
      console.log(`[deploy:build] 승인 값으로 채움(값은 출력하지 않음): ${filled.join(', ')}`);
  }
  const result = runDeployBuild({ env: process.env, run, canonical, legal });
  if (!result.ok) {
    for (const line of failureMessages(result)) console.error(line);
  }
  process.exit(result.ok ? 0 : 1);
}
