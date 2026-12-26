import { describe, expect, it } from 'vitest';

import { findHubLegalGateError } from '../../scripts/legal-fields-gate';

const build = { mode: 'production', root: '/repo', outDir: 'dist' };
const mock = { ...build, mode: 'e2e-mock', outDir: 'node_modules/.cache/devai-e2e-mock' };
const confirmed = { reviewed: true, effectiveDate: '2027-01-15' };

describe('document hub legal gate (RPL-633)', () => {
  it('stops a production build that turns the hub on before legal review and effective date', () => {
    const error = findHubLegalGateError({
      ...build,
      hubFlag: 'true',
      reviewed: false,
      effectiveDate: null,
    });
    expect(error).toMatch(/법률 확인과 시행일이 확정되지 않았습니다/);
  });

  it('stops when the review is done but the effective date is missing or not a date', () => {
    for (const effectiveDate of [null, '', '2027-1-5', '2027-13-01', 'TBD']) {
      expect(
        findHubLegalGateError({ ...build, hubFlag: 'true', reviewed: true, effectiveDate }),
      ).not.toBeNull();
    }
  });

  it('passes a production build only when both review and a valid date are set', () => {
    expect(findHubLegalGateError({ ...build, hubFlag: 'true', ...confirmed })).toBeNull();
  });

  it('passes when the switch is off, whatever the legal state', () => {
    expect(
      findHubLegalGateError({ ...build, hubFlag: undefined, reviewed: false, effectiveDate: null }),
    ).toBeNull();
  });

  it('passes the screen-test build', () => {
    expect(
      findHubLegalGateError({ ...mock, hubFlag: 'true', reviewed: false, effectiveDate: null }),
    ).toBeNull();
  });
});
