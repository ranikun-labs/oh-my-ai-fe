import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { legalHash, readLegalFiles } from './legal-hash.mjs';
import { describe, expect, it } from 'vitest';

import {
  LEGAL_HASH_VAR,
  CANONICAL_FILE,
  HUB_VARS,
  REQUIRED_PUBLIC_VARS,
  failureMessages,
  publicEnvProblems,
  readCanonicalAddresses,
  runDeployBuild,
  withoutViteVars,
} from './deploy-build.mjs';

// 정본 파일을 실제로 읽는다. 시험 값이 정본과 어긋나면 여기서 먼저 실패한다.
const CANON = readCanonicalAddresses(readFileSync(resolve(CANONICAL_FILE), 'utf8'));

const VALUES = {
  VITE_BETA_API_ORIGIN: CANON.api,
  VITE_MCP_SERVER_URL: `https://${CANON.mcpHost}/mcp`,
  VITE_OAUTH_ISSUER_ORIGIN: CANON.oauth,
  VITE_DEVAI_SIGNUP_OPEN: 'true',
  VITE_DEVAI_DISCONNECT_ENABLED: 'true',
  VITE_DEVAI_PASSWORD_RESET_ENABLED: 'true',
  VITE_DEVAI_GOOGLE_LOGIN_ENABLED: 'true',
  VITE_DEVAI_GOOGLE_BUTTON_ENABLED: 'true',
};
const LEGAL_OK = 'ab'.repeat(32);
const LEGAL = { hash: LEGAL_OK };
const full = () => ({ PATH: '/bin', CI: 'true', DEVAI_LEGAL_APPROVED_SHA256: LEGAL_OK, ...VALUES });

// 호출을 기록하는 가짜 실행기. fail에 든 단계는 종료 코드 1을 돌려준다.
function fakeRun(fail = null) {
  const calls = [];
  const run = (name, command, args, env) => {
    calls.push({ name, command, args, env });
    return name === fail ? 1 : 0;
  };
  return { calls, run };
}

const go = (env, run = fakeRun().run) =>
  runDeployBuild({ env, run, canonical: CANON, legal: LEGAL });

describe('정본 주소 읽기', () => {
  it('정본 파일에서 승인 주소 3개를 읽는다', () => {
    expect(CANON).toEqual({
      api: 'https://api.devai.ranikunlabs.com',
      oauth: 'https://oauth.devai.ranikunlabs.com',
      mcpHost: 'mcp.devai.ranikunlabs.com',
    });
  });

  it('선언 줄이 주석이나 들여쓰기 안에 있으면 정본으로 읽지 않는다', () => {
    const fake =
      "// export const MCP_HOST_ALLOWLIST = ['evil.example.invalid'] as const;\n  export const APPROVED_BETA_API_ORIGIN = 'https://x.example.invalid';";
    expect(readCanonicalAddresses(fake)).toEqual({ api: null, oauth: null, mcpHost: null });
  });

  it('선언이 없으면 null을 넣고, 그러면 배포 검사가 정본 오류로 실패한다', () => {
    const none = readCanonicalAddresses('export const OTHER = 1;');
    expect(none).toEqual({ api: null, oauth: null, mcpHost: null });
    const { calls, run } = fakeRun();
    expect(runDeployBuild({ env: full(), run, canonical: none, legal: LEGAL })).toEqual({
      ok: false,
      stage: 'canonical',
    });
    expect(calls).toEqual([]);
  });
});

describe('deploy:build 공개 변수 검사', () => {
  it('필수 공개 변수는 8개다', () => {
    expect(REQUIRED_PUBLIC_VARS).toHaveLength(8);
  });

  it('8개가 모두 승인 값으로 있으면 문제가 없다', () => {
    expect(publicEnvProblems(full(), CANON)).toEqual({
      missing: [],
      notTrue: [],
      address: [],
      hub: [],
      badSwitch: [],
    });
  });

  it('기본 꺼짐 스위치는 설정하지 않아도 배포를 막지 않는다', () => {
    expect(publicEnvProblems(full(), CANON).badSwitch).toEqual([]);
    expect(
      runDeployBuild({ env: full(), run: fakeRun().run, canonical: CANON, legal: LEGAL }).ok,
    ).toBe(true);
  });

  it('기본 꺼짐 스위치는 false로 두면 통과하고, true·false가 아닌 값이면 실패한다', () => {
    expect(
      publicEnvProblems({ ...full(), VITE_DEVAI_EMAIL_SIGNUP_ENABLED: 'false' }, CANON).badSwitch,
    ).toEqual([]);
    expect(
      publicEnvProblems({ ...full(), VITE_DEVAI_EMAIL_SIGNUP_ENABLED: 'TRUE' }, CANON).badSwitch,
    ).toEqual(['VITE_DEVAI_EMAIL_SIGNUP_ENABLED']);
    expect(
      publicEnvProblems({ ...full(), VITE_DEVAI_OFFICIAL_APPS_ENABLED: '1' }, CANON).badSwitch,
    ).toEqual(['VITE_DEVAI_OFFICIAL_APPS_ENABLED']);
    expect(go({ ...full(), VITE_DEVAI_EMAIL_SIGNUP_ENABLED: 'yes' })).toMatchObject({
      ok: false,
      stage: 'env',
      problems: { badSwitch: ['VITE_DEVAI_EMAIL_SIGNUP_ENABLED'] },
    });
  });

  it.each(REQUIRED_PUBLIC_VARS)('%s가 없으면 실패하고, 빌드·검사는 돌지 않는다', (name) => {
    const env = full();
    delete env[name];
    const { calls, run } = fakeRun();
    const result = runDeployBuild({ env, run, canonical: CANON, legal: LEGAL });
    expect(result).toMatchObject({ ok: false, stage: 'env', problems: { missing: [name] } });
    expect(calls).toEqual([]);
  });

  it('모두 빠져도 이름만 알리고 값은 결과에 넣지 않는다', () => {
    const result = go({ PATH: '/bin', DEVAI_LEGAL_APPROVED_SHA256: LEGAL_OK });
    expect(result.problems.missing).toEqual(REQUIRED_PUBLIC_VARS);
    expect(JSON.stringify(result)).not.toContain('api.devai.ranikunlabs.com');
  });

  it("스위치 값이 정확히 'true'가 아니면 실패한다", () => {
    const result = go({ ...full(), VITE_DEVAI_SIGNUP_OPEN: 'TRUE' });
    expect(result).toMatchObject({
      ok: false,
      stage: 'env',
      problems: { notTrue: ['VITE_DEVAI_SIGNUP_OPEN'] },
    });
  });

  it.each([
    ['API 끝에 슬래시', 'VITE_BETA_API_ORIGIN', `${CANON.api}/`],
    ['API 주소가 다른 호스트', 'VITE_BETA_API_ORIGIN', 'https://api.example.invalid'],
    ['OAuth 주소에 경로', 'VITE_OAUTH_ISSUER_ORIGIN', `${CANON.oauth}/callback`],
    ['MCP 호스트가 다름', 'VITE_MCP_SERVER_URL', 'https://mcp.example.invalid/mcp'],
    ['MCP가 http', 'VITE_MCP_SERVER_URL', `http://${CANON.mcpHost}/mcp`],
    ['MCP에 사용자 정보', 'VITE_MCP_SERVER_URL', `https://user@${CANON.mcpHost}/mcp`],
    ['MCP 주소가 깨짐', 'VITE_MCP_SERVER_URL', 'not a url'],
    ['MCP 끝 슬래시만 다름', 'VITE_MCP_SERVER_URL', `https://${CANON.mcpHost}/mcp/`],
    ['MCP 경로가 다름', 'VITE_MCP_SERVER_URL', `https://${CANON.mcpHost}/wrong`],
    ['MCP 경로 없음', 'VITE_MCP_SERVER_URL', `https://${CANON.mcpHost}`],
    ['MCP 포트 8443', 'VITE_MCP_SERVER_URL', `https://${CANON.mcpHost}:8443/mcp`],
    ['MCP 포트 443 명시', 'VITE_MCP_SERVER_URL', `https://${CANON.mcpHost}:443/mcp`],
    ['MCP 끝 빈칸', 'VITE_MCP_SERVER_URL', `https://${CANON.mcpHost}/mcp `],
    ['MCP 호스트 대문자', 'VITE_MCP_SERVER_URL', `https://${CANON.mcpHost.toUpperCase()}/mcp`],
    ['MCP 끝 조각(#)', 'VITE_MCP_SERVER_URL', `https://${CANON.mcpHost}/mcp#`],
  ])('%s면 주소 불일치로 실패하고 값은 결과에 없다', (_label, name, bad) => {
    const result = go({ ...full(), [name]: bad });
    expect(result).toMatchObject({ ok: false, stage: 'env', problems: { address: [name] } });
    expect(JSON.stringify(result)).not.toContain(bad);
  });

  it.each(HUB_VARS)('허브 변수 %s가 있으면 실패한다', (name) => {
    const { calls, run } = fakeRun();
    const result = runDeployBuild({
      env: { ...full(), [name]: 'true' },
      run,
      canonical: CANON,
      legal: LEGAL,
    });
    expect(result).toMatchObject({ ok: false, stage: 'env', problems: { hub: [name] } });
    expect(calls).toEqual([]);
  });
});

describe('실패 안내 문장', () => {
  it('빠진 변수 안내는 이름과 "지우지 마세요"를 말하고 허브 안내는 없다', () => {
    const lines = failureMessages({
      ok: false,
      stage: 'env',
      problems: {
        missing: ['VITE_BETA_API_ORIGIN'],
        notTrue: [],
        address: [],
        hub: [],
        badSwitch: [],
      },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('VITE_BETA_API_ORIGIN');
    expect(lines[0]).toContain('공개 변수는 지우지 마세요');
    expect(lines.join('\n')).not.toContain('허브');
  });

  it('허브 안내는 Cloudflare 설정에서 지우라고 하고 공개 변수 문장을 붙이지 않는다', () => {
    const lines = failureMessages({
      ok: false,
      stage: 'env',
      problems: { missing: [], notTrue: [], address: [], hub: ['VITE_DEVAI_DOCUMENT_HUB_API'] },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('Cloudflare 설정에서 지우세요');
    expect(lines[0]).not.toContain('값을');
  });

  it('주소 불일치 안내는 값을 출력하지 않는다', () => {
    const bad = 'https://leak.example.invalid/secret-looking';
    const result = go({ ...full(), VITE_OAUTH_ISSUER_ORIGIN: bad });
    const text = failureMessages(result).join('\n');
    expect(text).toContain('VITE_OAUTH_ISSUER_ORIGIN');
    expect(text).not.toContain(bad);
  });

  it('단계 실패 안내는 공개 변수를 지우지 말라고 한다', () => {
    const lines = failureMessages({ ok: false, stage: 'lint', code: 1 });
    expect(lines[0]).toContain('lint');
    expect(lines[0]).toContain('공개 변수는 지우지 마세요');
  });
});

describe('deploy:build 단계 순서와 환경', () => {
  it('검사는 VITE_ 변수를 뺀 환경에서, 빌드는 원래 변수로 돌고 순서가 정해져 있다', () => {
    const { calls, run } = fakeRun();
    const result = runDeployBuild({ env: full(), run, canonical: CANON, legal: LEGAL });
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
    const result = runDeployBuild({ env: full(), run, canonical: CANON, legal: LEGAL });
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
    expect(child.stderr).toContain('DEVAI_LEGAL_APPROVED_SHA256');
    expect(child.stderr + child.stdout).not.toContain('api.devai.ranikunlabs.com');
  });
});

describe('법률 문구 승인 해시 검사 (RPL-647)', () => {
  const env = () => full();
  const run = () => fakeRun().run;

  it('변수가 없으면 아무 검사도 돌지 않고 이름과 해결 방법만 알린다', () => {
    const e = env();
    delete e.DEVAI_LEGAL_APPROVED_SHA256;
    const { calls, run: r } = fakeRun();
    const result = runDeployBuild({ env: e, run: r, canonical: CANON, legal: LEGAL });
    expect(result).toMatchObject({ ok: false, stage: 'legal', kind: 'missing' });
    expect(calls).toEqual([]);
    const text = failureMessages(result).join('\n');
    expect(text).toContain('DEVAI_LEGAL_APPROVED_SHA256');
    expect(text).toContain('Cloudflare');
  });

  it('형식이 틀리면(대문자, 짧음, 빈칸 포함) 실패하고 값을 출력하지 않는다', () => {
    for (const bad of ['AB'.repeat(32), 'ab'.repeat(31), `${'ab'.repeat(32)} `, 'xyz']) {
      const e = { ...env(), DEVAI_LEGAL_APPROVED_SHA256: bad };
      const result = runDeployBuild({ env: e, run: run(), canonical: CANON, legal: LEGAL });
      expect(result).toMatchObject({ ok: false, stage: 'legal', kind: 'format' });
      expect(failureMessages(result).join('\n')).not.toContain(bad.trim());
    }
  });

  it('법률 파일을 읽지 못하면(hash가 null) 실패한다', () => {
    const result = runDeployBuild({
      env: env(),
      run: run(),
      canonical: CANON,
      legal: { hash: null },
    });
    expect(result).toMatchObject({ ok: false, stage: 'legal', kind: 'file' });
  });

  it('승인 값과 다르면 실패하고 값을 출력하지 않는다', () => {
    const e = { ...env(), DEVAI_LEGAL_APPROVED_SHA256: 'cd'.repeat(32) };
    const result = runDeployBuild({ env: e, run: run(), canonical: CANON, legal: LEGAL });
    expect(result).toMatchObject({ ok: false, stage: 'legal', kind: 'mismatch' });
    expect(JSON.stringify(result)).not.toContain('cd'.repeat(32));
    expect(failureMessages(result).join('\n')).toContain('pnpm legal:hash');
  });

  it('승인 값과 같으면 통과하고 법률 검사가 먼저 돈다', () => {
    const { calls, run: r } = fakeRun();
    const result = runDeployBuild({ env: env(), run: r, canonical: CANON, legal: LEGAL });
    expect(result).toEqual({ ok: true });
    expect(calls[0].name).toBe('format:check');
  });

  it('법률 검사는 canonical·공개 변수 검사보다 먼저 실패한다', () => {
    const e = { PATH: '/bin' };
    const result = runDeployBuild({ env: e, run: run(), canonical: null, legal: LEGAL });
    expect(result).toMatchObject({ stage: 'legal', kind: 'missing' });
  });

  it('법률 해시 변수는 화면 번들용 VITE_ 변수가 아니다', () => {
    expect(LEGAL_HASH_VAR.startsWith('VITE_')).toBe(false);
    expect(LEGAL_HASH_VAR).toBe('DEVAI_LEGAL_APPROVED_SHA256');
  });
});

describe('deploy:build 빌드 전 실패 경계 (RPL-647)', () => {
  const script = resolve('scripts/deploy-build.mjs');
  const realHash = legalHash(readLegalFiles(resolve('.')));
  const exec = (env) => spawnSync(process.execPath, [script], { env, encoding: 'utf8' });
  const base = () => ({
    PATH: process.env.PATH,
    CI: 'true',
    DEVAI_LEGAL_APPROVED_SHA256: realHash,
    ...VALUES,
  });

  it('승인 해시가 다르면 어떤 단계도 돌지 않고 0이 아닌 코드로 끝난다', () => {
    const { calls, run } = fakeRun();
    const result = runDeployBuild({
      env: { ...full(), DEVAI_LEGAL_APPROVED_SHA256: 'cd'.repeat(32) },
      run,
      canonical: CANON,
      legal: LEGAL,
    });
    expect(result).toMatchObject({ ok: false, stage: 'legal', kind: 'mismatch' });
    expect(calls).toEqual([]);
    const child = exec({ ...base(), DEVAI_LEGAL_APPROVED_SHA256: 'cd'.repeat(32) });
    expect(child.status).not.toBe(0);
    expect(child.stderr).toContain('pnpm legal:hash');
    expect(child.stdout + child.stderr).not.toContain('cd'.repeat(32));
    expect(child.stdout).not.toContain('[deploy:build] format:check');
  });

  it('승인 해시가 맞아도 필수 공개 변수가 빠지면 빌드 전에 0이 아닌 코드로 끝난다', () => {
    const env = base();
    delete env.VITE_DEVAI_SIGNUP_OPEN;
    const child = exec(env);
    expect(child.status).not.toBe(0);
    expect(child.stderr).toContain('VITE_DEVAI_SIGNUP_OPEN');
    expect(child.stdout).not.toContain('[deploy:build] format:check');
  });

  it('승인 해시가 맞아도 문서 허브 변수가 있으면 빌드 전에 0이 아닌 코드로 끝난다', () => {
    const child = exec({ ...base(), VITE_DEVAI_DOCUMENT_HUB_ENABLED: 'true' });
    expect(child.status).not.toBe(0);
    expect(child.stderr).toContain('문서 허브 변수');
    expect(child.stdout).not.toContain('[deploy:build] format:check');
  });
});
