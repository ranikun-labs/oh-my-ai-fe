// 공개 DEV 웹 배포 빌드(RPL-647). Workers Builds의 Build command에서 `pnpm deploy:build`로 부른다.
// 1) 공개 변수 8개와 허브 변수를 검사한다. 값은 출력하지 않고 이름만 알린다.
// 2) VITE_ 변수를 모두 뺀 환경에서 format·lint·typecheck·test를 돌린다(공개 변수가 있으면 시험이 깨지므로).
// 3) 원래 변수로 build를 만들고 verify:leakage를 돌린다. 한 단계라도 실패하면 0이 아닌 코드로 끝난다.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// 빠지면 빌드가 실패하는 변수.
export const REQUIRED_VARS = [
  'VITE_BETA_API_ORIGIN',
  'VITE_DEVAI_SIGNUP_OPEN',
  'VITE_DEVAI_DISCONNECT_ENABLED',
  'VITE_DEVAI_GOOGLE_LOGIN_ENABLED',
];
// 빠지면 빌드는 통과하고 그 기능만 조용히 빠지는 변수.
export const SILENT_VARS = [
  'VITE_MCP_SERVER_URL',
  'VITE_OAUTH_ISSUER_ORIGIN',
  'VITE_DEVAI_PASSWORD_RESET_ENABLED',
  'VITE_DEVAI_GOOGLE_BUTTON_ENABLED',
];
export const PUBLIC_VARS = [...REQUIRED_VARS, ...SILENT_VARS];
// 스위치 값은 정확히 'true'여야 한다.
export const FLAG_VARS = PUBLIC_VARS.filter(
  (name) => name.endsWith('_ENABLED') || name.endsWith('_OPEN'),
);
// 문서 허브 변수. 하나라도 있으면 공개 빌드가 실패한다.
export const HUB_VARS = ['VITE_DEVAI_DOCUMENT_HUB_ENABLED', 'VITE_DEVAI_DOCUMENT_HUB_API'];

const isSet = (env, name) => typeof env[name] === 'string' && env[name].trim() !== '';

// 공개 변수 상태. 결과에는 이름만 들어가고 값은 들어가지 않는다.
export function publicEnvProblems(env) {
  return {
    missing: PUBLIC_VARS.filter((name) => !isSet(env, name)),
    notTrue: FLAG_VARS.filter((name) => isSet(env, name) && env[name] !== 'true'),
    hub: HUB_VARS.filter((name) => isSet(env, name)),
  };
}

export const withoutViteVars = (env) =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith('VITE_')));

const CHECK_STEPS = ['format:check', 'lint', 'typecheck', 'test'];
const BUILD_STEPS = ['build', 'verify:leakage'];

// run(name, command, args, env)는 종료 코드를 돌려준다. 실패한 첫 단계에서 멈춘다.
export function runDeployBuild({ env, run }) {
  const problems = publicEnvProblems(env);
  if (problems.missing.length || problems.notTrue.length || problems.hub.length) {
    return { ok: false, stage: 'env', problems };
  }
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const run = (name, command, args, env) => {
    console.log(`[deploy:build] ${name}`);
    const result = spawnSync(command, args, { stdio: 'inherit', env });
    return result.status ?? 1;
  };
  const result = runDeployBuild({ env: process.env, run });
  if (!result.ok && result.stage === 'env') {
    const { missing, notTrue, hub } = result.problems;
    if (missing.length) console.error(`[deploy:build] 빠진 공개 변수: ${missing.join(', ')}`);
    if (notTrue.length) console.error(`[deploy:build] 'true'가 아닌 스위치: ${notTrue.join(', ')}`);
    if (hub.length) console.error(`[deploy:build] 넣으면 안 되는 허브 변수: ${hub.join(', ')}`);
    console.error(
      '[deploy:build] 값은 출력하지 않습니다. 변수는 지우지 말고 Cloudflare 설정을 확인하세요.',
    );
  } else if (!result.ok) {
    console.error(`[deploy:build] ${result.stage} 단계에서 실패했습니다. 변수는 지우지 마세요.`);
  }
  process.exit(result.ok ? 0 : 1);
}
