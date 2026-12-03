import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase, type AppDatabase } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import { habits } from '../src/db/schema.js';
import { createAiClient } from '../src/integrations/ai/client.js';
import { todayInTimezone } from '../src/lib/dates.js';
import { registerTestUser, request } from './helpers.js';

type Received = {
  url: string;
  authorization: string | undefined;
  body: {
    model: string;
    messages: Array<{ role: string; content: string | null }>;
    tools?: Array<{ function: { name: string } }>;
    response_format?: { type: string; json_schema?: { name: string; strict: boolean } };
  };
};

type Reply =
  | { status?: number; json: unknown }
  | { status?: number; text: string }
  | { waitMs: number; json: unknown };

let received: Received[] = [];
let responder: (request: Received) => Reply = () => ({ json: {} });
let server: Server;
let db: AppDatabase;
let app: ReturnType<typeof createApp>;

function completion(content: string | null, toolCalls: unknown[] = []) {
  return {
    choices: [{ message: { content, tool_calls: toolCalls } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  };
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

/**
 * These tests run the real HTTP client against a local stand-in for the AI
 * service. Nothing leaves the machine, and no real key is used.
 */
beforeAll(async () => {
  server = createServer((req, res) => {
    void readBody(req).then((raw) => {
      const entry: Received = {
        url: req.url ?? '',
        authorization: req.headers.authorization,
        body: JSON.parse(raw || '{}') as Received['body'],
      };
      received.push(entry);

      const reply = responder(entry);
      const send = () => {
        res.writeHead('status' in reply ? (reply.status ?? 200) : 200, {
          'Content-Type': 'application/json',
        });
        res.end('text' in reply ? reply.text : JSON.stringify(reply.json));
      };
      if ('waitMs' in reply) {
        const timer = setTimeout(send, reply.waitMs);
        req.on('close', () => clearTimeout(timer));
      } else {
        send();
      }
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  const ai = createAiClient({
    apiKey: 'sk-test-local-stub-key-0123456789',
    baseUrl: `http://127.0.0.1:${port}/v1`,
    model: 'stub-model',
    timeoutMs: 2000,
  });

  db = createDatabase(':memory:');
  runMigrations(db);
  app = createApp({ db, ai });
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('end to end against a local AI stand-in', () => {
  it('turns a sentence into habits over real HTTP', async () => {
    received = [];
    responder = () => ({
      json: completion(
        JSON.stringify({
          notes: null,
          habits: [
            {
              name: 'Morning run',
              description: null,
              icon: '🏃',
              color: '#16A34A',
              schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5], targetPerWeek: null },
              reason: 'You named three days.',
            },
          ],
        }),
      ),
    });
    const { token } = await registerTestUser(app, { email: 'parse@example.com' });

    const result = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'run on Mon, Wed and Fri' },
    });

    expect(result.status).toBe(200);
    expect(result.body.habits).toEqual([
      expect.objectContaining({
        name: 'Morning run',
        description: null,
        icon: '🏃',
        color: '#16A34A',
        schedule: { type: 'specific_days', daysOfWeek: [1, 3, 5] },
        reason: 'You named three days.',
      }),
    ]);

    expect(received).toHaveLength(1);
    expect(received[0].url).toBe('/v1/chat/completions');
    expect(received[0].authorization).toBe('Bearer sk-test-local-stub-key-0123456789');
    expect(received[0].body.model).toBe('stub-model');
    expect(received[0].body.response_format?.type).toBe('json_schema');
    expect(received[0].body.response_format?.json_schema).toMatchObject({
      name: 'parsed_habits',
      strict: true,
    });
    expect(received[0].body.messages.at(-1)).toEqual({
      role: 'user',
      content: 'run on Mon, Wed and Fri',
    });
  });

  it('runs a tool call from Dove and returns structured cards', async () => {
    received = [];
    const today = todayInTimezone('UTC');
    let turn = 0;
    responder = (entry) => {
      turn += 1;
      if (turn === 1) {
        expect(entry.body.tools?.map((tool) => tool.function.name)).toContain('log_checkin');
        return {
          json: completion(null, [
            {
              id: 'call_1',
              type: 'function',
              function: {
                name: 'create_habit',
                arguments: JSON.stringify({
                  name: 'Stretch',
                  description: null,
                  icon: '🧘',
                  color: null,
                  schedule: { type: 'daily', daysOfWeek: null, targetPerWeek: null },
                  reminderTime: null,
                }),
              },
            },
            {
              id: 'call_2',
              type: 'function',
              function: { name: 'log_checkin', arguments: '{"habitId":"Stretch","date":null}' },
            },
          ]),
        };
      }
      const roles = entry.body.messages.map((message) => message.role);
      expect(roles.filter((role) => role === 'tool')).toHaveLength(2);
      return {
        json: completion(
          JSON.stringify({
            bubble_mood: 'celebratory',
            cards: [
              {
                type: 'dove_message',
                title: 'Stretch logged today',
                body: 'I added Stretch as a daily habit and checked it off for today.',
                items: null,
                video_query: null,
                action_label: null,
              },
            ],
            quick_replies: ['Add another habit', 'Check my progress'],
          }),
        ),
      };
    };
    const { token } = await registerTestUser(app, { email: 'chat@example.com' });

    const result = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'Add a stretching habit and mark it done today' },
    });

    expect(result.status).toBe(200);
    expect(result.body.bubble_mood).toBe('celebratory');
    expect(result.body.cards[0]).toMatchObject({
      type: 'dove_message',
      title: 'Stretch logged today',
    });
    expect(result.body.actions).toEqual([
      { tool: 'create_habit', summary: 'Created habit "Stretch" (every day)' },
      { tool: 'log_checkin', summary: `Marked "Stretch" done on ${today}` },
    ]);
    expect(received).toHaveLength(2);
    expect(db.select().from(habits).all()).toMatchObject([{ name: 'Stretch', icon: '🧘' }]);
  });

  it('hides a rejected key behind a 502', async () => {
    received = [];
    responder = () => ({
      status: 401,
      json: { error: { message: 'Incorrect API key provided: sk-test-local-stub-key-0123456789' } },
    });
    const { token } = await registerTestUser(app, { email: 'rejected@example.com' });

    const result = await request(app, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'run daily' },
    });

    expect(result.status).toBe(502);
    expect(result.body.error.code).toBe('AI_AUTH_ERROR');
    expect(JSON.stringify(result.body)).not.toContain('sk-test');
  });

  it('gives up when the service does not answer in time', async () => {
    received = [];
    responder = () => ({ waitMs: 400, json: completion('too late') });
    const slowAi = createAiClient({
      apiKey: 'sk-test-local-stub-key-0123456789',
      baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`,
      model: 'stub-model',
      timeoutMs: 100,
    });
    const slowDb = createDatabase(':memory:');
    runMigrations(slowDb);
    const slowApp = createApp({ db: slowDb, ai: slowAi });
    const { token } = await registerTestUser(slowApp, { email: 'slow@example.com' });

    const result = await request(slowApp, '/api/v1/ai/habits/from-text', {
      method: 'POST',
      token,
      body: { text: 'run daily' },
    });

    expect(result.status).toBe(503);
    expect(result.body.error.code).toBe('AI_UNAVAILABLE');
  });
});
