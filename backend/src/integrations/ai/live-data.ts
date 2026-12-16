import type { AiCache } from './cost-control.js';

export type LiveDataKind = 'auto' | 'weather' | 'currency' | 'crypto' | 'facts';

export type LiveLookupResult = {
  kind: Exclude<LiveDataKind, 'auto'>;
  query: string;
  retrievedAt: string;
  summary: string;
  details: Record<string, unknown>;
  sources: Array<{ title: string; url: string }>;
};

const REQUEST_TIMEOUT_MS = 4500;
const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;
const FX_CACHE_TTL_MS = 15 * 60 * 1000;
const CRYPTO_CACHE_TTL_MS = 3 * 60 * 1000;
const FACTS_CACHE_TTL_MS = 15 * 60 * 1000;

const CURRENCY_ALIASES: Record<string, string> = {
  usd: 'USD',
  dollar: 'USD',
  dollars: 'USD',
  zmw: 'ZMW',
  kwacha: 'ZMW',
  kwachas: 'ZMW',
  eur: 'EUR',
  euro: 'EUR',
  euros: 'EUR',
  gbp: 'GBP',
  pound: 'GBP',
  pounds: 'GBP',
  zar: 'ZAR',
  rand: 'ZAR',
  kes: 'KES',
  shilling: 'KES',
  shillings: 'KES',
  ngn: 'NGN',
  naira: 'NGN',
  ghs: 'GHS',
  cedi: 'GHS',
  cad: 'CAD',
  aud: 'AUD',
  inr: 'INR',
  rupee: 'INR',
  jpy: 'JPY',
  yen: 'JPY',
  cny: 'CNY',
  yuan: 'CNY',
  aed: 'AED',
  dirham: 'AED',
};

const CRYPTO_ALIASES: Array<{ match: RegExp; id: string; symbol: string; name: string }> = [
  { match: /\b(bitcoin|btc)\b/i, id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' },
  { match: /\b(ethereum|eth)\b/i, id: 'ethereum', symbol: 'ETH', name: 'Ethereum' },
  { match: /\b(solana|sol)\b/i, id: 'solana', symbol: 'SOL', name: 'Solana' },
  { match: /\b(bnb|binance coin)\b/i, id: 'binancecoin', symbol: 'BNB', name: 'BNB' },
  { match: /\b(xrp|ripple)\b/i, id: 'ripple', symbol: 'XRP', name: 'XRP' },
  { match: /\b(cardano|ada)\b/i, id: 'cardano', symbol: 'ADA', name: 'Cardano' },
  { match: /\b(dogecoin|doge)\b/i, id: 'dogecoin', symbol: 'DOGE', name: 'Dogecoin' },
];

const WMO_WEATHER_CODES: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  71: 'Slight snow',
  73: 'Moderate snow',
  75: 'Heavy snow',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'DoveAssistant/1.0 (+https://mirodove.app)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > 256 * 1024) {
      throw new Error('Upstream response exceeded maximum size');
    }
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; DoveAssistant/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const text = await res.text();
    return text.slice(0, 256 * 1024);
  } finally {
    clearTimeout(timer);
  }
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectKind(query: string, explicit?: LiveDataKind): Exclude<LiveDataKind, 'auto'> {
  if (explicit && explicit !== 'auto') return explicit;
  const q = query.toLowerCase();
  if (/\b(weather|temperature|forecast|rain|raining|humidity|climate|hot|cold|degrees)\b/.test(q)) {
    return 'weather';
  }
  if (
    /\b(exchange rate|convert|currency|forex|usd|zmw|kwacha|eur|euro|gbp|pound|zar|rand|kes|shilling|ngn|naira|ghs|cedi)\b/.test(
      q,
    )
  ) {
    return 'currency';
  }
  if (CRYPTO_ALIASES.some((c) => c.match.test(q)) || /\bcrypto\b/.test(q)) {
    return 'crypto';
  }
  return 'facts';
}

function extractLocationFromWeatherQuery(query: string): string {
  const cleaned = query
    .replace(
      /\b(what is|what's|whats|how is|hows|check|tell me|current|today'?s?|tomorrow'?s?|live|the|weather|temperature|forecast|climate|in|for|at|right now|like)\b/gi,
      ' ',
    )
    .replace(/[?!.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'New York';
}

async function lookupWeather(query: string): Promise<LiveLookupResult> {
  const locationQuery = extractLocationFromWeatherQuery(query);
  const geo = await fetchJson<{
    results?: Array<{
      name: string;
      country?: string;
      admin1?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }>;
  }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(locationQuery)}&count=1&language=en&format=json`,
  );

  const place = geo.results?.[0];
  if (!place) {
    throw new Error(`Could not find location "${locationQuery}" for weather lookup.`);
  }

  const forecast = await fetchJson<{
    current?: {
      time: string;
      temperature_2m: number;
      apparent_temperature: number;
      relative_humidity_2m: number;
      wind_speed_10m: number;
      weather_code: number;
    };
    daily?: {
      temperature_2m_max?: number[];
      temperature_2m_min?: number[];
      precipitation_probability_max?: number[];
    };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`,
  );

  const cur = forecast.current;
  const condition = cur ? (WMO_WEATHER_CODES[cur.weather_code] ?? 'Clear') : 'Unavailable';
  const high = forecast.daily?.temperature_2m_max?.[0];
  const low = forecast.daily?.temperature_2m_min?.[0];
  const rainChance = forecast.daily?.precipitation_probability_max?.[0];
  const label = [place.name, place.admin1, place.country].filter(Boolean).join(', ');

  const summary = cur
    ? `Live weather in ${label}: ${cur.temperature_2m}°C (${condition}, feels like ${cur.apparent_temperature}°C), humidity ${cur.relative_humidity_2m}%, wind ${cur.wind_speed_10m} km/h.${high !== undefined && low !== undefined ? ` Today high ${high}°C / low ${low}°C` : ''}${rainChance !== undefined ? `, rain chance ${rainChance}%.` : '.'}`
    : `Weather lookup succeeded for ${label}.`;

  return {
    kind: 'weather',
    query,
    retrievedAt: new Date().toISOString(),
    summary,
    details: {
      location: label,
      condition,
      temperatureC: cur?.temperature_2m ?? null,
      feelsLikeC: cur?.apparent_temperature ?? null,
      humidityPct: cur?.relative_humidity_2m ?? null,
      windKmh: cur?.wind_speed_10m ?? null,
      todayHighC: high ?? null,
      todayLowC: low ?? null,
      precipitationChancePct: rainChance ?? null,
    },
    sources: [{ title: `Open-Meteo Weather (${label})`, url: 'https://open-meteo.com/' }],
  };
}

function extractCurrencyPair(query: string): { amount: number; base: string; targets: string[] } {
  const numMatch = query.match(/\b(\d+(?:\.\d+)?)\b/);
  const amount = numMatch ? Number(numMatch[1]) : 1;

  const tokens = query
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const found: string[] = [];
  for (const tok of tokens) {
    const code = CURRENCY_ALIASES[tok];
    if (code && !found.includes(code)) {
      found.push(code);
    } else if (/^[a-z]{3}$/.test(tok)) {
      const upper = tok.toUpperCase();
      if (
        [
          'USD',
          'EUR',
          'GBP',
          'ZMW',
          'ZAR',
          'KES',
          'NGN',
          'GHS',
          'CAD',
          'AUD',
          'INR',
          'JPY',
          'CNY',
          'AED',
        ].includes(upper) &&
        !found.includes(upper)
      ) {
        found.push(upper);
      }
    }
  }

  const base = found[0] ?? 'USD';
  const targets =
    found.length > 1
      ? found.slice(1)
      : base === 'USD'
        ? ['EUR', 'GBP', 'JPY', 'CAD', 'AUD']
        : ['USD', 'EUR', 'GBP'];

  return { amount: Number.isFinite(amount) && amount > 0 ? amount : 1, base, targets };
}

async function lookupCurrency(query: string): Promise<LiveLookupResult> {
  const { amount, base, targets } = extractCurrencyPair(query);
  const data = await fetchJson<{
    result: string;
    base_code: string;
    time_last_update_utc?: string;
    rates?: Record<string, number>;
  }>(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`);

  const rates = data.rates ?? {};
  const conversions: Record<string, number> = {};
  const lines: string[] = [];

  for (const code of targets) {
    const rate = rates[code];
    if (typeof rate === 'number') {
      const converted = Math.round(amount * rate * 100) / 100;
      conversions[code] = converted;
      lines.push(
        `${amount} ${base} = ${converted} ${code} (1 ${base} = ${rate.toFixed(4)} ${code})`,
      );
    }
  }

  return {
    kind: 'currency',
    query,
    retrievedAt: new Date().toISOString(),
    summary:
      lines.length > 0
        ? `Live exchange rates (${data.time_last_update_utc ?? 'today'}): ${lines.join('; ')}.`
        : `Exchange rate lookup returned base ${base}, but requested target currency was unavailable.`,
    details: {
      base,
      amount,
      updatedAt: data.time_last_update_utc ?? null,
      conversions,
    },
    sources: [{ title: 'ExchangeRate-API Open Access', url: 'https://www.exchangerate-api.com/' }],
  };
}

async function lookupCrypto(query: string): Promise<LiveLookupResult> {
  const matched = CRYPTO_ALIASES.filter((c) => c.match.test(query));
  const targets = matched.length > 0 ? matched : CRYPTO_ALIASES.slice(0, 3);
  const ids = targets.map((t) => t.id).join(',');

  const data = await fetchJson<Record<string, { usd?: number; usd_24h_change?: number }>>(
    `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd&include_24hr_change=true`,
  );

  const lines: string[] = [];
  const prices: Record<string, { usd: number; change24hPct: number | null }> = {};

  for (const item of targets) {
    const entry = data[item.id];
    if (entry && typeof entry.usd === 'number') {
      const change =
        typeof entry.usd_24h_change === 'number'
          ? Math.round(entry.usd_24h_change * 100) / 100
          : null;
      prices[item.symbol] = { usd: entry.usd, change24hPct: change };
      lines.push(
        `${item.name} (${item.symbol}): $${entry.usd.toLocaleString('en-US')}${change !== null ? ` (${change >= 0 ? '+' : ''}${change}% 24h)` : ''}`,
      );
    }
  }

  return {
    kind: 'crypto',
    query,
    retrievedAt: new Date().toISOString(),
    summary:
      lines.length > 0
        ? `Live crypto prices: ${lines.join(' | ')}.`
        : 'No matching live crypto quotes were returned.',
    details: { prices },
    sources: [{ title: 'CoinGecko Live Market Data', url: 'https://www.coingecko.com/' }],
  };
}

async function lookupFacts(query: string): Promise<LiveLookupResult> {
  const cleanQuery = query.trim();

  const [ddgRes, wikiSearchRes, ddgHtmlRes] = await Promise.allSettled([
    fetchJson<{
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      Answer?: string;
      RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
    }>(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`,
    ),
    fetchJson<{
      query?: {
        search?: Array<{ title: string; snippet: string }>;
      };
    }>(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQuery)}&utf8=&format=json&srlimit=3`,
    ),
    fetchText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`),
  ]);

  const snippets: string[] = [];
  const sources: Array<{ title: string; url: string }> = [];

  if (ddgRes.status === 'fulfilled') {
    const ddg = ddgRes.value;
    if (ddg.Answer) snippets.push(ddg.Answer);
    if (ddg.AbstractText) {
      snippets.push(ddg.AbstractText);
      if (ddg.AbstractURL) {
        sources.push({ title: ddg.Heading || 'DuckDuckGo Instant Answer', url: ddg.AbstractURL });
      }
    }
    for (const topic of ddg.RelatedTopics?.slice(0, 2) ?? []) {
      if (topic.Text) snippets.push(topic.Text);
    }
  }

  if (wikiSearchRes.status === 'fulfilled') {
    const topWiki = wikiSearchRes.value.query?.search?.[0];
    if (topWiki) {
      try {
        const pageSummary = await fetchJson<{
          title: string;
          extract?: string;
          content_urls?: { desktop?: { page?: string } };
        }>(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topWiki.title.replace(/\s+/g, '_'))}`,
        );
        if (pageSummary.extract) {
          snippets.push(pageSummary.extract.slice(0, 600));
        }
        const pageUrl =
          pageSummary.content_urls?.desktop?.page ??
          `https://en.wikipedia.org/wiki/${encodeURIComponent(topWiki.title.replace(/\s+/g, '_'))}`;
        sources.push({ title: `Wikipedia: ${pageSummary.title}`, url: pageUrl });
      } catch {
        const cleanSnippet = stripHtml(topWiki.snippet);
        if (cleanSnippet) snippets.push(`${topWiki.title}: ${cleanSnippet}`);
      }
    }
  }

  if (ddgHtmlRes.status === 'fulfilled') {
    const html = ddgHtmlRes.value;
    const resultMatches = [...html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g)]
      .slice(0, 3)
      .map((m) => stripHtml(m[1]))
      .filter(Boolean);
    for (const s of resultMatches) {
      if (!snippets.some((existing) => existing.includes(s.slice(0, 40)))) {
        snippets.push(s);
      }
    }
  }

  const deduped = [...new Set(snippets.map((s) => s.trim()).filter(Boolean))].slice(0, 4);

  return {
    kind: 'facts',
    query: cleanQuery,
    retrievedAt: new Date().toISOString(),
    summary:
      deduped.length > 0
        ? deduped.join(' | ')
        : `No live web summary was found for "${cleanQuery}". Answer from reliable knowledge and note if real-time figures could not be verified.`,
    details: { snippets: deduped },
    sources: sources.slice(0, 4),
  };
}

export async function lookupLiveInfo(options: {
  query: string;
  kind?: LiveDataKind;
  cache?: AiCache;
}): Promise<LiveLookupResult> {
  const query = options.query.trim().slice(0, 300);
  const resolvedKind = detectKind(query, options.kind);
  const cacheKey = `${resolvedKind}:${query.toLowerCase()}`;

  if (options.cache) {
    const cached = await options.cache.get<LiveLookupResult>('live_info', cacheKey);
    if (cached) return cached;
  }

  let result: LiveLookupResult;
  try {
    if (resolvedKind === 'weather') {
      result = await lookupWeather(query);
    } else if (resolvedKind === 'currency') {
      result = await lookupCurrency(query);
    } else if (resolvedKind === 'crypto') {
      result = await lookupCrypto(query);
    } else {
      result = await lookupFacts(query);
    }
  } catch (err) {
    // Fall back to general web facts if specialized API failed (e.g. ambiguous location)
    if (resolvedKind !== 'facts') {
      try {
        result = await lookupFacts(query);
      } catch {
        result = {
          kind: resolvedKind,
          query,
          retrievedAt: new Date().toISOString(),
          summary: `Live lookup could not reach external data (${err instanceof Error ? err.message : 'network error'}). Answer carefully from general knowledge and be transparent about live figures.`,
          details: { offlineFallback: true },
          sources: [],
        };
      }
    } else {
      result = {
        kind: 'facts',
        query,
        retrievedAt: new Date().toISOString(),
        summary: `Live lookup could not reach external data (${err instanceof Error ? err.message : 'network error'}). Answer carefully from general knowledge and be transparent about live figures.`,
        details: { offlineFallback: true },
        sources: [],
      };
    }
  }

  if (options.cache && !result.details.offlineFallback) {
    const ttl =
      resolvedKind === 'weather'
        ? WEATHER_CACHE_TTL_MS
        : resolvedKind === 'currency'
          ? FX_CACHE_TTL_MS
          : resolvedKind === 'crypto'
            ? CRYPTO_CACHE_TTL_MS
            : FACTS_CACHE_TTL_MS;
    await options.cache.set('live_info', cacheKey, result, ttl);
  }

  return result;
}
