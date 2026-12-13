import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { config } from '../src/config.js';
import { oauthAccounts, users } from '../src/db/schema.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

const { verifyToken } = vi.hoisted(() => ({ verifyToken: vi.fn() }));
vi.mock('@clerk/backend', () => ({ verifyToken, createClerkClient: vi.fn(() => { throw new Error('Unexpected network lookup in this offline test.'); }) }));
const originalClerkKey = config.clerk.secretKey;
afterEach(() => { config.clerk.secretKey = originalClerkKey; vi.clearAllMocks(); });

describe('dormant Clerk identity linking boundary (offline)', () => {
  it('does not link or authenticate an existing native account based on a matching provider email', async () => {
    const { app, db } = await createTestApp();
    const native = await registerTestUser(app, { email: 'existing-native@example.com' });
    config.clerk.secretKey = 'synthetic-clerk-secret-not-live';
    verifyToken.mockResolvedValue({ sub: 'synthetic-clerk-subject', email: 'existing-native@example.com', name: 'Untrusted replacement name' });
    expect((await request(app, '/api/v1/auth/me', { token: 'synthetic-provider-token' })).status).toBe(401);
    const links = await db.select().from(oauthAccounts).where(eq(oauthAccounts.provider, 'clerk'));
    expect(links).toHaveLength(0);
    const [unchanged] = await db.select().from(users).where(eq(users.id, native.user.id));
    expect(unchanged.name).not.toBe('Untrusted replacement name');
    // Configuring the optional provider does not break normal native sessions.
    expect((await request(app, '/api/v1/auth/me', { token: native.token })).status).toBe(200);
  });
  it('continues to honor an explicitly established provider-subject link', async () => {
    const { app, db } = await createTestApp();
    const native = await registerTestUser(app, { email: 'explicitly-linked@example.com' });
    await db.insert(oauthAccounts).values({ id: 'synthetic-link', userId: native.user.id, provider: 'clerk', providerAccountId: 'explicit-provider-subject', createdAt: new Date().toISOString() });
    config.clerk.secretKey = 'synthetic-clerk-secret-not-live';
    verifyToken.mockResolvedValue({ sub: 'explicit-provider-subject', email: 'not-the-native-email@example.com' });
    const response = await request(app, '/api/v1/auth/me', { token: 'synthetic-provider-token' });
    expect(response.status).toBe(200);
    expect((response.body as { user: { id: string } }).user.id).toBe(native.user.id);
  });
});
