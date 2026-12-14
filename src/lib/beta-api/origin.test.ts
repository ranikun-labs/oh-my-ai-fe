import { parseApiOrigin, parseMcpServerUrl } from '@/lib/beta-api/origin';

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

  it('allows a full MCP URL with a path but rejects userinfo and fragment', () => {
    expect(parseMcpServerUrl('https://mcp.example.test/mcp')).toBe('https://mcp.example.test/mcp');
    expect(parseMcpServerUrl('https://user@mcp.example.test/mcp')).toBeNull();
    expect(parseMcpServerUrl('https://mcp.example.test/mcp#f')).toBeNull();
    expect(parseMcpServerUrl('http://mcp.example.test/mcp')).toBeNull();
  });

  it('rejects an MCP URL that contains # or @ anywhere in the raw value', () => {
    expect(parseMcpServerUrl('https://mcp.example.test/mcp?x=a@b')).toBeNull();
    expect(parseMcpServerUrl('https://mcp.example.test/a#b')).toBeNull();
    expect(parseMcpServerUrl('https://mcp.example.test/a@b')).toBeNull();
  });

  it('rejects an MCP URL whose normalized href differs from the raw value', () => {
    expect(parseMcpServerUrl('https://MCP.example.test/mcp')).toBeNull();
    expect(parseMcpServerUrl('https://mcp.example.test:443/mcp')).toBeNull();
  });
});
