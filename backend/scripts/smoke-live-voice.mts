// Explicit opt-in integration smoke test. Calls the real Edge voice provider,
// but only registers a user in isolated in-memory PGlite, never production.
process.env.NODE_ENV = 'test';
const timeout = setTimeout(() => { console.error('Live voice test timed out.'); process.exit(2); }, 45000);
try {
  const { createTestApp, registerTestUser } = await import('../tests/helpers.js');
  const { app, db } = await createTestApp({ ttsConfig: { provider: 'edge' } });
  const session = await registerTestUser(app);
  const result = await app.request('/api/v1/voice/speak', {
    method: 'POST', headers: { Authorization: 'Bearer ' + session.token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Hey, I am right here. Sound on, eyes on you.', gender: 'male', rate: 1 }),
  });
  const audio = await result.arrayBuffer();
  console.log(JSON.stringify({ realProvider: true, isolatedDatabase: true, status: result.status, contentType: result.headers.get('content-type'), bytes: audio.byteLength, provider: result.headers.get('x-voice-provider') }));
  await db.close?.(); clearTimeout(timeout);
  // The provider deliberately keeps a websocket warm. This one-shot test should exit.
  process.exit(result.ok && audio.byteLength > 1000 ? 0 : 1);
} catch (error) { console.error(error instanceof Error ? error.message : 'Live voice failed.'); process.exit(1); }
