// RPL-605: 공식 클라이언트 허용 목록과 앱 전환 거부 시험. 모든 값은 합성 데이터다.
import { describe, expect, it, vi } from 'vitest';

import { DEVAI_AUTH_ENABLED } from '@/constants/devai-auth-flag';
import { DISCONNECT_APPS, disconnectAppName } from '@/constants/official-apps-copy';
import { ALLOWED_CLIENT_IDS, isAllowedClientId } from '@/lib/beta-api/client-apps';
import { isConsentEntry, parseConsentEntry } from '@/lib/beta-api/consent-entry';
import { APPROVED_BETA_API_ORIGIN } from '@/lib/beta-api/origin';
import {
  DISCONNECT_CONFIG,
  DISCONNECT_SESSION_STORAGE_KEY,
  type DisconnectConfig,
  type KeyValueStore,
  type ReturnLocation,
  buildHandoffRequest,
  buildStartUrl,
  confirmRetry,
  isDisconnectReady,
  resumeDisconnect,
  startDisconnect,
} from '@/lib/beta-api/disconnect-handoff';

vi.mock('@/constants/devai-auth-flag', () => ({ DEVAI_AUTH_ENABLED: false }));

const CLAUDE_URL = 'https://claude.ai/oauth/mcp-oauth-client-metadata';
const CHATGPT_URL = 'https://chatgpt.com/oauth/client.json';
const HASH = 'a'.repeat(64);
const UID = 'uid-123';
const KEY = 'k'.repeat(64);
const NOW = 1_000_000;
const OAUTH = 'https://oauth.example.test';
const HANDOFF = APPROVED_BETA_API_ORIGIN;
const READY: DisconnectConfig = {
  enabled: true,
  clientId: 'devai-claude',
  oauthHost: OAUTH,
  startPath: '/disconnect/start',
  consumePath: '/disconnect/consume',
  handoffOrigin: HANDOFF,
};
const q = (o: Record<string, string>) => '?' + new URLSearchParams(o).toString();

function memStore(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function flowDeps() {
  return {
    store: memStore(),
    assign: vi.fn<(url: string) => void>(),
    replaceUrl: vi.fn<(url: string) => void>(),
    now: () => NOW,
    newKey: () => KEY,
  };
}

describe('허용 목록 (client-apps.ts 한 곳)', () => {
  it('lists exactly devai-claude, devai-chatgpt and the two official URLs', () => {
    expect([...ALLOWED_CLIENT_IDS].sort()).toEqual(
      ['devai-claude', 'devai-chatgpt', CLAUDE_URL, CHATGPT_URL].sort(),
    );
  });

  it.each(['devai-claude', 'devai-chatgpt', CLAUDE_URL, CHATGPT_URL])('accepts %s', (id) => {
    expect(isAllowedClientId(id)).toBe(true);
  });

  it.each([
    ['case change in host', 'https://Claude.ai/oauth/mcp-oauth-client-metadata'],
    ['case change in path', 'https://claude.ai/oauth/MCP-oauth-client-metadata'],
    ['trailing slash', CLAUDE_URL + '/'],
    ['query', CHATGPT_URL + '?x=1'],
    ['empty query mark', CHATGPT_URL + '?'],
    ['fragment', CHATGPT_URL + '#a'],
    ['http scheme', 'http://chatgpt.com/oauth/client.json'],
    ['other host', 'https://evil.example/oauth/client.json'],
    ['leading space', ' devai-chatgpt'],
    ['trailing newline', 'devai-chatgpt\n'],
    ['unknown devai id', 'devai-other'],
    ['empty', ''],
    ['null', null],
    ['number', 42],
  ])('rejects %s', (_label, value) => {
    expect(isAllowedClientId(value)).toBe(false);
  });

  it('names each app for the screen and never shows the address', () => {
    expect(disconnectAppName(CHATGPT_URL)).toBe('ChatGPT');
    expect(disconnectAppName(CLAUDE_URL)).toBe('Claude');
    expect(disconnectAppName('devai-claude')).toBe('Claude (클라이언트 ID를 직접 넣음)');
    expect(disconnectAppName('devai-chatgpt')).toBe('ChatGPT (클라이언트 ID를 직접 넣음)');
    expect(disconnectAppName('https://evil.example/x')).toBeNull();
    expect(DISCONNECT_APPS.map((app) => app.clientId as string).sort()).toEqual(
      [...ALLOWED_CLIENT_IDS].sort(),
    );
  });
});

describe('동의 진입 clientId 형식 (consent-entry.ts)', () => {
  it('keeps the old format and adds the two exact URLs', () => {
    expect(DEVAI_AUTH_ENABLED).toBe(false);
    for (const clientId of ['client_1-A', 'devai-claude', CLAUDE_URL, CHATGPT_URL]) {
      const result = parseConsentEntry(q({ clientId, interactionUid: UID, bindingHash: HASH }));
      expect(result).toEqual({
        kind: 'ok',
        entry: { clientId, interactionUid: UID, bindingHash: HASH },
      });
    }
  });

  it.each([
    CLAUDE_URL.toUpperCase(),
    CLAUDE_URL + '/',
    CHATGPT_URL + '?x=1',
    CHATGPT_URL + '#frag',
    'https://chatgpt.com/oauth/client.json/',
    'https://evil.example/oauth/client.json',
    'https://claude.ai/oauth/mcp-oauth-client-metadata.evil',
    'https://chatgpt.com/oauth/client.json%20',
  ])('rejects URL-like clientId %s', (clientId) => {
    expect(isConsentEntry({ clientId, interactionUid: UID, bindingHash: HASH })).toBe(false);
    expect(parseConsentEntry(q({ clientId, interactionUid: UID, bindingHash: HASH }))).toEqual({
      kind: 'invalid',
    });
  });
});

describe('연결 해제 앱 전환 거부', () => {
  it('starts with a URL app and puts that app into the start query', () => {
    const deps = flowDeps();
    const config = { ...READY, clientId: CHATGPT_URL };
    expect(startDisconnect(deps, config, CHATGPT_URL)).toEqual({ kind: 'navigating' });
    expect(new URL(deps.assign.mock.calls[0][0]).searchParams.get('clientId')).toBe(CHATGPT_URL);
    expect(JSON.parse(deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY)!).clientId).toBe(
      CHATGPT_URL,
    );
  });

  it('refuses to start with an id outside the allowed list', () => {
    const deps = flowDeps();
    expect(startDisconnect(deps, READY, 'devai-unknown')).toEqual({ kind: 'unavailable' });
    expect(buildStartUrl(READY, CLAUDE_URL + '/', KEY)).toBeNull();
    expect(deps.assign).not.toHaveBeenCalled();
    expect(deps.store.map.size).toBe(0);
  });

  it('handoff request refuses an id outside the allowed list', () => {
    const input = {
      accessToken: 'token',
      clientId: 'https://claude.ai/oauth/mcp-oauth-client-metadata?x',
      disconnectKey: KEY,
      bindingHash: HASH,
      interactionUid: UID,
    };
    expect(buildHandoffRequest(input, HANDOFF)).toBeNull();
    expect(buildHandoffRequest({ ...input, clientId: CHATGPT_URL }, HANDOFF)).not.toBeNull();
  });

  it('return with a different app is rejected and keeps the stored key', async () => {
    const deps = flowDeps();
    startDisconnect(deps, { ...READY, clientId: CHATGPT_URL }, CHATGPT_URL);
    const stored = deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY);
    const transport = Object.assign(vi.fn(), { origin: HANDOFF });
    const location: ReturnLocation = {
      pathname: '/disconnect',
      search: '',
      hash: `#interactionUid=${UID}&bindingHash=${HASH}`,
    };
    const result = await resumeDisconnect(
      deps,
      READY,
      'devai-claude',
      transport as never,
      location,
    );
    expect(result).toEqual({ kind: 'failed', reason: 'app_mismatch' });
    expect(transport).not.toHaveBeenCalled();
    expect(deps.store.map.get(DISCONNECT_SESSION_STORAGE_KEY)).toBe(stored);
  });

  it('retry with a different app does nothing', () => {
    const deps = flowDeps();
    startDisconnect(deps, { ...READY, clientId: CHATGPT_URL }, CHATGPT_URL);
    deps.assign.mockClear();
    expect(confirmRetry(deps, READY, 'devai-claude')).toEqual({ kind: 'unavailable' });
    expect(deps.assign).not.toHaveBeenCalled();
  });
});

describe('기존 devai-claude 흐름과 꺼짐 상태는 그대로', () => {
  it('default config still uses devai-claude', () => {
    expect(DISCONNECT_CONFIG.clientId).toBe('devai-claude');
  });

  it('a stored session without clientId is read as devai-claude (legacy)', async () => {
    const deps = flowDeps();
    deps.store.setItem(
      DISCONNECT_SESSION_STORAGE_KEY,
      JSON.stringify({ disconnectKey: KEY, startedAt: NOW }),
    );
    const transport = Object.assign(
      vi.fn(async () => ({ kind: 'ok' as const, nonce: 'n'.repeat(32) })),
      { origin: HANDOFF },
    );
    const result = await resumeDisconnect(deps, READY, 'devai-claude', transport as never, {
      pathname: '/disconnect',
      search: '',
      hash: `#interactionUid=${UID}&bindingHash=${HASH}`,
    });
    expect(result.kind).toBe('consume_navigating');
  });

  it('disabled flag keeps every disconnect path off', () => {
    expect(isDisconnectReady({ ...READY, enabled: false })).toBe(false);
    const deps = flowDeps();
    expect(startDisconnect(deps, { ...READY, enabled: false }, 'devai-claude')).toEqual({
      kind: 'unavailable',
    });
    expect(deps.assign).not.toHaveBeenCalled();
  });
});
