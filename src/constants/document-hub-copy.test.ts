import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HUB_COPY, pickHubCopy, type HubCopyKey } from './document-hub-copy';

const KEYS = Object.keys(HUB_COPY) as HubCopyKey[];

describe('document hub copy candidates (RPL-633)', () => {
  it.each(KEYS)('%s: off stays the published text, on is a different candidate', (key) => {
    const pair = HUB_COPY[key];
    expect(pickHubCopy(false, key)).toBe(pair.off);
    expect(pickHubCopy(true, key)).toBe(pair.on);
    expect(pair.on).not.toBe(pair.off);
  });

  it.each(KEYS)('%s: on text never widens the 100-day period to the documents', (key) => {
    expect(HUB_COPY[key].on).not.toContain('100일');
  });
});

describe('document hub switch wiring', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('shows the candidate copy and hub rows only when the switch is on', async () => {
    vi.stubEnv('VITE_DEVAI_DOCUMENT_HUB_ENABLED', 'true');
    const { buildPrivacyPolicy } = await import('./privacy-policy');
    const { LEGAL_OWNER_FIELDS } = await import('./legal-owner-fields');
    const doc = buildPrivacyPolicy(LEGAL_OWNER_FIELDS);
    const text = JSON.stringify(doc);
    expect(text).toContain(HUB_COPY.toolBullet.on);
    expect(text).toContain('문서 허브 호출 횟수 기록');
    expect(text).not.toContain(HUB_COPY.toolBullet.off);
  });

  it('keeps the published copy when the switch is off', async () => {
    vi.stubEnv('VITE_DEVAI_DOCUMENT_HUB_ENABLED', '');
    const { buildPrivacyPolicy } = await import('./privacy-policy');
    const { LEGAL_OWNER_FIELDS } = await import('./legal-owner-fields');
    const text = JSON.stringify(buildPrivacyPolicy(LEGAL_OWNER_FIELDS));
    expect(text).toContain(HUB_COPY.toolBullet.off);
    expect(text).not.toContain('문서 허브 호출 횟수 기록');
  });
});
