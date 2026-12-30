// 문서 허브를 여는 조건과 빌드 검사를 고정한다(RPL-633). 날짜는 합성 값이며 실제 시행일이 아니다.
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { candidateBundleProblem } from '../../scripts/check-hub-off-bundle.mjs';
import {
  findHubBundleError,
  hubBuildState,
  renderedModuleIds,
  resolveHubOpen,
} from '../../scripts/document-hub-gate';
import { E2E_MOCK_OUT_DIR } from '../../scripts/legal-fields-gate';
import { APPROVED_BETA_API_ORIGIN } from '../lib/beta-api/origin';
import type { HubLegalRecord } from './document-hub-legal';

const yes = (days: number) => ({ days, confirmed: true });
const DONE: HubLegalRecord = {
  reviewed: true,
  effectiveDate: '2030-03-10',
  noticeDate: '2030-03-01',
  periods: { backup: yes(35), withdrawal: yes(5), deletionMark: yes(40) },
};
const API = APPROVED_BETA_API_ORIGIN;

describe('문서 허브를 여는 조건', () => {
  it.each<[string, string | null, string, HubLegalRecord, boolean]>([
    ['시행일 당일', API, '2030-03-10', DONE, true],
    ['시행일 뒤', API, '2030-03-11', DONE, true],
    ['시행 전날(예고)', API, '2030-03-09', DONE, false],
    ['API 주소 없음', null, '2030-03-10', DONE, false],
    ['승인되지 않은 주소', 'https://api.example.test', '2030-03-10', DONE, false],
    ['법률 확인 전', API, '2030-03-10', { ...DONE, reviewed: false }, false],
    [
      '기간 하나 미확정',
      API,
      '2030-03-10',
      { ...DONE, periods: { ...DONE.periods, withdrawal: { days: 5, confirmed: false } } },
      false,
    ],
  ])('%s', (_name, api, today, legal, open) => {
    expect(resolveHubOpen(api, today, legal)).toBe(open);
  });

  it('저장소의 지금 기록으로는 날짜와 상관없이 열리지 않는다', () => {
    expect(resolveHubOpen(API, '2099-12-31')).toBe(false);
  });

  it('시험용 모드는 임시 폴더와 개발 서버에서만 예시 자료로 열고, 배포 폴더로는 열지 않는다', () => {
    const base = { root: path.resolve('.'), apiOrigin: API, today: '2030-03-10' };
    const hub = { ...base, mode: 'e2e-mock-hub' };
    const sample = { open: true, sample: true };
    const closed = { open: false, sample: false };
    expect(hubBuildState({ ...hub, command: 'build', outDir: E2E_MOCK_OUT_DIR })).toEqual(sample);
    expect(hubBuildState({ ...hub, command: 'serve', outDir: 'dist' })).toEqual(sample);
    expect(hubBuildState({ ...hub, command: 'build', outDir: 'dist' })).toEqual(closed);
    const product = { ...base, mode: 'production', command: 'build' as const, outDir: 'dist' };
    expect(hubBuildState(product)).toEqual(closed);
    expect(hubBuildState({ ...product, legal: DONE })).toEqual({ open: true, sample: false });
  });
});

describe('결과물 검사', () => {
  const ENTRY = '/repo/src/pages/document-hub/entry.tsx';
  const open = { open: true, sample: false };
  const closed = { open: false, sample: false };

  it('닫힌 빌드에 허브 파일이 있거나 열린 빌드에 없으면 실패한다', () => {
    expect(findHubBundleError(closed, ['/repo/src/main.tsx'])).toBeNull();
    expect(findHubBundleError(closed, [ENTRY])).toMatch(/조건이 아닌데/);
    expect(findHubBundleError(open, [ENTRY])).toBeNull();
    expect(findHubBundleError(open, [])).toMatch(/결과물에 없습니다/);
  });

  it('닫힌 빌드에 후보 문구 모듈이 코드로 들어가면 실패한다', () => {
    const candidates = '/repo/src/constants/document-hub-candidates.ts';
    expect(findHubBundleError(closed, [candidates])).toMatch(/조건이 아닌데/);
    expect(findHubBundleError(open, [ENTRY, candidates])).toBeNull();
  });

  it('코드가 빠진 후보 모듈 import는 결과물에 든 것으로 보지 않는다', () => {
    const candidates = '/repo/src/constants/document-hub-candidates.ts';
    const bundle = {
      'main.js': {
        type: 'chunk',
        modules: {
          '/repo/src/main.tsx': { renderedLength: 10 },
          [candidates]: { renderedLength: 0 },
        },
      },
      'style.css': { type: 'asset' },
    };
    expect(renderedModuleIds(bundle)).toEqual(['/repo/src/main.tsx']);
    expect(findHubBundleError(closed, renderedModuleIds(bundle))).toBeNull();
  });

  it('예시 자료는 시험용 결과물에만 들어갈 수 있다', () => {
    const modules = [ENTRY, '/repo/src/lib/document-hub/mock.ts'];
    expect(findHubBundleError(open, modules)).toMatch(/예시 자료/);
    expect(findHubBundleError({ open: true, sample: true }, modules)).toBeNull();
  });

  it('후보 문구는 확인 전이면 0개, 확인 뒤에는 0개이거나 모두여야 한다', () => {
    expect(candidateBundleProblem(false, false, 0, 4)).toBeNull();
    expect(candidateBundleProblem(false, false, 4, 4)).toMatch(/확인 전/);
    expect(candidateBundleProblem(true, false, 0, 4)).toBeNull();
    expect(candidateBundleProblem(true, false, 4, 4)).toBeNull();
    expect(candidateBundleProblem(true, false, 2, 4)).toMatch(/일부만/);
    expect(candidateBundleProblem(false, true, 4, 4)).toBeNull();
    expect(candidateBundleProblem(false, true, 0, 4)).toMatch(/4개 없습니다/);
  });
});
