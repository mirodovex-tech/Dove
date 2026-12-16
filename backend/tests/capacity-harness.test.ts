import { describe, it, expect } from 'vitest';
import { createServer } from 'node:http';
import { once } from 'node:events';
import net from 'node:net';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  classify,
  distribution,
  percentile,
  scenarios,
  summarise,
  type Sample,
} from '../scripts/capacity/metrics.js';
import { installNetworkFence } from '../scripts/capacity/network-fence.js';
import { renderReport } from '../scripts/capacity/report.js';

describe('bounded isolated capacity harness', () => {
  it('uses nearest-rank percentiles and handles no successful samples honestly', () => {
    expect(percentile([], 0.95)).toBeNull();
    expect(percentile([9, 1, 3, 2], 0.5)).toBe(2);
    expect(percentile([9, 1, 3, 2], 0.95)).toBe(9);
    expect(distribution([]).maxMs).toBeNull();
  });
  it('does not count 200 with an unchecked/wrong-marker reply as useful', () => {
    expect(
      classify(
        200,
        { cards: [{ body: 'Synthetic checked answer wrong.' }], actions: [] },
        'expected',
        'chat',
      ),
    ).toBe('invalid_reply');
    expect(
      classify(
        200,
        { cards: [{ body: 'Synthetic checked answer expected.' }], actions: [{}] },
        'expected',
        'chat',
      ),
    ).toBe('invalid_reply');
    expect(
      classify(
        200,
        { cards: [{ body: 'Synthetic checked answer expected.' }], actions: [] },
        'expected',
        'chat',
      ),
    ).toBe('useful');
    expect(classify(503, { error: { code: 'AI_BUSY' } }, 'expected', 'chat')).toBe(
      'admission_rejected',
    );
    expect(classify(503, { error: { code: 'AI_CIRCUIT_OPEN' } }, 'expected', 'chat')).toBe(
      'circuit_rejected',
    );
    expect(classify(429, { error: { code: 'AI_RATE_LIMITED' } }, 'expected', 'chat')).toBe(
      'user_busy',
    );
    expect(classify(200, { status: 'ok' }, '', 'health')).toBe('health_ok');
  });
  it('keeps rejected, healthy, provider-failed and driver-dropped work out of useful p95', () => {
    const base = {
      scenario: 'unit',
      index: 1,
      endpoint: 'chat' as const,
      actor: 0,
      scheduledToCompleteMs: 110,
      dispatchLagMs: 10,
      responseBytes: 10,
    };
    const samples: Sample[] = [
      { ...base, outcome: 'useful', status: 200, elapsedMs: 100 },
      { ...base, outcome: 'admission_rejected', status: 503, elapsedMs: 1 },
      { ...base, outcome: 'provider_failure', status: 503, elapsedMs: 2 },
      { ...base, outcome: 'generator_dropped', status: null, elapsedMs: 0 },
      { ...base, endpoint: 'health', outcome: 'health_ok', status: 200, elapsedMs: 1 },
    ];
    const result = summarise(samples, 1000);
    expect(result.usefulLatency.p95Ms).toBe(100);
    expect(result.usefulReplyFraction).toBe(0.25);
    expect(result.httpAttempted).toBe(4);
    expect(result.usefulRepliesPerSecond).toBe(1);
    expect(result.healthLatency.count).toBe(1);
    expect(result.outcomes.generator_dropped).toBe(1);
  });
  it.each(['quick', 'standard'] as const)(
    'keeps %s plans bounded and includes all faults and recovery',
    (profile) => {
      const plan = scenarios(profile);
      expect(plan.every((p) => p.requests <= 192 && p.clientCap <= 64 && p.delayMs <= 1300)).toBe(
        true,
      );
      expect(plan.map((p) => p.name)).toEqual(
        expect.arrayContaining([
          'burst',
          'duplicate-user',
          'provider-429',
          'provider-outage',
          'provider-deadline',
          'format-repair',
          'recovery',
        ]),
      );
    },
  );
  it('rejects arbitrary targets and profiles before importing the app', () => {
    const result = spawnSync(
      process.execPath,
      ['scripts/capacity/run.mjs', '--target', 'https://not-owned.invalid'],
      { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } },
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('No target URL');
    const source = readFileSync('scripts/capacity/run.mjs', 'utf8');
    expect(source).toContain('DOTENV_CONFIG_PATH:empty');
    expect(source).not.toContain('...process.env');
  });
  it('escapes report content and does not load external assets', () => {
    const report = renderReport({ status: '<script>bad</script>', limitations: [] });
    expect(report).toContain('&lt;script&gt;bad&lt;/script&gt;');
    expect(report).not.toMatch(/<script|<link|<img/);
  });
  it('fences fetch and raw sockets; only permits the owned loopback route', async () => {
    const server = createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { Location: 'https://example.invalid/' });
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('owned');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('No address');
    const port = address.port;
    const fence = installNetworkFence();
    try {
      await expect(fetch('https://example.invalid/')).rejects.toThrow('blocked');
      await expect(fetch(`http://127.0.0.1:${port}/owned`)).rejects.toThrow('blocked');
      fence.allow(port, ['/owned', '/redirect']);
      expect(await (await fetch(`http://127.0.0.1:${port}/owned`)).text()).toBe('owned');
      await expect(fetch(`http://127.0.0.1:${port}/other`)).rejects.toThrow('blocked');
      await expect(fetch(`http://127.0.0.1:${port}/owned?leak=sentinel`)).rejects.toThrow(
        'blocked',
      );
      expect(() => net.connect({ host: '203.0.113.1', port: 443 })).toThrow('blocked');
      await expect(fetch(`http://127.0.0.1:${port}/redirect`)).rejects.toThrow();
      expect(fence.denied).toHaveLength(5);
      expect(JSON.stringify(fence.denied)).not.toContain('sentinel');
    } finally {
      fence.restore();
      server.closeIdleConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
