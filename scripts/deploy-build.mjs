// 공개 DEV 웹 배포 빌드(RPL-647). Workers Builds의 Build command에서 `pnpm deploy:build`로 부른다.
// 1) 공개 변수 8개를 검사한다. 주소 3개는 저장소의 승인 값(src/lib/beta-api/origin.ts)과 비교한다. 값은 출력하지 않고 이름만 알린다.
// 2) VITE_ 변수를 모두 뺀 환경에서 format·lint·typecheck·test를 돌린다(공개 변수가 있으면 시험이 깨지므로).
// 3) 원래 변수로 build를 만들고 verify:leakage를 돌린다. 한 단계라도 실패하면 0이 아닌 코드로 끝난다.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 자동 배포 빌드가 요구하는 공개 변수. 여기서 빼면 그 변수 없이도 배포가 통과한다(4장 "필수 목록" 참고).
export const REQUIRED_PUBLIC_VARS = [
  'VITE_BETA_API_ORIGIN',
  'VITE_MCP_SERVER_URL',
  'VITE_OAUTH_ISSUER_ORIGIN',
  'VITE_DEVAI_SIGNUP_OPEN',
  'VITE_DEVAI_DISCONNECT_ENABLED',
  'VITE_DEVAI_PASSWORD_RESET_ENABLED',
  'VITE_DEVAI_GOOGLE_LOGIN_ENABLED',
  'VITE_DEVAI_GOOGLE_BUTTON_ENABLED',
];
// 주소 변수. 값은 승인 값과 정확히 같아야 한다(주소 규칙은 src/lib/beta-api/origin.ts의 파서와 같다).
export const ADDRESS_VARS = [
  'VITE_BETA_API_ORIGIN',
  'VITE_MCP_SERVER_URL',
  'VITE_OAUTH_ISSUER_ORIGIN',
];
// 'true'여야 하는 스위치.
export const FLAG_VARS = REQUIRED_PUBLIC_VARS.filter(
  (name) => name.endsWith('_ENABLED') || name.endsWith('_OPEN'),
);
// 문서 허브 변수. 공개 빌드에 하나라도 있으면 실패한다.
export const HUB_VARS = ['VITE_DEVAI_DOCUMENT_HUB_ENABLED', 'VITE_DEVAI_DOCUMENT_HUB_API'];

// 승인 값의 정본 파일. Node 스크립트는 TypeScript를 직접 가져올 수 없으므로 같은 선언을 읽는다.
export const CANONICAL_FILE = 'src/lib/beta-api/origin.ts';

// 정본 파일 텍스트에서 승인 주소를 읽는다. 선언을 찾지 못하면 null을 넣는다.
export function readCanonicalAddresses(sourceText) {
  const pick = (name) => {
    const found = sourceText.match(new RegExp(`export const ${name} = '([^']+)'`));
    return found ? found[1] : null;
  };
  const hosts = sourceText.match(/export const MCP_HOST_ALLOWLIST = \['([^']+)'\]/);
  return {
    api: pick('APPROVED_BETA_API_ORIGIN'),
    oauth: pick('APPROVED_OAUTH_ORIGIN'),
    mcpHost: hosts ? hosts[1] : null,
  };
}

const isSet = (env, name) => typeof env[name] === 'string' && env[name].trim() !== '';

// MCP 주소 규칙(parseMcpServerUrl과 같음): https, 허용 호스트 정확히 일치, 사용자 정보·조각 없음.
export function isApprovedMcpUrl(value, host) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === host &&
      url.username === '' &&
      url.password === '' &&
      url.hash === ''
    );
  } catch {
    return false;
  }
}

// 주소 변수 중 승인 값과 다른 이름만 돌려준다. 값은 돌려주지 않는다. 빠진 변수는 missing에서 따로 알린다.
export function addressMismatches(env, canonical) {
  const checks = {
    VITE_BETA_API_ORIGIN: (v) => v === canonical.api,
    VITE_OAUTH_ISSUER_ORIGIN: (v) => v === canonical.oauth,
    VITE_MCP_SERVER_URL: (v) => isApprovedMcpUrl(v, canonical.mcpHost),
  };
  return ADDRESS_VARS.filter((name) => isSet(env, name) && !checks[name](env[name]));
}

// 공개 변수 상태. 결과에는 이름만 들어가고 값은 들어가지 않는다.
export function publicEnvProblems(env, canonical) {
  return {
    missing: REQUIRED_PUBLIC_VARS.filter((name) => !isSet(env, name)),
    notTrue: FLAG_VARS.filter((name) => isSet(env, name) && env[name] !== 'true'),
    address: addressMismatches(env, canonical),
    hub: HUB_VARS.filter((name) => isSet(env, name)),
  };
}

export const withoutViteVars = (env) =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('VITE_')));

const CHECK_STEPS = ['format:check', 'lint', 'typecheck', 'test'];
const BUILD_STEPS = ['build', 'verify:leakage'];

// run(name, command, args, env)는 종료 코드를 돌려준다. 실패한 첫 단계에서 멈춘다.
export function runDeployBuild({ env, run, canonical }) {
  if (!canonical || !canonical.api || !canonical.oauth || !canonical.mcpHost) {
    return { ok: false, stage: 'canonical' };
  }
  const problems = publicEnvProblems(env, canonical);
  const envFailed = [problems.missing, problems.notTrue, problems.address, problems.hub].some(
    (list) => list.length > 0,
  );
  if (envFailed) return { ok: false, stage: 'env', problems };
  const plain = withoutViteVars(env);
  for (const step of CHECK_STEPS) {
    const code = run(step, 'pnpm', [step], plain);
    if (code !== 0) return { ok: false, stage: step, code };
  }
  for (const step of BUILD_STEPS) {
    const code = run(step, 'pnpm', [step], env);
    if (code !== 0) return { ok: false, stage: step, code };
  }
  return { ok: true };
}

// 실패 종류마다 맞는 문장만 낸다. 공개 변수는 지우지 않는다. 허브 변수만 Cloudflare 설정에서 지운다.
export function failureMessages(result) {
  if (result.stage === 'canonical') {
    return [
      `[deploy:build] 승인 주소 정본(${CANONICAL_FILE})을 읽지 못했습니다. 저장소 구조를 확인하세요.`,
    ];
  }
  if (result.stage !== 'env') {
    return [`[deploy:build] ${result.stage} 단계에서 실패했습니다. 공개 변수는 지우지 마세요.`];
  }
  const { missing, notTrue, address, hub } = result.problems;
  const lines = [];
  if (missing.length) {
    lines.push(
      `[deploy:build] 빠진 공개 변수: ${missing.join(', ')}. 공개 변수는 지우지 마세요. 값을 Cloudflare 설정에 다시 넣으세요.`,
    );
  }
  if (notTrue.length) {
    lines.push(
      `[deploy:build] 값이 'true'여야 하는 스위치: ${notTrue.join(', ')}. 공개 변수는 지우지 마세요. 값을 true로 고치세요.`,
    );
  }
  if (address.length) {
    lines.push(
      `[deploy:build] 승인 값과 다른 주소 변수: ${address.join(', ')}. 공개 변수는 지우지 마세요. 값을 승인 값으로 고치세요(값은 출력하지 않습니다).`,
    );
  }
  if (hub.length) {
    lines.push(
      `[deploy:build] 문서 허브 변수가 들어 있습니다: ${hub.join(', ')}. 허브 변수는 Cloudflare 설정에서 지우세요. 공개 변수는 지우지 마세요.`,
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
  const run = (name, command, args, env) => {
    console.log(`[deploy:build] ${name}`);
    const result = spawnSync(command, args, { stdio: 'inherit', env });
    return result.status ?? 1;
  };
  const result = runDeployBuild({ env: process.env, run, canonical });
  if (!result.ok) {
    for (const line of failureMessages(result)) console.error(line);
  }
  process.exit(result.ok ? 0 : 1);
}
