import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAgentToken,
  fetchAgentTokens,
  revokeAgentToken,
} from '../src/auth/agentTokenClient.ts';

test('agentTokenClient normalizes server URL, sends user auth header, and parses token responses', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });

    if (url.endsWith('/api/ktab/auth/agent-tokens') && init?.method === 'GET') {
      return new Response(
        JSON.stringify({
          tokens: [
            {
              id: 'tok000000000001',
              name: 'Claude Code',
              tokenPrefix: 'ktab_pat_abc123...wxyz',
              created: '2026-12-24 09:00:00.000Z',
              lastUsedAt: '',
              lastUsedIp: '',
              expiresAtMs: 0,
              expired: false,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith('/api/ktab/auth/agent-tokens') && init?.method === 'POST') {
      const parsed = JSON.parse(String(init.body || '{}')) as {
        name?: string;
        expiresInDays?: number;
      };
      return new Response(
        JSON.stringify({
          token: 'ktab_pat_1234567890abcdefghijklmnopqrstuvwxyzABCD',
          item: {
            id: 'tok000000000002',
            name: parsed.name || '本地 AI Agent',
            tokenPrefix: 'ktab_pat_123456...ABCD',
            created: '2026-12-24 09:05:00.000Z',
            lastUsedAt: '',
            lastUsedIp: '',
            expiresAtMs: 0,
            expired: false,
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/ktab/auth/agent-tokens/tok000000000002') && init?.method === 'DELETE') {
      return new Response(JSON.stringify({ revoked: true, id: 'tok000000000002' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
  }) as typeof fetch;

  try {
    const list = await fetchAgentTokens('http://localhost:8090/', 'jwt-user-token');
    assert.equal(list.length, 1);
    assert.equal(list[0]?.name, 'Claude Code');
    assert.equal(calls[0]?.url, 'http://localhost:8090/api/ktab/auth/agent-tokens');
    assert.equal(
      (calls[0]?.init?.headers as Record<string, string>).Authorization,
      'jwt-user-token'
    );

    const created = await createAgentToken('http://localhost:8090/', 'jwt-user-token', {
      name: 'Antigravity',
      expiresInDays: 90,
    });
    assert.match(created.token, /^ktab_pat_/);
    assert.equal(created.item.name, 'Antigravity');

    await revokeAgentToken('http://localhost:8090/', 'jwt-user-token', 'tok000000000002');
    assert.equal(calls.length, 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
