import { describe, expect, it } from 'vitest';

import { findDocumentHubGateError } from '../../scripts/document-hub-gate';

const build = { mode: 'production', root: '/repo', outDir: 'dist' };
const mock = { ...build, mode: 'e2e-mock', outDir: 'node_modules/.cache/devai-e2e-mock' };

describe('document hub build gate', () => {
  it('stops a production build that turns the fake screens on', () => {
    expect(findDocumentHubGateError({ ...build, flag: 'true' })).toMatch(/document-hub-gate/);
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
