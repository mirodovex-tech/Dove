import test from 'node:test';
import assert from 'node:assert/strict';
import { api, ApiError } from '../src/lib/api.ts';

test('API preserves nested overload codes and Retry-After without retrying requests', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response(
      JSON.stringify({ error: { code: 'AI_UPSTREAM_BUSY', message: 'Please retry shortly.' } }),
      { status: 503, headers: { 'Retry-After': '2' } },
    );
  };
  try {
    await assert.rejects(
      api('/ai/chat', { method: 'POST', body: { message: 'synthetic' }, auth: false }),
      (error) =>
        error instanceof ApiError &&
        error.code === 'AI_UPSTREAM_BUSY' &&
        error.status === 503 &&
        error.retryAfterSeconds === 2,
    );
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});
test('API accepts legacy error codes and does not retain invalid retry headers', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ code: 'LEGACY', message: 'Synthetic' }), {
      status: 429,
      headers: { 'Retry-After': 'invalid-header' },
    });
  try {
    await assert.rejects(
      api('/synthetic', { auth: false }),
      (error) =>
        error instanceof ApiError &&
        error.code === 'LEGACY' &&
        error.retryAfterSeconds === undefined,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test('API bounds numeric retry hints', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response('{"error":{"message":"Synthetic"}}', {
      status: 503,
      headers: { 'Retry-After': '99999999' },
    });
  try {
    await assert.rejects(
      api('/synthetic', { auth: false }),
      (error) => error instanceof ApiError && error.retryAfterSeconds === 86400,
    );
  } finally {
    globalThis.fetch = original;
  }
});
