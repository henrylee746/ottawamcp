import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, test } from 'node:test';
import { buildMcpGuide, resolveMcpEndpoint } from '../src/mcp-guide.ts';
import { ToolRequest } from '../src/tools/caller.ts';

function headersFrom(entries: Record<string, string>): { get(name: string): string | null } {
  const normalized = new Map(Object.entries(entries).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    get(name: string) {
      return normalized.get(name.toLowerCase()) ?? null;
    },
  };
}

describe('resolveMcpEndpoint', () => {
  test('defaults to http://localhost:3000/mcp when headers are missing', () => {
    assert.deepEqual(resolveMcpEndpoint(headersFrom({})), {
      url: 'http://localhost:3000/mcp',
      isLocalhost: true,
    });
  });

  test('uses x-forwarded-proto and x-forwarded-host for hosted deployments', () => {
    assert.deepEqual(
      resolveMcpEndpoint(
        headersFrom({
          'x-forwarded-proto': 'https',
          'x-forwarded-host': 'ottawa.example.com',
          host: '127.0.0.1:3000',
        }),
      ),
      {
        url: 'https://ottawa.example.com/mcp',
        isLocalhost: false,
      },
    );
  });

  test('parses comma-separated forwarded headers, whitespace, and trailing slashes', () => {
    assert.deepEqual(
      resolveMcpEndpoint(
        headersFrom({
          'x-forwarded-proto': ' HTTPS , http ',
          'x-forwarded-host': ' transit.ottawa.dev/ , internal:3000 ',
        }),
      ),
      {
        url: 'https://transit.ottawa.dev/mcp',
        isLocalhost: false,
      },
    );
  });

  test('falls back to host header when x-forwarded-host is absent or empty', () => {
    assert.deepEqual(
      resolveMcpEndpoint(
        headersFrom({
          'x-forwarded-proto': 'https',
          'x-forwarded-host': '   ',
          host: 'transit.local:8443/',
        }),
      ),
      {
        url: 'https://transit.local:8443/mcp',
        isLocalhost: false,
      },
    );
  });

  test('detects localhost variants including ports and IPv6 loopback', () => {
    for (const [host, expectedHost] of [
      ['localhost:3000', 'localhost:3000'],
      ['LOCALHOST', 'LOCALHOST'],
      ['127.0.0.1:41234', '127.0.0.1:41234'],
      ['[::1]:3000', '[::1]:3000'],
      ['::1', '[::1]'],
    ] as const) {
      assert.deepEqual(resolveMcpEndpoint(headersFrom({ host })), {
        url: `http://${expectedHost}/mcp`,
        isLocalhost: true,
      });
    }
  });

  test('rejects invalid protocols and malformed host headers', () => {
    assert.deepEqual(
      resolveMcpEndpoint(
        headersFrom({
          'x-forwarded-proto': 'javascript',
          'x-forwarded-host': 'evil.example/path?x=1',
          host: 'localhost:4567',
        }),
      ),
      {
        url: 'http://localhost:4567/mcp',
        isLocalhost: true,
      },
    );

    assert.deepEqual(
      resolveMcpEndpoint(
        headersFrom({
          'x-forwarded-proto': 'ftp',
          host: 'bad host name',
        }),
      ),
      {
        url: 'http://localhost:3000/mcp',
        isLocalhost: true,
      },
    );

    for (const crafted of ['a;id', 'a&id', 'a$(id).com', 'a`id`.com', 'a"b.com']) {
      assert.deepEqual(resolveMcpEndpoint(headersFrom({ 'x-forwarded-host': crafted, host: 'localhost:3000' })), {
        url: 'http://localhost:3000/mcp',
        isLocalhost: true,
      });
    }
  });
});

describe('buildMcpGuide', () => {
  const EXPECTED_TOOLS = [
    'find_place',
    'find_stop',
    'find_route',
    'next_departures',
    'stop_schedule',
    'route_schedule',
    'commute_advice',
    'live_buses',
    'service_status',
    'reliability',
    'road_events',
    'park_and_ride',
  ];
  const EXPECTED_CLIENTS = ['claude', 'chatgpt', 'gemini', 'claude-code', 'other-http'];

  test('returns complete bilingual guide with all 5 clients, 9 prompts, and 12 tools', () => {
    const hosted = { url: 'https://ottawa.example.com/mcp', isLocalhost: false };
    const en = buildMcpGuide('en', hosted);
    const fr = buildMcpGuide('fr', hosted);

    assert.notEqual(en.title, fr.title);
    assert.notEqual(en.endpointIntro, fr.endpointIntro);
    assert.equal(en.endpointLocalNote, undefined);
    assert.equal(fr.endpointLocalNote, undefined);

    for (const guide of [en, fr]) {
      assert.deepEqual(
        guide.clients.map((client) => client.id),
        EXPECTED_CLIENTS,
      );
      assert.deepEqual(
        guide.tools.map((tool) => tool.name),
        EXPECTED_TOOLS,
      );
      assert.equal(guide.prompts.length, 9);

      for (const client of guide.clients) {
        assert.ok(client.label.length > 0);
        assert.ok(client.summary.length > 0);
        assert.ok(client.steps.length >= 2);
        assert.ok(client.connectPrompt.label.length > 0);
        assert.ok(client.connectPrompt.code.includes(hosted.url), `${client.id} connect prompt should include endpoint URL`);
      }

      const claude = guide.clients.find((c) => c.id === 'claude');
      assert.ok(claude?.installAction?.href.startsWith('https://claude.ai/customize/connectors?modal=add-custom-connector'));
      assert.ok(claude?.installAction?.href.includes(encodeURIComponent(hosted.url)));
      assert.equal(claude?.collapseDetails, true);
      const claudeSteps = claude?.steps.join(' ') ?? '';
      assert.ok(claudeSteps.includes(hosted.url));

      const claudeCode = guide.clients.find((c) => c.id === 'claude-code');
      assert.ok(claudeCode?.snippets.some((snippet) => snippet.code === `claude mcp add --transport http ottawa ${hosted.url}`));

      const other = guide.clients.find((c) => c.id === 'other-http');
      assert.ok(other?.installAction?.href.startsWith('cursor://anysphere.cursor-deeplink/mcp/install?name=ottawa&config='));
      assert.equal(other?.collapseDetails, true);
      const otherSnippets = other?.snippets.map((snippet) => snippet.code) ?? [];
      assert.ok(otherSnippets.some((code) => code.includes(`"url": ${JSON.stringify(hosted.url)}`)));
      assert.ok(otherSnippets.some((code) => code.includes('"args": ["-y", "@ottawamcp/server"]')));
      assert.ok(otherSnippets.includes('claude mcp add ottawa -- npx -y @ottawamcp/server'));

      for (const prompt of guide.prompts) {
        assert.ok(prompt.title.length > 0);
        assert.ok(prompt.prompt.length > 0);
        assert.ok(prompt.tools.length >= 1);
        for (const toolName of prompt.tools) {
          assert.ok(EXPECTED_TOOLS.includes(toolName), `Unknown tool ${toolName}`);
        }
      }

      for (const tool of guide.tools) {
        assert.ok(tool.summary.length > 0);
      }

      assert.ok(guide.limits.length >= 4);
    }
  });

  test('includes localhost note only when endpoint is localhost', () => {
    const local = { url: 'http://localhost:3000/mcp', isLocalhost: true };
    const enLocal = buildMcpGuide('en', local);
    const frLocal = buildMcpGuide('fr', local);

    assert.ok(enLocal.endpointLocalNote?.includes('claude.ai'));
    assert.ok(enLocal.endpointLocalNote?.includes(local.url));
    assert.ok(frLocal.endpointLocalNote?.includes('claude.ai'));
    assert.ok(frLocal.endpointLocalNote?.includes(local.url));
    for (const client of [...enLocal.clients, ...frLocal.clients]) {
      assert.ok(client.connectPrompt.code.includes(local.url), `${client.id} connect prompt should use the local endpoint`);
      if (client.id === 'claude') assert.equal(client.installAction, undefined, 'localhost must not offer remote Claude.ai install button');
    }
  });

  test('guide and docs/tools.md document the exact same tool names as ToolRequest', () => {
    const callable = ToolRequest.options.map((option) => option.shape.tool.value).sort();
    const hosted = { url: 'https://ottawa.example.com/mcp', isLocalhost: false };
    assert.deepEqual(buildMcpGuide('en', hosted).tools.map((tool) => tool.name).sort(), callable);
    assert.deepEqual(buildMcpGuide('fr', hosted).tools.map((tool) => tool.name).sort(), callable);

    const toolsDoc = readFileSync(resolve(import.meta.dirname, '../../../docs/tools.md'), 'utf8');
    const documented = [...toolsDoc.matchAll(/^\| `([a-z_]+)` \|/gm)].map((match) => match[1]!).sort();
    assert.deepEqual(documented, callable, 'Update docs/tools.md so its table lists every tool in ToolRequest.');
  });
});
