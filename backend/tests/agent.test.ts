import { describe, expect, it } from 'vitest';
import { createTestApp, registerTestUser, request } from './helpers.js';

describe('Autonomous Cross-App Agent routes', () => {
  it('lists ecosystem apps and executes discover -> sandbox-install -> execute -> biometric gate', async () => {
    const { app } = createTestApp();
    const session = await registerTestUser(app);

    const listRes = await request(app, '/api/v1/agent/apps', { token: session.token });
    expect(listRes.status).toBe(200);
    expect(listRes.body.apps.length).toBeGreaterThanOrEqual(8);
    const boltBefore = listRes.body.apps.find((a: { id: string }) => a.id === 'bolt-ride');
    expect(boltBefore.installed).toBe(false);

    // 1. Auto-discover + sandbox-install Bolt and stage ride (gated by biometric check)
    const rideRes = await request(app, '/api/v1/agent/execute', {
      method: 'POST',
      token: session.token,
      body: { query: 'Book a ride to the airport' },
    });
    expect(rideRes.status).toBe(200);
    expect(rideRes.body.receipt.app.id).toBe('bolt-ride');
    expect(rideRes.body.receipt.wasAutoInstalled).toBe(true);
    expect(rideRes.body.receipt.requiresConfirmation).toBe(true);
    expect(rideRes.body.receipt.steps.map((s: { phase: string }) => s.phase)).toEqual([
      'voice_parse',
      'discover',
      'sandbox_install',
      'execute',
      'verify',
    ]);

    // 2. Subsequent Spotify command uses already-installed app with 0 install step
    const spotifyRes = await request(app, '/api/v1/agent/execute', {
      method: 'POST',
      token: session.token,
      body: { query: 'Play deep focus playlist on Spotify' },
    });
    expect(spotifyRes.status).toBe(200);
    expect(spotifyRes.body.receipt.app.id).toBe('spotify-pulse');
    expect(spotifyRes.body.receipt.wasAutoInstalled).toBe(false);
    expect(spotifyRes.body.receipt.requiresConfirmation).toBe(false);

    // 3. Toggle uninstall works cleanly
    const toggleRes = await request(app, '/api/v1/agent/apps/bolt-ride/toggle', {
      method: 'POST',
      token: session.token,
      body: { installed: false },
    });
    expect(toggleRes.status).toBe(200);
    expect(toggleRes.body.app.installed).toBe(false);
  });
});
