import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  PUBLIC_VARS,
  HUB_VARS,
  publicEnvProblems,
  runDeployBuild,
  withoutViteVars,
} from './deploy-build.mjs';

const VALUES = {
  VITE_BETA_API_ORIGIN: 'https://api.devai.ranikunlabs.com',
  VITE_MCP_SERVER_URL: 'https://mcp.devai.ranikunlabs.com/mcp',
  VITE_OAUTH_ISSUER_ORIGIN: 'https://oauth.devai.ranikunlabs.com',
  VITE_DEVAI_SIGNUP_OPEN: 'true',
  VITE_DEVAI_DISCONNECT_ENABLED: 'true',
  VITE_DEVAI_PASSWORD_RESET_ENABLED: 'true',
  VITE_DEVAI_GOOGLE_LOGIN_ENABLED: 'true',
  VITE_DEVAI_GOOGLE_BUTTON_ENABLED: 'true',
};
const full = () => ({ PATH: '/bin', CI: 'true', ...VALUES });

// 호출을 기록하는 가짜 실행기. fail에 든 단계는 종료 코드 1을 돌려준다.
function fakeRun(fail = null) {
  const calls = [];
  const run = (name, command, args, env) => {
    calls.push({ name, command, args, env });
    return name === fail ? 1 : 0;
  };
  return { calls, run };
}

describe('deploy:build 공개 변수 검사', () => {
  it('8개가 모두 있으면 문제가 없다', () => {
    expect(PUBLIC_VARS).toHaveLength(8);
    const problems = publicEnvProblems(full());
    expect(problems).toEqual({ missing: [], notTrue: [], hub: [] });
  });

  it.each(PUBLIC_VARS)('%s가 없으면 실패하고, 빌드·검사는 돌지 않는다', (name) => {
    const env = full();
    delete env[name];
    const { calls, run } = fakeRun();
    const result = runDeployBuild({ env, run });
    expect(result).toMatchObject({ ok: false, stage: 'env', problems: { missing: [name] } });
    expect(calls).toEqual([]);
  });

  it('모두 빠져도 이름만 알리고 값은 결과에 넣지 않는다', () => {
    const { run } = fakeRun();
    const result = runDeployBuild({ env: { PATH: '/bin' }, run });
    expect(result.problems.missing).toEqual(PUBLIC_VARS);
    expect(JSON.stringify(result)).not.toContain('api.devai.ranikunlabs.com');
  });

  it("스위치 값이 정확히 'true'가 아니면 실패한다", () => {
    const { run } = fakeRun();
    const result = runDeployBuild({ env: { ...full(), VITE_DEVAI_SIGNUP_OPEN: 'TRUE' }, run });
    expect(result).toMatchObject({
      ok: false,
      stage: 'env',
      problems: { notTrue: ['VITE_DEVAI_SIGNUP_OPEN'] },
    });
  });

  it.each(HUB_VARS)('허브 변수 %s가 있으면 실패한다', (name) => {
    const { calls, run } = fakeRun();
    const result = runDeployBuild({ env: { ...full(), [name]: 'true' }, run });
    expect(result).toMatchObject({ ok: false, stage: 'env', problems: { hub: [name] } });
    expect(calls).toEqual([]);
  });
});

describe('deploy:build 단계 순서와 환경', () => {
  it('검사는 VITE_ 변수를 뺀 환경에서, 빌드는 원래 변수로 돌고 순서가 정해져 있다', () => {
    const { calls, run } = fakeRun();
    const result = runDeployBuild({ env: full(), run });
    expect(result).toEqual({ ok: true });
    expect(calls.map((call) => call.name)).toEqual([
      'format:check',
      'lint',
      'typecheck',
      'test',
      'build',
      'verify:leakage',
    ]);
    for (const call of calls.slice(0, 4)) {
      expect(Object.keys(call.env).some((key) => key.startsWith('VITE_'))).toBe(false);
      expect(call.env.PATH).toBe('/bin');
    }
    expect(calls[4].env.VITE_BETA_API_ORIGIN).toBe(VALUES.VITE_BETA_API_ORIGIN);
    expect(calls[5].env.VITE_DEVAI_SIGNUP_OPEN).toBe('true');
    expect(calls.every((call) => call.command === 'pnpm' && call.args.length === 1)).toBe(true);
  });

  it.each([
    ['format:check', ['lint', 'build', 'verify:leakage']],
    ['lint', ['typecheck', 'test', 'build', 'verify:leakage']],
    ['test', ['build', 'verify:leakage']],
    ['build', ['verify:leakage']],
    ['verify:leakage', []],
  ])('%s가 실패하면 그 자리에서 멈추고 0이 아닌 결과를 낸다', (fail, notCalled) => {
    const { calls, run } = fakeRun(fail);
    const result = runDeployBuild({ env: full(), run });
    expect(result).toMatchObject({ ok: false, stage: fail, code: 1 });
    const names = calls.map((call) => call.name);
    for (const step of notCalled) expect(names).not.toContain(step);
  });
});

describe('withoutViteVars', () => {
  it('VITE_ 변수만 빼고 나머지는 그대로 둔다', () => {
    expect(withoutViteVars({ PATH: '/bin', VITE_BETA_API_ORIGIN: 'x', CI: 'true' })).toEqual({
      PATH: '/bin',
      CI: 'true',
    });
  });
});

describe('deploy:build 실행 파일', () => {
  const script = resolve('scripts/deploy-build.mjs');

  it('변수가 없으면 0이 아닌 코드로 끝나고, 출력에 값이 없다', () => {
    const child = spawnSync(process.execPath, [script], {
      env: { PATH: process.env.PATH },
      encoding: 'utf8',
    });
    expect(child.status).not.toBe(0);
    expect(child.stderr).toContain('VITE_BETA_API_ORIGIN');
    expect(child.stderr + child.stdout).not.toContain('api.devai.ranikunlabs.com');
  });
});
