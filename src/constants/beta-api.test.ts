import {
  BETA_PUBLIC_API_ENABLED,
  resolveBetaOrigins,
  type BetaOriginEnv,
} from '@/constants/beta-api';

const FILLED: BetaOriginEnv = {
  VITE_APP_ORIGIN: 'https://app.example.test',
  VITE_BETA_API_ORIGIN: 'https://api.devai.ranikunlabs.com',
  VITE_OAUTH_ISSUER_ORIGIN: 'https://oauth.devai.ranikunlabs.com',
  VITE_MCP_SERVER_URL: 'https://mcp.devai.ranikunlabs.com/mcp',
};

describe('beta origin configuration', () => {
  it('keeps the public API flag OFF in this change', () => {
    expect(BETA_PUBLIC_API_ENABLED).toBe(false);
  });

  it('returns null for every origin when no variable is set', () => {
    expect(resolveBetaOrigins({})).toEqual({
      appOrigin: null,
      betaApiOrigin: null,
      oauthIssuerOrigin: null,
      mcpServerUrl: null,
    });
  });

  it('does not call the beta API when the flag is OFF even if its variable is set', () => {
    const resolved = resolveBetaOrigins(FILLED, false);
    expect(resolved.betaApiOrigin).toBeNull();
    expect(resolved.appOrigin).toBe('https://app.example.test');
    expect(resolved.oauthIssuerOrigin).toBe('https://oauth.devai.ranikunlabs.com');
    expect(resolved.mcpServerUrl).toBe('https://mcp.devai.ranikunlabs.com/mcp');
  });

  it('accepts the OAuth issuer origin only when it exactly equals the approved constant', () => {
    for (const bad of [
      'https://oauth.example.test',
      'https://oauth.devai.ranikunlabs.com/',
      'https://oauth.devai.ranikunlabs.com:8443',
      'http://oauth.devai.ranikunlabs.com',
      'https://evil.oauth.devai.ranikunlabs.com',
    ]) {
      expect(
        resolveBetaOrigins({ ...FILLED, VITE_OAUTH_ISSUER_ORIGIN: bad }).oauthIssuerOrigin,
      ).toBeNull();
    }
  });

  it('passes the beta API origin through only when the flag is ON', () => {
    expect(resolveBetaOrigins(FILLED, true).betaApiOrigin).toBe(
      'https://api.devai.ranikunlabs.com',
    );
  });

  it('rejects an https origin that is not the approved one (M-02)', () => {
    expect(
      resolveBetaOrigins({ VITE_BETA_API_ORIGIN: 'https://api.other.example' }, true).betaApiOrigin,
    ).toBeNull();
  });

  // R-02: 공백이 붙은 값은 trim하지 않고 원문 그대로 거부한다. 수정 전 코드에서는 FAIL이어야 한다.
  it('rejects origin and MCP values with leading or trailing whitespace (R-02)', () => {
    const resolved = resolveBetaOrigins(
      {
        VITE_BETA_API_ORIGIN: ' https://api.devai.ranikunlabs.com',
        VITE_MCP_SERVER_URL: 'https://mcp.devai.ranikunlabs.com/mcp ',
      },
      true,
    );
    expect(resolved.betaApiOrigin).toBeNull();
    expect(resolved.mcpServerUrl).toBeNull();
    expect(
      resolveBetaOrigins({ VITE_BETA_API_ORIGIN: 'https://api.devai.ranikunlabs.com ' }, true)
        .betaApiOrigin,
    ).toBeNull();
  });

  it('treats blank, non-https, and malformed values as null', () => {
    const resolved = resolveBetaOrigins(
      {
        VITE_APP_ORIGIN: '   ',
        VITE_BETA_API_ORIGIN: 'http://api.example.test',
        VITE_OAUTH_ISSUER_ORIGIN: 'not a url',
        VITE_MCP_SERVER_URL: 'javascript:alert(1)',
      },
      true,
    );
    expect(resolved).toEqual({
      appOrigin: null,
      betaApiOrigin: null,
      oauthIssuerOrigin: null,
      mcpServerUrl: null,
    });
  });
});
