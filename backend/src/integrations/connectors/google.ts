import { randomUUID } from 'node:crypto';
import { and, desc, eq, gt, lt } from 'drizzle-orm';
import { z } from 'zod';
import { config } from '../../config.js';
import type { AppDatabase } from '../../db/client.js';
import { connectedApps, connectorActions } from '../../db/schema.js';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors.js';

export const providers = ['gmail', 'google_drive', 'google_calendar'] as const;
export type Provider = (typeof providers)[number];
export const connectorScopes: Record<Provider, string[]> = {
  gmail: [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.send',
  ],
  google_drive: ['https://www.googleapis.com/auth/drive.file'],
  google_calendar: ['https://www.googleapis.com/auth/calendar.events.owned'],
};
export const connectorDescriptions: Record<Provider, string> = {
  gmail:
    'Read and summarise messages. Prepare plain-text email for your review before sending. No inbox changes or attachments.',
  google_drive:
    'List and read files already shared with Dove; create text files after review. This is not whole-Drive access. Selecting existing files with Google Picker is not included yet.',
  google_calendar:
    'Read events on your primary calendar and prepare new events for review. No guests, updates, or deletions in this release.',
};
export function connectorEnabled(provider: Provider) {
  return Boolean(
    config.google.clientId &&
      config.google.clientSecret &&
      config.googleConnectors.redirectUri &&
      (!config.isProduction || config.dataEncryptionKey) &&
      config.googleConnectors.services.includes(provider),
  );
}
export function asProvider(value: string): Provider {
  if (!(providers as readonly string[]).includes(value)) throw badRequest('Unknown connector.');
  return value as Provider;
}
export async function readBounded(response: Response, max = 1_000_000): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max)
        throw badRequest('This item is too large for Dove. Please choose a smaller text item.');
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    await reader.cancel().catch(() => {});
  }
}
export async function jsonResponse(
  response: Response,
  max = 1_000_000,
): Promise<Record<string, any>> {
  const text = await readBounded(response, max);
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(
      502,
      'CONNECTOR_RESPONSE',
      'The connected service returned an unreadable response.',
    );
  }
}
const emailAction = z
  .object({
    kind: z.literal('send_email'),
    to: z.array(z.email().max(254)).min(1).max(10),
    subject: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .refine((s) => !/[\r\n\x00]/.test(s)),
    body: z.string().min(1).max(20_000),
  })
  .strict();
const eventAction = z
  .object({
    kind: z.literal('create_event'),
    title: z.string().trim().min(1).max(200),
    description: z.string().max(10_000),
    start: z.iso.datetime({ offset: true }),
    end: z.iso.datetime({ offset: true }),
  })
  .strict()
  .refine(
    (a) =>
      Date.parse(a.end) > Date.parse(a.start) &&
      Date.parse(a.end) - Date.parse(a.start) <= 7 * 86400_000,
    'End must be after start and within seven days.',
  );
const fileAction = z
  .object({
    kind: z.literal('create_text_file'),
    name: z.string().trim().min(1).max(200),
    content: z.string().max(30_000),
  })
  .strict();
export const connectorActionSchema = z.discriminatedUnion('kind', [
  emailAction,
  eventAction,
  fileAction,
]);
export type ConnectorPayload = z.infer<typeof connectorActionSchema>;
/** RFC 2047 encoded words: <=75 chars each, folded without splitting UTF-8 code points. */
export function encodeEmailSubject(subject: string) {
  const chunks: string[] = [];
  let chunk = '';
  for (const char of subject) {
    if (Buffer.byteLength(chunk + char, 'utf8') > 42) {
      chunks.push(chunk);
      chunk = '';
    }
    chunk += char;
  }
  if (chunk) chunks.push(chunk);
  return chunks
    .map((value) => `=?UTF-8?B?${Buffer.from(value).toString('base64')}?=`)
    .join('\r\n ');
}

function actionProvider(payload: ConnectorPayload): Provider {
  return payload.kind === 'send_email'
    ? 'gmail'
    : payload.kind === 'create_event'
      ? 'google_calendar'
      : 'google_drive';
}
export function createGoogleConnectorService(
  db: AppDatabase,
  userId: string,
  fetchImpl: typeof fetch = fetch,
) {
  async function safeFetch(url: string, init: RequestInit) {
    try {
      return await fetchImpl(url, init);
    } catch {
      throw new AppError(
        502,
        'CONNECTOR_NETWORK',
        'Could not reach Google. Please try again later.',
      );
    }
  }
  async function connection(provider: Provider) {
    if (!connectorEnabled(provider))
      throw new AppError(
        503,
        'CONNECTOR_UNAVAILABLE',
        'This connector is awaiting provider setup.',
      );
    const [row] = await db
      .select()
      .from(connectedApps)
      .where(and(eq(connectedApps.userId, userId), eq(connectedApps.provider, provider)))
      .limit(1);
    if (!row || row.status !== 'connected')
      throw conflict(
        'Connect or reconnect this service in Settings first.',
        'CONNECTOR_NOT_CONNECTED',
      );
    if (!connectorScopes[provider].every((scope) => row.scopes.includes(scope)))
      throw conflict('Reconnect this service to grant the required permissions.');
    return row;
  }
  async function access(provider: Provider) {
    let row = await connection(provider);
    if (Date.parse(row.expiresAt) > Date.now() + 60_000) return row;
    const response = await safeFetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.google.clientId!,
        client_secret: config.google.clientSecret!,
        grant_type: 'refresh_token',
        refresh_token: row.refreshToken,
      }),
      signal: AbortSignal.timeout(15_000),
      redirect: 'error',
    });
    if (!response.ok) {
      // Transient provider outages must not destroy an otherwise valid connection.
      const error = await jsonResponse(response, 32_000).catch(
        () => ({}) as Record<string, unknown>,
      );
      if (error.error === 'invalid_grant') {
        await db
          .update(connectedApps)
          .set({
            status: 'reconnect_required',
            accessToken: '',
            refreshToken: '',
            updatedAt: new Date().toISOString(),
          })
          .where(and(eq(connectedApps.id, row.id), eq(connectedApps.version, row.version)));
      }
      throw new AppError(
        502,
        'CONNECTOR_REFRESH',
        'Could not refresh access. Try again or reconnect the service in Settings.',
      );
    }
    const token = await jsonResponse(response, 32_000);
    if (
      typeof token.access_token !== 'string' ||
      !Number.isFinite(token.expires_in) ||
      token.expires_in <= 0
    )
      throw new AppError(502, 'CONNECTOR_REFRESH', 'Could not refresh access.');
    const scopes: string[] = typeof token.scope === 'string' ? token.scope.split(' ') : row.scopes;
    if (!connectorScopes[provider].every((s) => scopes.includes(s)))
      throw conflict('Google permissions changed. Reconnect this service.');
    const [updated] = await db
      .update(connectedApps)
      .set({
        accessToken: token.access_token,
        scopes,
        ...(typeof token.refresh_token === 'string' ? { refreshToken: token.refresh_token } : {}),
        expiresAt: new Date(Date.now() + Math.min(token.expires_in, 86400) * 1000).toISOString(),
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(connectedApps.id, row.id),
          eq(connectedApps.version, row.version),
          eq(connectedApps.status, 'connected'),
        ),
      )
      .returning();
    if (!updated) throw conflict('Connection changed. Try again.');
    row = updated;
    return row;
  }
  async function api(
    provider: Provider,
    path: string,
    init: RequestInit = {},
    expectedVersion?: string,
  ) {
    const row = await access(provider);
    if (expectedVersion && row.version !== expectedVersion)
      throw conflict('Connection changed. Prepare a fresh action.');
    const root =
      provider === 'gmail'
        ? 'https://gmail.googleapis.com/gmail/v1/users/me/'
        : provider === 'google_calendar'
          ? 'https://www.googleapis.com/calendar/v3/'
          : 'https://www.googleapis.com/drive/v3/';
    const response = await safeFetch(root + path, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${row.accessToken}` },
      signal: AbortSignal.timeout(20_000),
      redirect: 'error',
    });
    if (!response.ok) {
      if (response.status === 401)
        await db
          .update(connectedApps)
          .set({ status: 'reconnect_required', updatedAt: new Date().toISOString() })
          .where(and(eq(connectedApps.id, row.id), eq(connectedApps.version, row.version)));
      // Never pass provider errors or tokens into chat, logs, or browser responses.
      throw new AppError(
        502,
        'CONNECTOR_REQUEST',
        response.status === 403
          ? 'Google denied access. Check the enabled API and granted permissions.'
          : response.status === 429
            ? 'Google is rate limiting requests. Please wait before trying again.'
            : 'Google could not complete the request.',
      );
    }
    return response;
  }
  async function status() {
    const rows = await db
      .select({
        provider: connectedApps.provider,
        email: connectedApps.email,
        status: connectedApps.status,
      })
      .from(connectedApps)
      .where(eq(connectedApps.userId, userId));
    return providers.map((provider) => ({
      provider,
      enabled: connectorEnabled(provider),
      description: connectorDescriptions[provider],
      scopes: connectorScopes[provider],
      ...rows.find((r) => r.provider === provider),
      status: rows.find((r) => r.provider === provider)?.status ?? 'disconnected',
    }));
  }
  async function listEmail(query: string, limit: number) {
    const data = await jsonResponse(
      await api(
        'gmail',
        'messages?' +
          new URLSearchParams({
            q: query.slice(0, 300),
            maxResults: String(Math.max(1, Math.min(limit, 10))),
          }),
      ),
    );
    const messages = [];
    for (const message of (data.messages ?? []).slice(0, 10)) {
      if (typeof message.id !== 'string' || !/^[a-zA-Z0-9_-]{1,200}$/.test(message.id)) continue;
      const item = await jsonResponse(
        await api(
          'gmail',
          `messages/${message.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        ),
      );
      const headers = (item.payload?.headers ?? [])
        .filter((h: any) => ['subject', 'from', 'date'].includes(String(h.name).toLowerCase()))
        .map((h: any) => ({ name: String(h.name), value: String(h.value).slice(0, 1000) }));
      messages.push({ id: item.id, headers, snippet: String(item.snippet ?? '').slice(0, 500) });
    }
    return { untrustedExternalContent: true, messages };
  }
  async function readEmail(id: string) {
    if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) throw badRequest('Invalid message ID.');
    const data = await jsonResponse(await api('gmail', `messages/${id}?format=full`), 2_000_000);
    const plain: string[] = [],
      html: string[] = [];
    let count = 0;
    function walk(part: any, depth = 0) {
      if (!part || depth > 12 || ++count > 100) return;
      if (
        !part.filename &&
        typeof part.body?.data === 'string' &&
        ['text/plain', 'text/html'].includes(part.mimeType)
      ) {
        const text = Buffer.from(part.body.data.slice(0, 100_000), 'base64url').toString('utf8');
        (part.mimeType === 'text/plain' ? plain : html).push(text);
      }
      for (const child of (part.parts ?? []).slice(0, 100)) walk(child, depth + 1);
    }
    walk(data.payload);
    const body = plain.length
      ? plain.join('\n')
      : html
          .join('\n')
          .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
          .replace(/<[^>]+>/g, ' ');
    return {
      untrustedExternalContent: true,
      id: data.id,
      headers: (data.payload?.headers ?? []).filter((h: any) =>
        ['subject', 'from', 'to', 'date'].includes(String(h.name).toLowerCase()),
      ),
      body: body.slice(0, 20_000),
      truncated: body.length > 20_000,
    };
  }
  async function listEvents(start: string, end: string) {
    if (
      !Number.isFinite(Date.parse(start)) ||
      !Number.isFinite(Date.parse(end)) ||
      Date.parse(end) <= Date.parse(start) ||
      Date.parse(end) - Date.parse(start) > 93 * 86400_000
    )
      throw badRequest('Choose a date range of up to 93 days.');
    const data = await jsonResponse(
      await api(
        'google_calendar',
        'calendars/primary/events?' +
          new URLSearchParams({
            timeMin: start,
            timeMax: end,
            maxResults: '50',
            singleEvents: 'true',
            orderBy: 'startTime',
          }),
      ),
    );
    return {
      untrustedExternalContent: true,
      events: (data.items ?? []).map((e: any) => ({
        id: e.id,
        title: e.summary,
        description: String(e.description ?? '').slice(0, 2000),
        start: e.start,
        end: e.end,
        status: e.status,
      })),
      truncated: Boolean(data.nextPageToken),
    };
  }
  async function listFiles() {
    const data = await jsonResponse(
      await api(
        'google_drive',
        'files?' +
          new URLSearchParams({
            q: 'trashed = false',
            pageSize: '30',
            fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,size)',
            orderBy: 'modifiedTime desc',
          }),
      ),
    );
    return {
      untrustedExternalContent: true,
      access: 'Only files created with or already shared with Dove, not your whole Drive.',
      files: data.files ?? [],
      truncated: Boolean(data.nextPageToken),
    };
  }
  async function readFile(id: string) {
    if (!/^[a-zA-Z0-9_-]{1,200}$/.test(id)) throw badRequest('Invalid file ID.');
    const data = await jsonResponse(
      await api('google_drive', `files/${id}?fields=id,name,mimeType,size`),
    );
    if (Number(data.size) > 200_000) throw badRequest('Choose a text file under 200 KB.');
    let path: string;
    if (data.mimeType === 'application/vnd.google-apps.document')
      path = `files/${id}/export?mimeType=text%2Fplain`;
    else if (['text/plain', 'text/markdown', 'text/csv'].includes(data.mimeType))
      path = `files/${id}?alt=media`;
    else throw badRequest('This release reads Google Docs, plain text, Markdown, and CSV only.');
    const text = await readBounded(await api('google_drive', path), 200_000);
    return {
      untrustedExternalContent: true,
      id,
      name: data.name,
      text: text.slice(0, 25_000),
      truncated: text.length > 25_000,
    };
  }
  async function prepare(input: unknown) {
    const parsed = connectorActionSchema.safeParse(input);
    if (!parsed.success)
      throw badRequest(
        'Invalid action details. Use plain-text email, a timed event, or a text file.',
      );
    const payload = parsed.data;
    const provider = actionProvider(payload),
      row = await connection(provider),
      now = new Date().toISOString();
    await db
      .update(connectorActions)
      .set({ status: 'expired', payload: '{}', updatedAt: now })
      .where(
        and(
          eq(connectorActions.userId, userId),
          eq(connectorActions.status, 'pending'),
          lt(connectorActions.expiresAt, now),
        ),
      );
    const pending = await db
      .select({ id: connectorActions.id })
      .from(connectorActions)
      .where(and(eq(connectorActions.userId, userId), eq(connectorActions.status, 'pending')))
      .limit(21);
    if (pending.length >= 20)
      throw conflict('Review or cancel your pending actions before preparing more.');
    const id = randomUUID();
    await db.insert(connectorActions).values({
      id,
      userId,
      connectionId: row.id,
      connectionVersion: row.version,
      provider,
      payload: JSON.stringify(payload),
      status: 'pending',
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      createdAt: now,
      updatedAt: now,
    });
    return {
      id,
      status: 'pending_review',
      message:
        'Prepared only, not sent or created. Use the secure Review actions panel in Dove or Settings to approve or cancel.',
      payload,
    };
  }
  async function pendingActions() {
    const rows = await db
      .select()
      .from(connectorActions)
      .where(
        and(
          eq(connectorActions.userId, userId),
          eq(connectorActions.status, 'pending'),
          gt(connectorActions.expiresAt, new Date().toISOString()),
        ),
      )
      .limit(20);
    const connections = await db
      .select({ id: connectedApps.id, email: connectedApps.email, version: connectedApps.version })
      .from(connectedApps)
      .where(eq(connectedApps.userId, userId));
    return rows
      .filter((r) =>
        connections.some((c) => c.id === r.connectionId && c.version === r.connectionVersion),
      )
      .map((r) => ({
        id: r.id,
        provider: r.provider,
        connectionEmail: connections.find((c) => c.id === r.connectionId)!.email,
        payload: connectorActionSchema.parse(JSON.parse(r.payload)),
        expiresAt: r.expiresAt,
      }));
  }
  // Read local receipts only: never contacts Google, retries, or returns message content.
  async function actionStatuses(id?: string) {
    const rows = await db
      .select({
        id: connectorActions.id,
        provider: connectorActions.provider,
        status: connectorActions.status,
        result: connectorActions.result,
        expiresAt: connectorActions.expiresAt,
        updatedAt: connectorActions.updatedAt,
      })
      .from(connectorActions)
      .where(and(eq(connectorActions.userId, userId), ...(id ? [eq(connectorActions.id, id)] : [])))
      .orderBy(desc(connectorActions.updatedAt), desc(connectorActions.id))
      .limit(20);
    return rows.map((row) => {
      let receiptConfirmed = false;
      try {
        const receipt: unknown = JSON.parse(row.result ?? '{}');
        receiptConfirmed =
          receipt !== null &&
          typeof receipt === 'object' &&
          'id' in receipt &&
          typeof receipt.id === 'string' &&
          receipt.id.trim().length > 0;
      } catch {
        /* No usable receipt. */
      }
      const known = [
        'pending',
        'executing',
        'completed',
        'outcome_unknown',
        'cancelled',
        'expired',
      ].includes(row.status);
      const status =
        !known || (row.status === 'completed' && !receiptConfirmed)
          ? 'outcome_unknown'
          : row.status === 'pending' && row.expiresAt <= new Date().toISOString()
            ? 'expired'
            : row.status;
      return {
        id: row.id,
        provider: row.provider,
        status,
        receiptConfirmed: status === 'completed' && receiptConfirmed,
        updatedAt: row.updatedAt,
      };
    });
  }
  async function cancel(id: string) {
    await db
      .update(connectorActions)
      .set({ status: 'cancelled', payload: '{}', updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(connectorActions.id, id),
          eq(connectorActions.userId, userId),
          eq(connectorActions.status, 'pending'),
        ),
      );
  }
  // This method is reachable ONLY from authenticated, same-origin human-review routes, never an AI tool.
  async function approve(id: string) {
    const [draft] = await db
      .select()
      .from(connectorActions)
      .where(and(eq(connectorActions.id, id), eq(connectorActions.userId, userId)))
      .limit(1);
    if (!draft) throw notFound();
    if (draft.status === 'outcome_unknown' || draft.status === 'executing')
      throw conflict(
        'The outcome is unconfirmed or still processing. Check the provider before preparing anything again. Dove will not retry this action.',
      );
    if (draft.status !== 'pending' || draft.expiresAt <= new Date().toISOString())
      throw conflict(
        'Action expired or already processed. Check its status before preparing another action.',
      );
    const payload = connectorActionSchema.parse(JSON.parse(draft.payload)),
      provider = actionProvider(payload);
    // Refresh before claiming so refresh/network failures do not start an outward action.
    const row = await access(provider);
    if (row.id !== draft.connectionId || row.version !== draft.connectionVersion)
      throw conflict('Connection changed. Prepare a fresh action.');
    const [claimed] = await db
      .update(connectorActions)
      .set({ status: 'executing', updatedAt: new Date().toISOString() })
      .where(
        and(
          eq(connectorActions.id, id),
          eq(connectorActions.userId, userId),
          eq(connectorActions.status, 'pending'),
          gt(connectorActions.expiresAt, new Date().toISOString()),
        ),
      )
      .returning({ id: connectorActions.id });
    if (!claimed) throw conflict('Action expired or already processed.');
    try {
      let data: Record<string, any>;
      if (payload.kind === 'send_email') {
        const subject = encodeEmailSubject(payload.subject);
        const body =
          Buffer.from(payload.body.replace(/\r?\n/g, '\r\n'))
            .toString('base64')
            .match(/.{1,76}/g)
            ?.join('\r\n') ?? '';
        const mime = `To: ${payload.to.join(',\r\n ')}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${body}`;
        data = await jsonResponse(
          await api(
            provider,
            'messages/send',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ raw: Buffer.from(mime).toString('base64url') }),
            },
            row.version,
          ),
        );
      } else if (payload.kind === 'create_event') {
        // Stable provider id prevents duplicate event creation even after uncertain outcomes.
        data = await jsonResponse(
          await api(
            provider,
            'calendars/primary/events?sendUpdates=none',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: id.replaceAll('-', ''),
                summary: payload.title,
                description: payload.description,
                start: { dateTime: payload.start },
                end: { dateTime: payload.end },
              }),
            },
            row.version,
          ),
        );
      } else {
        // Drive upload URL is fixed, never supplied by the model or an external document.
        const token = await access(provider);
        if (token.version !== row.version) throw conflict('Connection changed.');
        const boundary = 'dove_' + randomUUID().replaceAll('-', '');
        const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: payload.name, mimeType: 'text/plain' })}\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${payload.content}\r\n--${boundary}--`;
        const response = await safeFetch(
          'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token.accessToken}`,
              'Content-Type': `multipart/related; boundary=${boundary}`,
            },
            body: multipart,
            signal: AbortSignal.timeout(20_000),
            redirect: 'error',
          },
        );
        if (!response.ok) throw new Error('Drive create failed');
        data = await jsonResponse(response);
      }
      if (typeof data.id !== 'string' || !data.id) throw new Error('Missing provider receipt');
      await db
        .update(connectorActions)
        .set({
          status: 'completed',
          payload: '{}',
          result: JSON.stringify({ id: data.id }),
          updatedAt: new Date().toISOString(),
        })
        .where(eq(connectorActions.id, id));
      return { status: 'completed', id: data.id };
    } catch {
      // Never automatically retry a send/create after timeout: provider may have accepted it.
      await db
        .update(connectorActions)
        .set({ status: 'outcome_unknown', payload: '{}', updatedAt: new Date().toISOString() })
        .where(eq(connectorActions.id, id));
      throw new AppError(
        502,
        'CONNECTOR_OUTCOME_UNKNOWN',
        'The outcome could not be confirmed. Check Gmail, Calendar, or Drive before preparing another action. Dove will not retry this action.',
      );
    }
  }
  async function disconnect(provider: Provider) {
    await db.transaction(async (tx) => {
      await tx
        .delete(connectedApps)
        .where(and(eq(connectedApps.userId, userId), eq(connectedApps.provider, provider)));
      await tx
        .update(connectorActions)
        .set({ status: 'cancelled', payload: '{}', updatedAt: new Date().toISOString() })
        .where(
          and(
            eq(connectorActions.userId, userId),
            eq(connectorActions.provider, provider),
            eq(connectorActions.status, 'pending'),
          ),
        );
    });
    // Google revocation can revoke every scope for this app; disconnect removes local access only.
  }
  return {
    status,
    listEmail,
    readEmail,
    listEvents,
    listFiles,
    readFile,
    prepare,
    pendingActions,
    actionStatuses,
    cancel,
    approve,
    disconnect,
  };
}
