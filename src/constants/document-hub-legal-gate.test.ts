import { describe, expect, it } from 'vitest';

import { findHubLegalGateError } from '../../scripts/legal-fields-gate';

const build = { mode: 'production', root: '/repo', outDir: 'dist' };
const mock = { ...build, mode: 'e2e-mock', outDir: 'node_modules/.cache/devai-e2e-mock' };
const confirmed = { ownerFixed: true, effectiveDate: '2027-01-15' };

describe('document hub legal gate (RPL-633)', () => {
  it('stops a production build that turns the hub on before legal review and effective date', () => {
    const error = findHubLegalGateError({
      ...build,
      hubFlag: 'true',
      ownerFixed: false,
      effectiveDate: null,
    });
    expect(error).toMatch(/법률 확인과 시행일이 확정되지 않았습니다/);
  });

  it('stops when the review is done but the effective date is missing or not a date', () => {
    for (const effectiveDate of [null, '', '2027-1-5', '2027-13-01', 'TBD']) {
      expect(
        findHubLegalGateError({ ...build, hubFlag: 'true', ownerFixed: true, effectiveDate }),
      ).not.toBeNull();
    }
  });

  it('passes a production build only when both review and a valid date are set', () => {
    expect(findHubLegalGateError({ ...build, hubFlag: 'true', ...confirmed })).toBeNull();
  });

  it('passes when the switch is off, whatever the legal state', () => {
    expect(
      findHubLegalGateError({
        ...build,
        hubFlag: undefined,
        ownerFixed: false,
        effectiveDate: null,
      }),
    ).toBeNull();
  });

  it('passes the screen-test build', () => {
    expect(
      findHubLegalGateError({ ...mock, hubFlag: 'true', ownerFixed: false, effectiveDate: null }),
    ).toBeNull();
  });
});

import { findHubCopyGateError } from '../../scripts/legal-fields-gate';
import { buildHubPrivacyPolicy } from './privacy-policy-hub';
import { buildHubTerms } from './terms-hub';
import { LEGAL_OWNER_FIELDS } from './legal-owner-fields';

describe('document hub copy gate (RPL-633)', () => {
  const docs = [buildHubPrivacyPolicy(LEGAL_OWNER_FIELDS), buildHubTerms(LEGAL_OWNER_FIELDS)];
  const copy = { ...build, hubFlag: 'true', termsVersion: '1.1', documents: docs };

  it('regression: still fails with ownerFixed and a date set, because the candidate copy keeps 확인 중 marks', () => {
    expect(findHubLegalGateError({ ...build, hubFlag: 'true', ...confirmed })).toBeNull();
    expect(findHubCopyGateError(copy)).toMatch(/확정 전 표시/);
  });

  it('fails while the terms version is still 1.0', () => {
    expect(findHubCopyGateError({ ...copy, termsVersion: '1.0' })).toMatch(/버전 1\.0/);
  });

  it('passes clean candidate documents with a new version', () => {
    const clean = [{ title: 'x', meta: '시행일: 2027-01-15', intro: [], sections: [] }];
    expect(findHubCopyGateError({ ...copy, documents: clean })).toBeNull();
  });

  it('passes the screen-test build even with the bracket marks', () => {
    expect(
      findHubCopyGateError({ ...mock, hubFlag: 'true', termsVersion: '1.0', documents: docs }),
    ).toBeNull();
  });

  it('passes when the switch is not exactly true', () => {
    expect(findHubCopyGateError({ ...copy, hubFlag: 'TRUE', termsVersion: '1.0' })).toBeNull();
  });
});
