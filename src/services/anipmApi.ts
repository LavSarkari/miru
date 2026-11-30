import type {
  AnimeSeries,
  AnimeTitle,
  AudioLang,
  EmbedOptions,
  LookupItem,
  RecentResponse,
  ScheduleItem,
  ScheduleResponse,
  SearchResponse,
  SeriesEpisode,
  TopResponse,
} from '../types/anipm';

export const ANIPM_ORIGINS = ['https://anipm.pk', 'https://ani.pm'] as const;
export const ANIPM_ORIGIN = 'https://anipm.pk';
export const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';

let preferredOrigin: string = ANIPM_ORIGINS[0];

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const cache = new Map<string, CacheEntry<unknown>>();
const DEFAULT_TTL_MS = 90_000;

export function getPreferredAnipmOrigin(): string {
  return preferredOrigin;
}

function rewriteOrigin(url: string | null | undefined, origin: string): string | null {
  if (!url) return null;
  if (url.startsWith('/')) return `${origin}${url}`;
  return url.replace(/^https:\/\/(ani\.pm|anipm\.pk)/, origin);
}

function normalizeTitleOrigin<T extends { poster?: string | null; embed?: string | null; url?: string | null }>(
  item: T,
  origin: string
): T {
  return {
    ...item,
    poster: rewriteOrigin(item.poster, origin),
    embed: item.embed ? (rewriteOrigin(item.embed, origin) ?? item.embed) : item.embed,
    url: item.url ? rewriteOrigin(item.url, origin) : item.url,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 7500
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function fetchPartnerJson<T>(
  path: string,
  signal?: AbortSignal,
  ttlMs = DEFAULT_TTL_MS
): Promise<{ data: T; origin: string }> {
  const now = Date.now();
  const cached = cache.get(`partner:${path}`);
  if (cached && cached.expiresAt > now) {
    return cached.data as { data: T; origin: string };
  }

  // Try preferred origin first, then automatically fail over to the mirror
  const originsToTry = [
    preferredOrigin,
    ...ANIPM_ORIGINS.filter((o) => o !== preferredOrigin),
  ];

  let lastError: Error = new Error('Catalogue API unreachable');

  for (const origin of originsToTry) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const url = `${origin}/api/partner/v1${path}`;
    try {
      const res = await fetchWithTimeout(
        url,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal,
        },
        7000
      );

      if (!res.ok) {
        let message = `Request failed (${res.status})`;
        try {
          const errBody = await res.json();
          if (errBody?.error?.message) {
            message = errBody.error.message;
          }
        } catch {
          // ignore
        }
        // 4xx title-not-found shouldn't fail over unless 429/403
        if (res.status === 404) {
          throw new Error(message);
        }
        lastError = new Error(message);
        continue;
      }

      const json = (await res.json()) as T;
      preferredOrigin = origin;
      const wrapped = { data: json, origin };
      if (ttlMs > 0) {
        cache.set(`partner:${path}`, { expiresAt: now + ttlMs, data: wrapped });
      }
      return wrapped;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' && signal?.aborted) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error('Network failure');
    }
  }

  throw lastError;
}

// ============================================================================
// AniList GraphQL Failover Client (activates automatically if both ani.pm hosts fail)
// ============================================================================

interface AniListMediaNode {
  id: number;
  idMal: number | null;
  title: { english?: string | null; romaji?: string | null; native?: string | null };
  format?: string | null;
  status?: string | null;
  seasonYear?: number | null;
  season?: string | null;
  averageScore?: number | null;
  duration?: number | null;
  episodes?: number | null;
  nextAiringEpisode?: { episode: number; airingAt: number } | null;
  genres?: string[];
  studios?: { nodes?: Array<{ name: string }> };
  isAdult?: boolean;
  description?: string | null;
  coverImage?: { extraLarge?: string | null; large?: string | null };
  bannerImage?: string | null;
  popularity?: number | null;
}

function stripHtml(text: string | null | undefined): string | null {
  if (!text) return null;
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function mapAniListNodeToTitle(node: AniListMediaNode): AnimeTitle {
  const knownEps = node.nextAiringEpisode
    ? Math.max(1, node.nextAiringEpisode.episode - 1)
    : node.episodes || 12;

  return {
    anilistId: node.id,
    malId: node.idMal ?? null,
    title: node.title.english || node.title.romaji || `Anime #${node.id}`,
    nativeTitle: node.title.native ?? null,
    format: node.format ?? 'TV',
    status: node.status ?? null,
    year: node.seasonYear ?? null,
    season: node.season ? node.season.toLowerCase() : null,
    score: node.averageScore ? Number((node.averageScore / 10).toFixed(2)) : null,
    rating: null,
    durationMinutes: node.duration ?? 24,
    episodes: {
      total: node.episodes ?? knownEps,
      sub: knownEps,
      dub: knownEps,
    },
    genres: node.genres ?? [],
    studios: node.studios?.nodes?.map((s) => s.name) ?? [],
    adult: Boolean(node.isAdult),
    synopsis: stripHtml(node.description),
    poster: node.coverImage?.extraLarge || node.coverImage?.large || null,
    banner: node.bannerImage ?? null,
    url: `https://anilist.co/anime/${node.id}`,
    embed: `${preferredOrigin}/embed/ani/${node.id}/1/sub`,
    views: node.popularity ?? undefined,
  };
}

async function fetchAniListGraphQL<T>(
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  const res = await fetchWithTimeout(
    ANILIST_GRAPHQL_URL,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal,
    },
    8000
  );

  if (!res.ok) {
    throw new Error(`AniList fallback failed (${res.status})`);
  }
  const json = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (json.errors?.length) {
    throw new Error(json.errors[0].message);
  }
  if (!json.data) {
    throw new Error('Empty AniList response');
  }
  return json.data;
}

const ANILIST_MEDIA_FIELDS = `
  id
  idMal
  title { english romaji native }
  format
  status
  seasonYear
  season
  averageScore
  duration
  episodes
  nextAiringEpisode { episode airingAt }
  genres
  studios(isMain: true) { nodes { name } }
  isAdult
  description(asHtml: false)
  coverImage { extraLarge large }
  bannerImage
  popularity
`;

export type TopRange = 'today' | 'week' | 'month' | 'all';

export async function getTopAnime(
  params: {
    range?: TopRange;
    genre?: string;
    format?: string;
    limit?: number;
    adult?: boolean;
  } = {},
  signal?: AbortSignal
): Promise<TopResponse> {
  const qs = new URLSearchParams();
  if (params.range) qs.set('range', params.range);
  if (params.genre && params.genre !== 'All') qs.set('genre', params.genre);
  if (params.format && params.format !== 'All') qs.set('format', params.format);
  qs.set('limit', String(params.limit ?? 20));
  if (!params.adult) qs.set('adult', '0');

  try {
    const { data, origin } = await fetchPartnerJson<TopResponse>(
      `/top?${qs.toString()}`,
      signal,
      120_000
    );
    return {
      ...data,
      data: data.data.map((item) => normalizeTitleOrigin(item, origin)),
    };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    // Seamless AniList GraphQL failover
    const sort = params.range === 'all' ? 'POPULARITY_DESC' : 'TRENDING_DESC';
    const gql = `
      query ($perPage: Int, $genre: String, $format: MediaFormat, $sort: [MediaSort]) {
        Page(page: 1, perPage: $perPage) {
          media(type: ANIME, isAdult: false, genre: $genre, format: $format, sort: $sort) {
            ${ANILIST_MEDIA_FIELDS}
          }
        }
      }
    `;
    const fallback = await fetchAniListGraphQL<{ Page: { media: AniListMediaNode[] } }>(
      gql,
      {
        perPage: params.limit ?? 20,
        genre: params.genre && params.genre !== 'All' ? params.genre : undefined,
        format: params.format && params.format !== 'All' ? params.format : undefined,
        sort: [sort],
      },
      signal
    );
    const mapped = fallback.Page.media.map(mapAniListNodeToTitle);
    return { data: mapped, range: params.range ?? 'week', total: mapped.length };
  }
}

export async function getRecentEpisodes(
  params: { page?: number; limit?: number; adult?: boolean } = {},
  signal?: AbortSignal
): Promise<RecentResponse> {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page ?? 1));
  qs.set('limit', String(params.limit ?? 15));
  if (!params.adult) qs.set('adult', '0');

  try {
    const { data, origin } = await fetchPartnerJson<RecentResponse>(
      `/recent?${qs.toString()}`,
      signal,
      60_000
    );
    return {
      ...data,
      data: data.data.map((item) => normalizeTitleOrigin(item, origin)),
    };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    // AniList recently aired episodes failover
    const nowSec = Math.floor(Date.now() / 1000);
    const gql = `
      query ($page: Int, $perPage: Int, $now: Int) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { hasNextPage total }
          airingSchedules(airingAt_lesser: $now, sort: TIME_DESC) {
            episode
            airingAt
            media {
              id
              title { english romaji }
              duration
              isAdult
              coverImage { large extraLarge }
            }
          }
        }
      }
    `;
    const fallback = await fetchAniListGraphQL<{
      Page: {
        pageInfo: { hasNextPage: boolean; total: number };
        airingSchedules: Array<{
          episode: number;
          airingAt: number;
          media: AniListMediaNode;
        }>;
      };
    }>(gql, { page: params.page ?? 1, perPage: params.limit ?? 15, now: nowSec }, signal);

    const items = fallback.Page.airingSchedules
      .filter((s) => !s.media.isAdult)
      .map((s) => ({
        anilistId: s.media.id,
        title: s.media.title.english || s.media.title.romaji || `Anime #${s.media.id}`,
        poster: s.media.coverImage?.large || s.media.coverImage?.extraLarge || null,
        episode: s.episode,
        episodeTitle: null,
        sub: true,
        dub: false,
        addedAt: new Date(s.airingAt * 1000).toISOString(),
        runtimeSeconds: (s.media.duration ?? 24) * 60,
        adult: false,
        embed: `${preferredOrigin}/embed/ani/${s.media.id}/${s.episode}/sub`,
      }));

    return {
      data: items,
      page: params.page ?? 1,
      limit: params.limit ?? 15,
      total: fallback.Page.pageInfo.total,
      hasMore: fallback.Page.pageInfo.hasNextPage,
    };
  }
}

export async function getWeeklySchedule(
  params: { adult?: boolean } = {},
  signal?: AbortSignal
): Promise<ScheduleResponse> {
  const qs = new URLSearchParams();
  if (!params.adult) qs.set('adult', '0');

  try {
    const { data, origin } = await fetchPartnerJson<ScheduleResponse>(
      `/schedule?${qs.toString()}`,
      signal,
      180_000
    );
    return {
      data: data.data.map((item) => normalizeTitleOrigin(item, origin)),
    };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    const nowSec = Math.floor(Date.now() / 1000);
    const startSec = nowSec - 86_400;
    const endSec = nowSec + 7 * 86_400;
    const gql = `
      query ($start: Int, $end: Int) {
        Page(page: 1, perPage: 50) {
          airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
            episode
            airingAt
            media {
              id
              episodes
              isAdult
              title { english romaji native }
              coverImage { large extraLarge }
            }
          }
        }
      }
    `;
    const fallback = await fetchAniListGraphQL<{
      Page: {
        airingSchedules: Array<{
          episode: number;
          airingAt: number;
          media: AniListMediaNode;
        }>;
      };
    }>(gql, { start: startSec, end: endSec }, signal);

    const mapped: ScheduleItem[] = fallback.Page.airingSchedules
      .filter((s) => !s.media.isAdult)
      .map((s) => {
        const aired = s.airingAt <= nowSec;
        return {
          anilistId: s.media.id,
          title: s.media.title.english || s.media.title.romaji || `Anime #${s.media.id}`,
          nativeTitle: s.media.title.native ?? null,
          poster: s.media.coverImage?.large || s.media.coverImage?.extraLarge || null,
          episode: s.episode,
          kind: 'sub',
          airingAt: new Date(s.airingAt * 1000).toISOString(),
          final: Boolean(s.media.episodes && s.episode >= s.media.episodes),
          delayed: false,
          onAniPm: aired,
          adult: false,
          embed: aired ? `${preferredOrigin}/embed/ani/${s.media.id}/${s.episode}/sub` : null,
        };
      });

    return { data: mapped };
  }
}

export async function searchTitles(
  query: string,
  params: { page?: number; limit?: number; adult?: boolean } = {},
  signal?: AbortSignal
): Promise<SearchResponse> {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { data: [], page: 1, limit: params.limit ?? 20, total: 0, hasMore: false };
  }
  const qs = new URLSearchParams();
  qs.set('q', trimmed.slice(0, 120));
  qs.set('page', String(params.page ?? 1));
  qs.set('limit', String(params.limit ?? 20));
  if (!params.adult) qs.set('adult', '0');

  try {
    const { data, origin } = await fetchPartnerJson<SearchResponse>(
      `/titles?${qs.toString()}`,
      signal,
      60_000
    );
    return {
      ...data,
      data: data.data.map((item) => normalizeTitleOrigin(item, origin)),
    };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    const gql = `
      query ($search: String, $page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { total hasNextPage }
          media(type: ANIME, isAdult: false, search: $search, sort: POPULARITY_DESC) {
            ${ANILIST_MEDIA_FIELDS}
          }
        }
      }
    `;
    const fallback = await fetchAniListGraphQL<{
      Page: {
        pageInfo: { total: number; hasNextPage: boolean };
        media: AniListMediaNode[];
      };
    }>(gql, { search: trimmed, page: params.page ?? 1, perPage: params.limit ?? 20 }, signal);

    return {
      data: fallback.Page.media.map(mapAniListNodeToTitle),
      page: params.page ?? 1,
      limit: params.limit ?? 20,
      total: fallback.Page.pageInfo.total,
      hasMore: fallback.Page.pageInfo.hasNextPage,
    };
  }
}

export async function getSeriesDetail(
  id: number | string,
  signal?: AbortSignal
): Promise<AnimeSeries> {
  try {
    const { data, origin } = await fetchPartnerJson<{ data: AnimeSeries }>(
      `/series/${id}`,
      signal,
      120_000
    );
    const base = normalizeTitleOrigin(data.data, origin);
    return {
      ...base,
      episodeList: base.episodeList.map((ep) => ({
        ...ep,
        embed: {
          sub: ep.embed?.sub ? (rewriteOrigin(ep.embed.sub, origin) ?? ep.embed.sub) : undefined,
          dub: ep.embed?.dub ? (rewriteOrigin(ep.embed.dub, origin) ?? ep.embed.dub) : undefined,
        },
      })),
    };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    const numericId = Number(String(id).replace(/[^0-9]/g, ''));
    const isMal = String(id).startsWith('mal-');
    const gql = `
      query ($id: Int, $idMal: Int) {
        Media(id: $id, idMal: $idMal, type: ANIME) {
          ${ANILIST_MEDIA_FIELDS}
        }
      }
    `;
    const fallback = await fetchAniListGraphQL<{ Media: AniListMediaNode }>(
      gql,
      isMal ? { idMal: numericId } : { id: numericId },
      signal
    );
    const title = mapAniListNodeToTitle(fallback.Media);
    const count = Math.max(1, title.episodes.sub || title.episodes.total || 12);
    const episodeList: SeriesEpisode[] = Array.from({ length: count }, (_, idx) => {
      const epNum = idx + 1;
      return {
        number: epNum,
        title: null,
        runtimeSeconds: (title.durationMinutes ?? 24) * 60,
        aired: null,
        thumbnail: null,
        available: { sub: true, dub: true, subHard: false, dubHard: false },
        embed: {
          sub: `${preferredOrigin}/embed/ani/${title.anilistId}/${epNum}/sub`,
          dub: `${preferredOrigin}/embed/ani/${title.anilistId}/${epNum}/dub`,
        },
      };
    });
    return { ...title, episodeList };
  }
}

export async function lookupByIds(
  params: { anilist?: number[]; mal?: number[] },
  signal?: AbortSignal
): Promise<LookupItem[]> {
  const qs = new URLSearchParams();
  if (params.anilist && params.anilist.length > 0) {
    qs.set('anilist', params.anilist.slice(0, 50).join(','));
  }
  if (params.mal && params.mal.length > 0) {
    qs.set('mal', params.mal.slice(0, 50).join(','));
  }

  try {
    const { data, origin } = await fetchPartnerJson<{
      data: LookupItem[] | Record<string, LookupItem>;
    }>(`/lookup?${qs.toString()}`, signal, 60_000);

    const rows = Array.isArray(data.data)
      ? data.data
      : data.data && typeof data.data === 'object'
        ? Object.entries(data.data).map(([key, item]) => ({ ...item, query: key }))
        : [];
    return rows.map((row) => normalizeTitleOrigin(row, origin));
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    const isMal = Boolean(params.mal?.length && !params.anilist?.length);
    const ids = (isMal ? params.mal : params.anilist) ?? [];
    const gql = `
      query ($ids: [Int]) {
        Page(page: 1, perPage: 50) {
          media(type: ANIME, ${isMal ? 'idMal_in' : 'id_in'}: $ids) {
            id
            idMal
            episodes
            title { english romaji }
            coverImage { large }
          }
        }
      }
    `;
    const fallback = await fetchAniListGraphQL<{ Page: { media: AniListMediaNode[] } }>(
      gql,
      { ids },
      signal
    );
    return fallback.Page.media.map((m) => ({
      anilistId: m.id,
      malId: m.idMal ?? null,
      title: m.title.english || m.title.romaji || `Anime #${m.id}`,
      poster: m.coverImage?.large ?? null,
      episodes: {
        total: m.episodes ?? 0,
        sub: m.episodes ?? 0,
        dub: m.episodes ?? 0,
      },
      embed: `${preferredOrigin}/embed/ani/${m.id}/1/sub`,
    }));
  }
}

export function buildEmbedUrl(
  options: Partial<EmbedOptions> & {
    id: string | number;
    episode: number;
    origin?: string;
  }
): string {
  const origin = options.origin ?? preferredOrigin;
  const idType = options.idType ?? 'ani';
  const rawLang: AudioLang = options.lang ?? 'sub';
  const lang = rawLang === 'hindi' ? 'sub' : rawLang;
  const episode = Math.max(1, Math.floor(options.episode || 1));
  const cleanId = String(options.id).replace(/[^0-9]/g, '') || '154587';

  const base = `${origin}/embed/${idType}/${cleanId}/${episode}/${lang}`;
  const qs = new URLSearchParams();

  if (options.hardsub) qs.set('hardsub', '1');
  if (options.start && options.start > 0) qs.set('start', String(Math.floor(options.start)));
  if (options.autoplay === false) qs.set('autoplay', '0');
  if (options.muted) qs.set('muted', '1');
  if (options.poster === false) qs.set('poster', '0');
  if (options.autonext === false) qs.set('autonext', '0');
  if (options.autoskip) qs.set('autoskip', '1');
  if (options.theater) qs.set('theater', '1');
  if (options.episodes === false) qs.set('episodes', '0');
  if (options.color) {
    const hex = options.color.replace('#', '').trim();
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      qs.set('color', hex.toLowerCase());
    }
  }
  if (options.subtitles && options.subtitles.trim()) {
    qs.set('subtitles', options.subtitles.trim());
  }
  if (options.adult === false) qs.set('adult', '0');

  const query = qs.toString();
  return query ? `${base}?${query}` : base;
}

export function formatRuntime(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function formatClock(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs)) return '';
  const absMins = Math.round(Math.abs(diffMs) / 60_000);
  const future = diffMs < 0;

  if (absMins < 1) return future ? 'airing now' : 'just now';
  if (absMins < 60) return future ? `in ${absMins}m` : `${absMins}m ago`;
  const hours = Math.floor(absMins / 60);
  const mins = absMins % 60;
  if (hours < 24) {
    const label = mins > 0 && future ? `${hours}h ${mins}m` : `${hours}h`;
    return future ? `in ${label}` : `${label} ago`;
  }
  const days = Math.floor(hours / 24);
  return future ? `in ${days}d` : `${days}d ago`;
}

export function formatCompactNumber(value: number | null | undefined): string {
  if (!value || !Number.isFinite(value)) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}
