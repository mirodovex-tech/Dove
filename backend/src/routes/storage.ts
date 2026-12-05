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

function matchesMagicBytes(buf: Uint8Array, mimeType: string): boolean {
  if (buf.length < 4) return false;
  switch (mimeType) {
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/png':
      return (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      );
    case 'image/gif':
      return buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38;
    case 'image/webp':
      return (
        buf.length >= 12 &&
        buf[0] === 0x52 &&
        buf[1] === 0x49 &&
        buf[2] === 0x46 &&
        buf[3] === 0x46 &&
        buf[8] === 0x57 &&
        buf[9] === 0x45 &&
        buf[10] === 0x42 &&
        buf[11] === 0x50
      );
    case 'application/pdf':
      return buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46;
    case 'audio/mpeg':
      return (
        (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) ||
        (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
      );
    case 'audio/wav':
      return (
        buf.length >= 12 &&
        buf[0] === 0x52 &&
        buf[1] === 0x49 &&
        buf[2] === 0x46 &&
        buf[3] === 0x46 &&
        buf[8] === 0x57 &&
        buf[9] === 0x41 &&
        buf[10] === 0x56 &&
        buf[11] === 0x45
      );
    case 'audio/ogg':
      return buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53;
    case 'audio/webm':
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
    default:
      return false;
  }
}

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

    if (!matchesMagicBytes(new Uint8Array(bytes), mimeType)) {
      throw badRequest('File content does not match declared file type', 'INVALID_FILE_SIGNATURE');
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
    if (key.includes('..') || !key.startsWith(`users/${user.id}/`)) {
      throw notFound('File not found', 'FILE_NOT_FOUND');
    }

    const object = await bucket.get(key);
    if (!object) {
      throw notFound('File not found', 'FILE_NOT_FOUND');
    }

    const ct = object.httpMetadata?.contentType ?? 'application/octet-stream';
    const responseHeaders: Record<string, string> = {
      'Content-Type': ct,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=86400',
    };
    if (!ct.startsWith('image/')) {
      responseHeaders['Content-Disposition'] = 'attachment';
    }
    return c.body(object.body as unknown as ReadableStream<Uint8Array>, 200, responseHeaders);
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
    if (key.includes('..') || !key.startsWith(`users/${user.id}/`)) {
      throw notFound('File not found', 'FILE_NOT_FOUND');
    }

    await bucket.delete(key);
    return c.body(null, 204);
  });

  return app;
}
