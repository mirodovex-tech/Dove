import type { ModelDoveCard } from './dove.js';

export type VideoResult = {
  title: string | null;
  channel: string | null;
  url: string;
  thumbnailUrl: string | null;
  isDirectVideo: boolean;
};

export type VideoLookup = (query: string) => Promise<VideoResult>;

export function youtubeSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

function fallbackVideo(query: string): VideoResult {
  return {
    title: null,
    channel: null,
    url: youtubeSearchUrl(query),
    thumbnailUrl: null,
    isDirectVideo: false,
  };
}

function decodeHtml(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

type YouTubeSearchResponse = {
  items?: Array<{
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      thumbnails?: {
        medium?: { url?: string };
        default?: { url?: string };
      };
    };
  }>;
};

export function createVideoLookup(youtubeApiKey?: string): VideoLookup {
  if (!youtubeApiKey) {
    return async (query) => fallbackVideo(query);
  }

  return async (query: string): Promise<VideoResult> => {
    try {
      const url = new URL('https://www.googleapis.com/youtube/v3/search');
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'video');
      url.searchParams.set('maxResults', '1');
      url.searchParams.set('safeSearch', 'moderate');
      url.searchParams.set('q', query);
      url.searchParams.set('key', youtubeApiKey);

      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return fallbackVideo(query);

      const data = (await response.json()) as YouTubeSearchResponse;
      const first = data.items?.[0];
      const videoId = first?.id?.videoId;
      if (!videoId) return fallbackVideo(query);

      return {
        title: first.snippet?.title ? decodeHtml(first.snippet.title) : null,
        channel: first.snippet?.channelTitle ? decodeHtml(first.snippet.channelTitle) : null,
        url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        thumbnailUrl:
          first.snippet?.thumbnails?.medium?.url ??
          first.snippet?.thumbnails?.default?.url ??
          null,
        isDirectVideo: true,
      };
    } catch {
      return fallbackVideo(query);
    }
  };
}

export type EnrichedDoveCard = ModelDoveCard & { video?: VideoResult | null };

export async function enrichDoveCards(
  cards: ModelDoveCard[],
  lookup: VideoLookup,
): Promise<EnrichedDoveCard[]> {
  return Promise.all(
    cards.map(async (card): Promise<EnrichedDoveCard> => {
      if (card.type !== 'video_card' || !card.video_query) {
        return { ...card, video: null };
      }
      const video = await lookup(card.video_query);
      return { ...card, video };
    }),
  );
}
