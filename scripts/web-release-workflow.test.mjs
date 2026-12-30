import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// 워크플로 텍스트 검사(RPL-393). YAML 파서를 두지 않으려고 job 블록을 줄 단위로 나눠 본다.
// 실제 실행 결과(배포)는 시험하지 않는다. 이 시험은 구조와 안전 규칙이 바뀌지 않았는지만 막는다.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = readFileSync(path.join(ROOT, '.github/workflows/web-release.yml'), 'utf8');

// 최상위 job 이름별 블록(다음 최상위 job 전까지). `jobs:` 아래 두 칸 들여쓴 이름만 본다.
function jobBlock(name) {
  const lines = TEXT.split('\n');
  const start = lines.findIndex((line) => line === `  ${name}:`);
  if (start < 0) return '';
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^ {2}[a-z_-]+:\s*$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

const SHA_LINE = /uses: (\S+)@([0-9a-f]{40}) # v/;

describe('워크플로 실패 규칙(회귀)', () => {
  it('모든 run 단계는 pipefail을 켠 bash로 돈다(파이프 실패가 가려지지 않는다)', () => {
    expect(TEXT).toMatch(/^defaults:\n {2}run:\n {4}shell: bash$/m);
  });

  it('bash의 pipefail 설정은 파이프 앞 단계의 실패를 step 실패로 만든다(동작 확인)', () => {
    const withPipefail = spawnSync(
      'bash',
      ['--noprofile', '--norc', '-eo', 'pipefail', '-c', 'false | tee /dev/null; echo after'],
      { encoding: 'utf8' },
    );
    expect(withPipefail.status).not.toBe(0);
    expect(withPipefail.stdout).not.toContain('after');
    // 대조군: pipefail이 없으면 실패가 가려진다. 이 설정이 필요한 이유다.
    const without = spawnSync(
      'bash',
      ['--noprofile', '--norc', '-e', '-c', 'false | tee /dev/null; echo after'],
      { encoding: 'utf8' },
    );
    expect(without.status).toBe(0);
  });
});

describe('build와 deploy 분리(RPL-393 보완)', () => {
  it('build job은 contents 읽기 권한만 갖고 environment와 id-token이 없다', () => {
    const block = jobBlock('build');
    expect(block).not.toBe('');
    expect(block).not.toMatch(/^\s+environment:/m);
    expect(block).not.toMatch(/id-token: write/);
    expect(block).toMatch(/permissions:\n\s+contents: read\n/);
  });

  it('build job은 배포 전에 pnpm verify를 돌리고, deploy:build는 그 뒤에 돈다', () => {
    const block = jobBlock('build');
    const verify = block.indexOf('pnpm verify');
    const deployBuild = block.indexOf('pnpm deploy:build');
    expect(verify).toBeGreaterThan(-1);
    expect(deployBuild).toBeGreaterThan(verify);
  });

  it('deploy job은 environment devai-web과 id-token을 쓰고, 설치·빌드를 하지 않는다', () => {
    const block = jobBlock('deploy');
    expect(block).not.toBe('');
    expect(block).toMatch(/environment: devai-web/);
    expect(block).toMatch(/id-token: write/);
    expect(block).not.toMatch(/pnpm install/);
    expect(block).not.toMatch(/deploy:build/);
    expect(block).toMatch(/needs: \[check, build, legal-approval\]/);
  });

  it('dist는 artifact로 넘기고, deploy는 build의 결과가 성공일 때만 돈다', () => {
    expect(jobBlock('build')).toMatch(/actions\/upload-artifact@/);
    expect(jobBlock('deploy')).toMatch(/actions\/download-artifact@/);
    expect(jobBlock('deploy')).toMatch(/needs\.build\.result == 'success'/);
  });

  it('deploy 직전에 main 끝을 다시 확인한다', () => {
    expect(jobBlock('deploy')).toMatch(/git\/ref\/heads\/main/);
  });

  it('외부 Action은 모두 커밋 SHA로 고정되어 있다', () => {
    const uses = TEXT.split('\n').filter((line) => line.includes('uses:'));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line, line).toMatch(SHA_LINE);
  });

  it('upload·download-artifact는 확인된 고정 SHA를 쓴다', () => {
    expect(TEXT).toContain(
      'actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2',
    );
    expect(TEXT).toContain(
      'actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093 # v4.3.0',
    );
  });
});

describe('설정 값(RPL-393 보완)', () => {
  it('AWS 리전은 ap-northeast-2로 적고 vars.DEVAI_AWS_REGION은 쓰지 않는다', () => {
    expect(TEXT).toMatch(/AWS_REGION: ap-northeast-2/);
    expect(TEXT).not.toMatch(/DEVAI_AWS_REGION/);
  });

  it('계정은 CLOUDFLARE_ACCOUNT_ID 환경 변수에 저장소 변수로 넣는다', () => {
    expect(TEXT).toMatch(/CLOUDFLARE_ACCOUNT_ID: \$\{\{ vars\.DEVAI_CLOUDFLARE_ACCOUNT_ID \}\}/);
  });

  it('문서 허브 확인은 빌드 로그 문구에 의존하지 않는다', () => {
    expect(TEXT).not.toMatch(/문서 허브 판정/);
    expect(jobBlock('deploy')).toMatch(/document-hub\/categories/);
  });

  it('자격증명 토큰은 step 환경으로만 전달하고 입력을 셸에 직접 넣지 않는다', () => {
    expect(TEXT).not.toMatch(/run:[^\n]*\$\{\{ *inputs\./);
  });
});

describe('법률 승인 게이트(RPL-393, Owner 2026-12-30 추가 요구)', () => {
  const block = (name) => {
    const start = TEXT.indexOf(`\n  ${name}:\n`);
    expect(start, `${name} job 없음`).toBeGreaterThan(-1);
    const rest = TEXT.slice(start + 1);
    const next = rest.slice(1).search(/\n {2}(#|[a-z-]+:\n)/);
    return next === -1 ? rest : rest.slice(0, next + 1);
  };

  it('check는 배포 기록 읽기 권한과 법률 판정 결과를 가진다', () => {
    const check = block('check');
    expect(check).toMatch(/permissions:\n\s+contents: read\n\s+deployments: read/);
    expect(check).toContain('legal_changed: ${{ steps.legal.outputs.legal_changed }}');
    expect(check).toContain('fetch-depth: 0');
  });

  it('법률 판정은 기준 배포를 environment devai-web에서 읽고 수동 release는 항상 승인 필요다', () => {
    const check = block('check');
    expect(check).toContain('deployments?environment=devai-web');
    expect(check).toContain(
      "MANUAL_RELEASE: ${{ github.event_name == 'workflow_dispatch' && 'true' || 'false' }}",
    );
    expect(check).toContain('legalGateDecision');
  });

  it('법률 승인 job은 devai-web-legal 환경만 쓰고 자격증명·id-token이 없다', () => {
    const job = block('legal-approval');
    expect(job).toContain('environment: devai-web-legal');
    expect(job).not.toContain('id-token');
    expect(job).not.toContain('DEPLOY_ROLE_ARN');
    expect(job).not.toContain('CLOUDFLARE');
    expect(job).toContain("needs.check.outputs.legal_changed == 'true'");
  });

  it('배포는 승인 job이 success이거나 법률 변경이 없어 skipped일 때만 돈다', () => {
    const deploy = block('deploy');
    expect(deploy).toMatch(/needs: \[check, build, legal-approval\]/);
    expect(deploy).toContain("needs.legal-approval.result == 'success'");
    expect(deploy).toContain(
      "needs.legal-approval.result == 'skipped' && needs.check.outputs.legal_changed == 'false'",
    );
    expect(deploy).toContain("needs.build.result == 'success'");
    expect(deploy).toContain('LEGAL_RESULT: ${{ needs.legal-approval.result }}');
  });

  it('배포 단계는 직전 공개 SHA 대비 법률 변경을 업로드 전에 다시 판정한다', () => {
    const deploy = block('deploy');
    expect(deploy.indexOf('live_decision=')).toBeGreaterThan(-1);
    expect(deploy.indexOf('live_decision=')).toBeLessThan(deploy.indexOf('$WR versions upload'));
    expect(deploy).toContain('"$LEGAL_RESULT" != "success"');
  });

  it('법률 판정 단계는 기준 커밋의 코드를 실행하지 않고 텍스트로만 읽는다', () => {
    const check = block('check');
    expect(check).toContain('"$base:scripts/legal-hash.mjs"');
    expect(check).not.toMatch(/\.mjs"\s*\|\s*node/);
  });
});

describe('되돌리기 법률 적합성 검사(MAJOR-01, RPL-393)', () => {
  const rb = () => {
    const start = TEXT.indexOf('\n  rollback:\n');
    expect(start, 'rollback job 없음').toBeGreaterThan(-1);
    return TEXT.slice(start);
  };

  it('되돌리기 job은 배포 기록 읽기와 전체 이력 checkout을 가진다', () => {
    const job = rb();
    expect(job).toMatch(
      /permissions:\n\s+contents: read\n\s+deployments: read\n\s+actions: read\n\s+id-token: write/,
    );
    expect(job).toMatch(/fetch-depth: 0/);
  });

  it('적합성 검사는 되돌리기 배포보다 먼저 실행되고, 결과가 아니면 배포하지 않는다', () => {
    const job = rb();
    const check = job.indexOf('rollbackDecision');
    const deploy = job.indexOf('$WR versions deploy "${VERSION_ID}@100"');
    expect(check, '검사 없음').toBeGreaterThan(-1);
    expect(deploy, '배포 없음').toBeGreaterThan(-1);
    expect(check).toBeLessThan(deploy);
    const gate = job.slice(check, deploy);
    expect(gate).toMatch(/allowed/);
    expect(gate).toMatch(/exit 1/);
  });

  it('검사는 토큰을 쓰는 단계 안에서 대상과 현재 공개 버전을 다시 읽는다', () => {
    const job = rb();
    const token = job.indexOf('export CLOUDFLARE_API_TOKEN');
    const check = job.indexOf('rollbackDecision');
    expect(token).toBeGreaterThan(-1);
    expect(token).toBeLessThan(check);
    expect(job).toContain('versions view "$VERSION_ID"');
    expect(job).toContain('singleLiveVersion');
    expect(job).toContain('deployments?environment=devai-web');
  });

  it('되돌리기 검사는 자동 되돌리기 판정(autoRollbackDecision)을 바꾸지 않는다', () => {
    expect(TEXT).toContain('autoRollbackDecision');
    expect(rb()).not.toContain('autoRollbackDecision');
  });
});

describe('되돌리기 성공 기록은 deploy job 성공으로만 인정한다(보완)', () => {
  const rb = () => {
    const start = TEXT.indexOf('\n  rollback:\n');
    return TEXT.slice(start);
  };

  it('되돌리기 job은 job 목록 읽기 권한(actions read)을 가진다', () => {
    expect(rb()).toMatch(/permissions:\n\s+contents: read\n\s+deployments: read\n\s+actions: read/);
  });

  it('성공 기록 판정은 상태 이력 전체(per_page=100)와 실행 job 확인을 쓴다', () => {
    const job = rb();
    expect(job).toContain('statuses?per_page=100');
    expect(job).toContain('actions/runs/${rid}/jobs');
    expect(job).toContain('verifiedDeploySuccess');
    expect(job).not.toContain('statuses?per_page=1"');
  });

  it('조회 실패는 lookup-failed로 차단하고, 적합성 판정에 lookupOk를 넘긴다', () => {
    const job = rb();
    expect(job).toContain('lookup_ok=false');
    expect(job).toContain('lookupOk: process.env.LOOKUP_OK');
    expect(job).toContain('LOOKUP_OK="$lookup_ok"');
  });
});

describe('되돌리기 서버 법률 확인과 상태 이력 페이지(PR 128)', () => {
  const rb = () => TEXT.slice(TEXT.indexOf('\n  rollback:\n'));

  it('서버 유효 법률 확인은 공용 스크립트가 맡고 되돌리기 판정보다 먼저 실행된다', () => {
    const job = rb();
    const query = job.indexOf('web-release-legal-check.mjs "$target_tag"');
    const decide = job.indexOf('rollbackDecision');
    expect(query).toBeGreaterThan(-1);
    expect(query).toBeLessThan(decide);
    expect(job).toContain('serverLegalMatch: process.env.SERVER_MATCH');
  });

  it('상태 이력은 페이지를 끝까지 읽되 상한을 두고 잘리면 판정에 넘긴다', () => {
    const job = rb();
    expect(job).toContain('&page=${page}');
    expect(job).toContain('mergeStatusPages');
    expect(job).toContain('historyTruncated: process.env.HISTORY_TRUNCATED');
  });
});

describe('복구 경로 공통 스크립트와 문서(PR 128 보완 4)', () => {
  const SCRIPT = readFileSync(path.join(ROOT, 'scripts/web-release-legal-check.mjs'), 'utf8');
  const WF = readFileSync(path.join(ROOT, '.github/workflows/web-release.yml'), 'utf8');
  const DOC = readFileSync(path.join(ROOT, 'docs/deploy/cloudflare.md'), 'utf8');

  it('수동·자동 복구가 같은 스크립트를 부른다(중복 구현 없음)', () => {
    const calls = WF.split('web-release-legal-check.mjs').length - 1;
    expect(calls).toBeGreaterThanOrEqual(2);
    expect(WF).not.toContain('import { serverLegalDecision }');
  });
  it('스크립트는 저장소 상수 주소와 계약 경로를 쓰고 대상 SHA 파일만 읽는다', () => {
    expect(SCRIPT).toContain('HUB_API_ORIGIN');
    expect(SCRIPT).toContain('LEGAL_CURRENT_PATH');
    expect(SCRIPT).toContain('serverLegalDecision');
    expect(SCRIPT).toContain('execFileSync');
    expect(SCRIPT).toContain('AbortSignal.timeout(10_000)');
  });
  it('자동 되돌리기는 법률 확인을 통과한 뒤에만 versions deploy를 한다', () => {
    const auto = WF.indexOf('web-release-legal-check.mjs "$live_tag"');
    const deploy = WF.indexOf('$WR versions deploy "${live}@100"');
    expect(auto).toBeGreaterThan(-1);
    expect(deploy).toBeGreaterThan(auto);
    expect(WF.slice(auto, deploy)).toContain('사람 확인 필요');
  });
  it('문서와 워크플로에 Cloudflare 대시보드 직접 되돌리기 안내가 없다', () => {
    expect(DOC).not.toContain('대시보드에서 직접 되돌린다');
    expect(DOC).not.toContain('Owner가 Cloudflare 화면에서 직접 되돌린다');
    expect(WF).not.toContain('Owner가 Cloudflare 화면에서 직접 되돌린다');
    expect(DOC).toContain('revert');
  });
  it('12.4 켜는 순서에 법률 서버 조회와 새 웹 출시가 선행 조건으로 있다', () => {
    const sec = DOC.slice(DOC.indexOf('### 12.4'), DOC.indexOf('### 12.5'));
    expect(sec).toMatch(/선행 조건/);
    expect(sec).toMatch(/서버 법률 조회/);
    expect(sec).toMatch(/새 웹이 먼저 공개/);
  });
});
