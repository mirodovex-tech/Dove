import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { config } from '../config.js';
import type { AppDatabase } from '../db/client.js';
import { AppError, badRequest, notFound } from '../lib/errors.js';
import { createRequireAuth } from '../middleware/auth.js';
import type { AppBindings } from '../types.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['audio/mpeg', 'mp3'],
  ['audio/wav', 'wav'],
  ['audio/ogg', 'ogg'],
  ['audio/webm', 'webm'],
  ['application/pdf', 'pdf'],
]);

const ALLOWED_FOLDERS = new Set(['avatars', 'media', 'voice', 'attachments']);

/**
 * Cloudflare R2 cloud storage endpoints (`/api/v1/storage/*`).
 * Uses the Worker's `STORAGE` (`R2Bucket`) binding when deployed on Cloudflare.
 */
export function createStorageRoutes(db: AppDatabase) {
  const app = new Hono<AppBindings>();
  const requireAuth = createRequireAuth(db);

  app.get('/status', (c) => {
    const bucket = c.env?.STORAGE;
    return c.json({
      configured: Boolean(bucket),
      provider: 'cloudflare-r2',
      publicUrl: config.r2.publicUrl ?? null,
      maxUploadBytes: MAX_UPLOAD_BYTES,
    });
  });

  app.use('/upload', requireAuth);
  app.use('/files/*', requireAuth);

  app.post('/upload', async (c) => {
    const bucket = c.env?.STORAGE;
    if (!bucket) {
      throw new AppError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Cloudflare R2 storage binding (STORAGE) is not configured in this environment.',
      );
    }

    const user = c.get('user');
    const contentTypeHeader = c.req.header('content-type') ?? '';

    let folder = 'media';
    let bytes: ArrayBuffer;
    let mimeType = 'application/octet-stream';

    if (contentTypeHeader.includes('multipart/form-data')) {
      const form = await c.req.parseBody();
      const rawFolder = typeof form.folder === 'string' ? form.folder.trim() : 'media';
      if (ALLOWED_FOLDERS.has(rawFolder)) folder = rawFolder;

      const file = form.file;
      if (!(file instanceof File)) {
        throw badRequest('Missing multipart `file` field', 'MISSING_FILE');
      }
      if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
        throw badRequest(
          `File must be between 1 byte and ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB`,
          'INVALID_FILE_SIZE',
        );
      }
      mimeType = file.type || 'application/octet-stream';
      bytes = await file.arrayBuffer();
    } else if (contentTypeHeader.includes('application/json')) {
      const body = (await c.req.json().catch(() => null)) as {
        folder?: string;
        contentType?: string;
        base64?: string;
      } | null;
      if (!body || typeof body.base64 !== 'string') {
        throw badRequest('Provide `base64` and `contentType` in JSON body', 'MISSING_FILE');
      }
      if (body.folder && ALLOWED_FOLDERS.has(body.folder)) folder = body.folder;
      mimeType = (body.contentType ?? 'image/png').toLowerCase().split(';')[0].trim();
      const rawB64 = body.base64.includes(',') ? body.base64.split(',')[1] : body.base64;
      const buf = Buffer.from(rawB64, 'base64');
      if (buf.byteLength === 0 || buf.byteLength > MAX_UPLOAD_BYTES) {
        throw badRequest(
          `File must be between 1 byte and ${MAX_UPLOAD_BYTES / (1024 * 1024)} MB`,
          'INVALID_FILE_SIZE',
        );
      }
      bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    } else {
      throw badRequest('Use multipart/form-data or application/json', 'UNSUPPORTED_CONTENT_TYPE');
    }

    const ext = ALLOWED_MIME_TYPES.get(mimeType);
    if (!ext) {
      throw badRequest(`Unsupported file type: ${mimeType}`, 'UNSUPPORTED_FILE_TYPE');
    }

    const key = `users/${user.id}/${folder}/${randomUUID()}.${ext}`;
    await bucket.put(key, bytes, {
      httpMetadata: { contentType: mimeType },
      customMetadata: { userId: user.id },
    });

    const publicUrl = config.r2.publicUrl
      ? `${config.r2.publicUrl}/${key}`
      : `/api/v1/storage/files/${key}`;

    return c.json(
      {
        key,
        url: publicUrl,
        contentType: mimeType,
        size: bytes.byteLength,
      },
      201,
    );
  });

  app.get('/files/*', async (c) => {
    const bucket = c.env?.STORAGE;
    if (!bucket) {
      throw new AppError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Cloudflare R2 storage binding (STORAGE) is not configured.',
      );
    }

    const user = c.get('user');
    const key = c.req.path.replace(/^.*\/files\//, '');
    if (!key.startsWith(`users/${user.id}/`)) {
      throw notFound('File not found', 'FILE_NOT_FOUND');
    }

    const object = await bucket.get(key);
    if (!object) {
      throw notFound('File not found', 'FILE_NOT_FOUND');
    }

    return c.body(object.body as unknown as ReadableStream<Uint8Array>, 200, {
      'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': 'private, max-age=86400',
    });
  });

  app.delete('/files/*', async (c) => {
    const bucket = c.env?.STORAGE;
    if (!bucket) {
      throw new AppError(
        503,
        'STORAGE_NOT_CONFIGURED',
        'Cloudflare R2 storage binding (STORAGE) is not configured.',
      );
    }

    const user = c.get('user');
    const key = c.req.path.replace(/^.*\/files\//, '');
    if (!key.startsWith(`users/${user.id}/`)) {
      throw notFound('File not found', 'FILE_NOT_FOUND');
    }

    await bucket.delete(key);
    return c.body(null, 204);
  });

  return app;
}
