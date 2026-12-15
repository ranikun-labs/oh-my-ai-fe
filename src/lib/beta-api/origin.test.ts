import { parseApiOrigin, parseHttpsHref, parseMcpServerUrl } from '@/lib/beta-api/origin';

const MCP = 'https://mcp.devai.ranikunlabs.com/mcp';

describe('origin format checks', () => {
  it('accepts a plain https origin only', () => {
    expect(parseApiOrigin('https://api.example.test')).toBe('https://api.example.test');
    expect(parseApiOrigin('https://api.example.test:8443')).toBe('https://api.example.test:8443');
  });

  it('rejects userinfo, path, query, fragment, non-https, and null', () => {
    for (const v of [
      'https://user@api.example.test',
      'https://user:pw@api.example.test',
      'https://api.example.test/path',
      'https://api.example.test/',
      'https://api.example.test?q=1',
      'https://api.example.test#x',
      'http://api.example.test',
      'javascript:alert(1)',
    ]) {
      expect(parseApiOrigin(v)).toBeNull();
    }
    expect(parseApiOrigin(null)).toBeNull();
  });

  it('accepts the confirmed MCP URL with its path', () => {
    expect(parseMcpServerUrl(MCP)).toBe(MCP);
  });

  it('rejects any MCP host outside the allowlist', () => {
    expect(parseMcpServerUrl('https://mcp.example.test/mcp')).toBeNull();
    expect(parseMcpServerUrl('https://evil.devai.ranikunlabs.com/mcp')).toBeNull();
    expect(parseMcpServerUrl('https://devai.ranikunlabs.com/mcp')).toBeNull();
  });

  it('rejects trailing dot, IP literal, punycode, and uppercase host variants', () => {
    expect(parseMcpServerUrl('https://mcp.devai.ranikunlabs.com./mcp')).toBeNull();
    expect(parseMcpServerUrl('https://203.0.113.7/mcp')).toBeNull();
    expect(parseMcpServerUrl('https://[2001:db8::1]/mcp')).toBeNull();
    expect(parseMcpServerUrl('https://xn--mcp-example.devai.ranikunlabs.com/mcp')).toBeNull();
    expect(parseMcpServerUrl('https://MCP.devai.ranikunlabs.com/mcp')).toBeNull();
  });

  it('rejects userinfo, fragment, and any # or @ in the raw MCP value', () => {
    expect(parseMcpServerUrl('https://user@mcp.devai.ranikunlabs.com/mcp')).toBeNull();
    expect(parseMcpServerUrl(`${MCP}#f`)).toBeNull();
    expect(parseMcpServerUrl(`${MCP}?x=a@b`)).toBeNull();
    expect(parseMcpServerUrl(`${MCP}?x=#`)).toBeNull();
  });

  it('rejects http for the MCP URL', () => {
    expect(parseMcpServerUrl('http://mcp.devai.ranikunlabs.com/mcp')).toBeNull();
  });

  it('checks the Identity href as https only', () => {
    expect(parseHttpsHref('https://auth.example.test/signup')).toBe(
      'https://auth.example.test/signup',
    );
    expect(parseHttpsHref('http://auth.example.test/signup')).toBeNull();
  });
});
