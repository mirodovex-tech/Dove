import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAiCache } from '../src/integrations/ai/cost-control.js';
import { lookupLiveInfo } from '../src/integrations/ai/live-data.js';
import type { AiClient, ChatResult } from '../src/integrations/ai/types.js';
import { createTestApp, registerTestUser, request } from './helpers.js';

describe('lookupLiveInfo', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('fetches live weather data for a requested city and caches it', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('geocoding-api.open-meteo.com')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                name: 'Ndola',
                admin1: 'Copperbelt',
                country: 'Zambia',
                latitude: -12.97,
                longitude: 28.64,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          current: {
            time: '2026-12-03T18:00',
            temperature_2m: 25.4,
            apparent_temperature: 26.1,
            relative_humidity_2m: 62,
            wind_speed_10m: 9.5,
            weather_code: 2,
          },
          daily: {
            temperature_2m_max: [28.2],
            temperature_2m_min: [17.4],
            precipitation_probability_max: [20],
          },
        }),
        { status: 200 },
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const { db } = await createTestApp();
    const cache = createAiCache(db);

    const first = await lookupLiveInfo({ query: 'weather in Ndola', kind: 'weather', cache });
    expect(first.kind).toBe('weather');
    expect(first.summary).toContain('Ndola');
    expect(first.summary).toContain('25.4°C');
    expect(first.details.temperatureC).toBe(25.4);

    // Second call uses cache without hitting fetch again
    const second = await lookupLiveInfo({ query: 'weather in Ndola', kind: 'weather', cache });
    expect(second.summary).toBe(first.summary);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetches live currency exchange rates', async () => {
    globalThis.fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            result: 'success',
            base_code: 'USD',
            time_last_update_utc: 'Thu, 03 Dec 2026 00:00:00 +0000',
            rates: { ZMW: 26.85, EUR: 0.92 },
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch;

    const result = await lookupLiveInfo({ query: '100 USD to ZMW', kind: 'currency' });
    expect(result.kind).toBe('currency');
    expect(result.summary).toContain('100 USD = 2685 ZMW');
  });

  it('wires lookup_live_info into Dove chat tool calling', async () => {
    globalThis.fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            result: 'success',
            base_code: 'USD',
            time_last_update_utc: 'Thu, 03 Dec 2026 00:00:00 +0000',
            rates: { ZMW: 26.85 },
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch;

    const replies: ChatResult[] = [
      {
        message: {
          role: 'assistant',
          content: null,
          toolCalls: [
            {
              id: 'call_live_1',
              type: 'function',
              function: {
                name: 'lookup_live_info',
                arguments: JSON.stringify({ query: 'USD to ZMW', kind: 'currency' }),
              },
            },
          ],
        },
        usage: null,
      },
      {
        message: {
          role: 'assistant',
          content: JSON.stringify({
            bubble_mood: 'focused',
            cards: [
              {
                type: 'dove_message',
                title: 'Live USD to ZMW Rate',
                body: 'Right now, 1 USD equals about 26.85 ZMW based on the latest exchange feed.',
                items: null,
                video_query: null,
                action_label: null,
              },
            ],
            quick_replies: ['Check Ndola weather', 'Ask another question'],
          }),
          toolCalls: [],
        },
        usage: null,
      },
    ];

    const stubAi: AiClient = {
      model: 'stub-model',
      chat: async () => {
        const next = replies.shift();
        if (!next) throw new Error('Unexpected call');
        return next;
      },
      generateObject: async () => {
        throw new Error('Unexpected generateObject');
      },
    };

    const { app } = await createTestApp({ ai: stubAi });
    const { token } = await registerTestUser(app);

    const res = await request(app, '/api/v1/ai/chat', {
      method: 'POST',
      token,
      body: { message: 'What is the USD to ZMW exchange rate right now?' },
    });

    expect(res.status).toBe(200);
    expect(res.body.cards[0].body).toContain('26.85 ZMW');
    expect(res.body.actions).toEqual([expect.objectContaining({ tool: 'lookup_live_info' })]);
  });
});
