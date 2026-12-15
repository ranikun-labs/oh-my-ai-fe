import {
  BETA_PUBLIC_API_ENABLED,
  resolveBetaOrigins,
  type BetaOriginEnv,
} from '@/constants/beta-api';

const FILLED: BetaOriginEnv = {
  VITE_APP_ORIGIN: 'https://app.example.test',
  VITE_BETA_API_ORIGIN: 'https://api.devai.ranikunlabs.com',
  VITE_OAUTH_ISSUER_ORIGIN: 'https://oauth.example.test',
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
    expect(resolved.oauthIssuerOrigin).toBe('https://oauth.example.test');
    expect(resolved.mcpServerUrl).toBe('https://mcp.devai.ranikunlabs.com/mcp');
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
