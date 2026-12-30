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

const yes = (days: number) => ({ days, fixed: true });
// 합성 기록. 시행은 2030-03-10 18:00 KST다.
const DONE: HubLegalRecord = {
  ownerFixed: true,
  effectiveDate: '2030-03-10',
  effectiveTime: '18:00',
  noticeDate: '2030-03-01',
  periods: { backup: yes(35), withdrawal: yes(5), deletionMark: yes(40) },
};
const API = APPROVED_BETA_API_ORIGIN;
const BEFORE = Date.parse('2030-03-10T17:59:59+09:00');
const AT = Date.parse('2030-03-10T18:00:00+09:00');

describe('문서 허브를 여는 조건', () => {
  it.each<[string, string | null, number, HubLegalRecord, boolean]>([
    ['시행 시각 정각', API, AT, DONE, true],
    ['시행 뒤', API, AT + 86_400_000, DONE, true],
    ['시행 1초 전(예고)', API, BEFORE, DONE, false],
    ['시행 전날(예고)', API, AT - 86_400_000, DONE, false],
    ['API 주소 없음', null, AT, DONE, false],
    ['승인되지 않은 주소', 'https://api.example.test', AT, DONE, false],
    ['값 확정 전', API, AT, { ...DONE, ownerFixed: false }, false],
    [
      '기간 하나 미확정',
      API,
      AT,
      { ...DONE, periods: { ...DONE.periods, withdrawal: { days: 5, fixed: false } } },
      false,
    ],
  ])('%s', (_name, api, now, legal, open) => {
    expect(resolveHubOpen(api, now, legal)).toBe(open);
  });

  it('저장소의 실제 기록은 시행 시각 전에는 열지 않고, 시행 시각부터 연다', () => {
    expect(resolveHubOpen(API, Date.parse('2026-12-30T17:59:59+09:00'))).toBe(false);
    expect(resolveHubOpen(API, Date.parse('2026-12-30T18:00:00+09:00'))).toBe(true);
  });

  it('시험용 모드는 임시 폴더와 개발 서버에서만 예시 자료로 열고, 배포 폴더로는 열지 않는다', () => {
    const base = { root: path.resolve('.'), apiOrigin: API, now: AT };
    const hub = { ...base, mode: 'e2e-mock-hub' };
    const sample = { open: true, sample: true };
    const closed = { open: false, sample: false };
    expect(hubBuildState({ ...hub, command: 'build', outDir: E2E_MOCK_OUT_DIR })).toEqual(sample);
    expect(hubBuildState({ ...hub, command: 'serve', outDir: 'dist' })).toEqual(sample);
    expect(
      hubBuildState({
        ...hub,
        command: 'build',
        outDir: 'dist',
        legal: { ...DONE, ownerFixed: false },
      }),
    ).toEqual(closed);
    const product = { ...base, mode: 'production', command: 'build' as const, outDir: 'dist' };
    expect(hubBuildState({ ...product, legal: DONE, now: BEFORE })).toEqual(closed);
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

  it('후보 문구는 확정 전이면 0개, 확정 뒤에는 0개이거나 모두여야 한다', () => {
    expect(candidateBundleProblem(false, false, 0, 4)).toBeNull();
    expect(candidateBundleProblem(false, false, 4, 4)).toMatch(/확인 전/);
    expect(candidateBundleProblem(true, false, 0, 4)).toBeNull();
    expect(candidateBundleProblem(true, false, 4, 4)).toBeNull();
    expect(candidateBundleProblem(true, false, 2, 4)).toMatch(/일부만/);
    expect(candidateBundleProblem(false, true, 4, 4)).toBeNull();
    expect(candidateBundleProblem(false, true, 0, 4)).toMatch(/4개 없습니다/);
  });
});
