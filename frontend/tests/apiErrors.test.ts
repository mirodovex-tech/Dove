import test from 'node:test';
import assert from 'node:assert/strict';
import { api, ApiError } from '../src/lib/api';
test('malformed validation detail entries cannot crash error handling', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      Response.json(
        {
          error: {
            message: 'Bad input',
            code: 'VALIDATION_ERROR',
            details: [null, 5, 'text', {}, { message: 'Choose a valid day' }],
          },
        },
        { status: 400 },
      );
    await assert.rejects(
      () => api('/synthetic', { auth: false }),
      (error) =>
        error instanceof ApiError &&
        error.status === 400 &&
        error.message === 'Bad input: Choose a valid day.',
    );
  } finally {
    globalThis.fetch = original;
  }
});
test('a successful HTML fallback is not mistaken for successful JSON API data', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('<html>proxy fallback</html>');
    await assert.rejects(
      () => api('/synthetic', { auth: false }),
      (error) => error instanceof ApiError && error.code === 'INVALID_RESPONSE',
    );
  } finally {
    globalThis.fetch = original;
  }
});
test('an empty successful delete response remains valid', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await api('/synthetic', { auth: false }), null);
  } finally {
    globalThis.fetch = original;
  }
});
