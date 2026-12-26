import { describe, expect, it } from 'vitest';

import { findDocumentHubGateError } from '../../scripts/document-hub-gate';

const build = { api: undefined, mode: 'production', root: '/repo', outDir: 'dist' };
const mock = { ...build, mode: 'e2e-mock', outDir: 'node_modules/.cache/devai-e2e-mock' };

describe('document hub build gate', () => {
  it('stops a production build that turns the fake screens on', () => {
    expect(findDocumentHubGateError({ ...build, flag: 'true' })).toMatch(/가짜 자료/);
  });

  it.each(['', 'false', 'TRUE', '1'])('treats the api switch %j as off', (api) => {
    expect(findDocumentHubGateError({ ...build, api, flag: 'true' })).toMatch(/가짜 자료/);
  });

  it('still stops a production build that uses the real api, until release', () => {
    expect(findDocumentHubGateError({ ...build, api: 'true', flag: 'true' })).toMatch(/공개 전/);
  });

  it('gives no exception to a mock build aimed at the deploy folder', () => {
    expect(findDocumentHubGateError({ ...mock, outDir: 'dist', flag: 'true' })).not.toBeNull();
  });

  it.each([undefined, '', 'false', 'TRUE', '1'])('passes when the switch is %s', (flag) => {
    expect(findDocumentHubGateError({ ...build, flag })).toBeNull();
  });

  it('passes the screen-test build', () => {
    expect(findDocumentHubGateError({ ...mock, flag: 'true' })).toBeNull();
  });
});
