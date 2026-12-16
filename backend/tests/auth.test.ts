import { beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, registerTestUser, request, type TestApp } from './helpers.js';

describe('auth', () => {
  let app: TestApp;

  beforeEach(async () => {
    ({ app } = await createTestApp());
  });

  describe('POST /api/v1/auth/register', () => {
    it('creates an account and returns a session', async () => {
      const result = await request(app, '/api/v1/auth/register', {
        method: 'POST',
        body: {
          email: '  New.User@Example.com ',
          password: 'Password123!',
          name: 'New User',
          isAtLeast13: true,
        },
      });

      expect(result.status).toBe(201);
      expect(result.body.user).toMatchObject({
        email: 'new.user@example.com',
        name: 'New User',
        timezone: 'UTC',
        weekStartsOn: 1,
      });
      expect(result.body.user.passwordHash).toBeUndefined();
      expect(typeof result.body.accessToken).toBe('string');
      expect(typeof result.body.refreshToken).toBe('string');
    });

    it('rejects a duplicate email regardless of casing', async () => {
      await registerTestUser(app, { email: 'alice@example.com' });

      const result = await request(app, '/api/v1/auth/register', {
        method: 'POST',
        body: {
          email: 'ALICE@example.com',
          password: 'Password123!',
          name: 'Alice 2',
          isAtLeast13: true,
        },
      });

      expect(result.status).toBe(409);
      expect(result.body.error.code).toBe('EMAIL_TAKEN');
    });

    it('rejects invalid input with field-level details', async () => {
      const result = await request(app, '/api/v1/auth/register', {
        method: 'POST',
        body: { email: 'not-an-email', password: 'short', name: '' },
      });

      expect(result.status).toBe(400);
      expect(result.body.error.code).toBe('VALIDATION_ERROR');
      expect(result.body.error.details.map((detail: { field: string }) => detail.field)).toEqual(
        expect.arrayContaining(['email', 'password', 'name']),
      );
    });

    it('rejects an unknown timezone', async () => {
      const result = await request(app, '/api/v1/auth/register', {
        method: 'POST',
        body: {
          email: 'tz@example.com',
          password: 'Password123!',
          name: 'Tz',
          timezone: 'Mars/Olympus',
          isAtLeast13: true,
        },
      });

      expect(result.status).toBe(400);
      expect(result.body.error.details[0].field).toBe('timezone');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('signs in with the right password', async () => {
      await registerTestUser(app, { email: 'alice@example.com', password: 'Password123!' });

      const result = await request(app, '/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'Alice@Example.com', password: 'Password123!' },
      });

      expect(result.status).toBe(200);
      expect(result.body.user.email).toBe('alice@example.com');
      expect(typeof result.body.accessToken).toBe('string');
    });

    it('gives the same answer for a wrong password and an unknown email', async () => {
      await registerTestUser(app, { email: 'alice@example.com', password: 'Password123!' });

      const wrongPassword = await request(app, '/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'alice@example.com', password: 'WrongPassword1!' },
      });
      const unknownEmail = await request(app, '/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'nobody@example.com', password: 'Password123!' },
      });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body).toEqual(unknownEmail.body);
      expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('returns the signed-in user', async () => {
      const session = await registerTestUser(app);

      const result = await request(app, '/api/v1/auth/me', { token: session.token });

      expect(result.status).toBe(200);
      expect(result.body.user.id).toBe(session.user.id);
    });

    it('requires a token', async () => {
      const result = await request(app, '/api/v1/auth/me');

      expect(result.status).toBe(401);
      expect(result.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects a made-up token', async () => {
      const result = await request(app, '/api/v1/auth/me', { token: 'not-a-real-token' });

      expect(result.status).toBe(401);
    });
  });

  describe('PATCH /api/v1/auth/me', () => {
    it('updates the profile', async () => {
      const session = await registerTestUser(app);

      const result = await request(app, '/api/v1/auth/me', {
        method: 'PATCH',
        token: session.token,
        body: { name: 'Alice B', timezone: 'Africa/Lusaka', weekStartsOn: 0 },
      });

      expect(result.status).toBe(200);
      expect(result.body.user).toMatchObject({
        name: 'Alice B',
        timezone: 'Africa/Lusaka',
        weekStartsOn: 0,
      });
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('issues a new pair and revokes the old refresh token', async () => {
      const session = await registerTestUser(app);

      const refreshed = await request(app, '/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });

      expect(refreshed.status).toBe(200);
      expect(refreshed.body.refreshToken).not.toBe(session.refreshToken);

      // The new access token works.
      const me = await request(app, '/api/v1/auth/me', { token: refreshed.body.accessToken });
      expect(me.status).toBe(200);

      // The old refresh token does not.
      const replay = await request(app, '/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });
      expect(replay.status).toBe(401);
    });

    it('ends every session when a rotated token is replayed', async () => {
      const session = await registerTestUser(app);
      const refreshed = await request(app, '/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });

      // Someone replays the token that was just rotated out.
      await request(app, '/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });

      // The token the legitimate client is holding is now revoked too.
      const afterBreach = await request(app, '/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: refreshed.body.refreshToken },
      });
      expect(afterBreach.status).toBe(401);
    });

    it('rejects an unknown refresh token', async () => {
      const result = await request(app, '/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: 'made-up-token' },
      });

      expect(result.status).toBe(401);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('revokes the session', async () => {
      const session = await registerTestUser(app);

      const logout = await request(app, '/api/v1/auth/logout', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });
      expect(logout.status).toBe(204);

      const refresh = await request(app, '/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });
      expect(refresh.status).toBe(401);
    });

    it('succeeds even for a token that does not exist', async () => {
      const result = await request(app, '/api/v1/auth/logout', {
        method: 'POST',
        body: { refreshToken: 'made-up-token' },
      });

      expect(result.status).toBe(204);
    });
  });

  describe('POST /api/v1/auth/change-password', () => {
    it('changes the password and signs out every device', async () => {
      const session = await registerTestUser(app, { password: 'OldPassword1!' });

      const result = await request(app, '/api/v1/auth/change-password', {
        method: 'POST',
        token: session.token,
        body: { currentPassword: 'OldPassword1!', newPassword: 'NewPassword2!' },
      });
      expect(result.status).toBe(204);

      const oldLogin = await request(app, '/api/v1/auth/login', {
        method: 'POST',
        body: { email: session.user.email, password: 'OldPassword1!' },
      });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app, '/api/v1/auth/login', {
        method: 'POST',
        body: { email: session.user.email, password: 'NewPassword2!' },
      });
      expect(newLogin.status).toBe(200);

      const oldRefresh = await request(app, '/api/v1/auth/refresh', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });
      expect(oldRefresh.status).toBe(401);
    });

    it('rejects a wrong current password', async () => {
      const session = await registerTestUser(app, { password: 'OldPassword1!' });

      const result = await request(app, '/api/v1/auth/change-password', {
        method: 'POST',
        token: session.token,
        body: { currentPassword: 'NotThePassword1!', newPassword: 'NewPassword2!' },
      });

      expect(result.status).toBe(401);
      expect(result.body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('proxy-safe token fallbacks', () => {
    it('authenticates via X-Access-Token or dove_access_token cookie when Authorization is stripped', async () => {
      const session = await registerTestUser(app, { email: 'proxy@example.com' });

      const viaHeader = await request(app, '/api/v1/auth/me', {
        headers: { 'X-Access-Token': session.token },
      });
      expect(viaHeader.status).toBe(200);
      expect(viaHeader.body.user.email).toBe('proxy@example.com');

      const viaCookie = await request(app, '/api/v1/auth/me', {
        headers: { Cookie: `dove_access_token=${session.token}` },
      });
      expect(viaCookie.status).toBe(200);
      expect(viaCookie.body.user.email).toBe('proxy@example.com');
    });
  });

  describe('profile avatar selection', () => {
    it('persists preset and data-URL avatars via PATCH /api/v1/auth/me and rejects invalid values', async () => {
      const session = await registerTestUser(app);
      const initialMe = await request(app, '/api/v1/auth/me', { token: session.token });
      expect(initialMe.status).toBe(200);
      expect(initialMe.body.user.avatarId).toBeNull();

      const presetRes = await request(app, '/api/v1/auth/me', {
        method: 'PATCH',
        token: session.token,
        body: { avatarId: 'preset:solar-fox' },
      });
      expect(presetRes.status).toBe(200);
      expect(presetRes.body.user.avatarId).toBe('preset:solar-fox');

      const dataRes = await request(app, '/api/v1/auth/me', {
        method: 'PATCH',
        token: session.token,
        body: { avatarId: 'data:image/png;base64,iVBORw0KGgo=' },
      });
      expect(dataRes.status).toBe(200);
      expect(dataRes.body.user.avatarId).toBe('data:image/png;base64,iVBORw0KGgo=');

      const badRes = await request(app, '/api/v1/auth/me', {
        method: 'PATCH',
        token: session.token,
        body: { avatarId: 'https://evil.example/avatar.svg' },
      });
      expect(badRes.status).toBe(400);

      const resetRes = await request(app, '/api/v1/auth/me', {
        method: 'PATCH',
        token: session.token,
        body: { avatarId: null },
      });
      expect(resetRes.status).toBe(200);
      expect(resetRes.body.user.avatarId).toBeNull();
    });

    it('accepts optional picture, body weight, and height on registration and profile update', async () => {
      const regRes = await request(app, '/api/v1/auth/register', {
        method: 'POST',
        body: {
          email: 'metrics@example.com',
          password: 'Password123!',
          name: 'Metric User',
          avatarId: 'data:image/jpeg;base64,/9j/4AAQ',
          bodyWeightKg: 74.5,
          heightCm: 178,
          isAtLeast13: true,
        },
      });
      expect(regRes.status).toBe(201);
      expect(regRes.body.user.avatarId).toBe('data:image/jpeg;base64,/9j/4AAQ');
      expect(regRes.body.user.bodyWeightKg).toBe(74.5);
      expect(regRes.body.user.heightCm).toBe(178);

      const patchRes = await request(app, '/api/v1/auth/me', {
        method: 'PATCH',
        token: regRes.body.accessToken,
        body: { bodyWeightKg: 73.2, heightCm: 179 },
      });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.user.bodyWeightKg).toBe(73.2);
      expect(patchRes.body.user.heightCm).toBe(179);
    });
  });
});
