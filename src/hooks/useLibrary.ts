import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AnimeCollection,
  AnimeTitle,
  AudioLang,
  CollectionItemRef,
  EpisodeSkipRange,
  FollowedRelease,
  JourneyStats,
  SavedTitle,
  SubtitleStyle,
  ViewerPreferences,
  WatchProgress,
  WatchStatus,
} from '../types/anipm';

const WATCHLIST_KEY = 'miru:watchlist:v2';
const LEGACY_WATCHLIST_KEY = 'miru:watchlist:v1';
const PROGRESS_KEY = 'miru:progress:v1';
const FOLLOWED_KEY = 'miru:followed:v1';
const COLLECTIONS_KEY = 'miru:collections:v1';
const PREFS_KEY = 'miru:prefs:v1';
const SKIPS_KEY = 'miru:skip-timestamps:v1';

const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  font: 'sans',
  size: 'md',
  color: '#FFFFFF',
  bgOpacity: 65,
  syncOffsetSec: 0,
};

const DEFAULT_PREFERENCES: ViewerPreferences = {
  preferredLang: 'sub',
  scheduleTimezone: 'IST',
  lowDataMode: false,
  spoilerProtection: false,
  autoSkipIntro: true,
  subtitleStyle: DEFAULT_SUBTITLE_STYLE,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeSavedTitle(raw: Partial<SavedTitle>): SavedTitle {
  return {
    anilistId: Number(raw.anilistId || 0),
    malId: raw.malId ?? null,
    title: raw.title || `Anime #${raw.anilistId}`,
    nativeTitle: raw.nativeTitle ?? null,
    poster: raw.poster ?? null,
    format: raw.format ?? null,
    year: raw.year ?? null,
    score: raw.score ?? null,
    episodes: raw.episodes ?? { total: 0, sub: 0, dub: 0 },
    savedAt: raw.savedAt ?? Date.now(),
    status: raw.status ?? 'planned',
    userRating: typeof raw.userRating === 'number' ? raw.userRating : null,
    episodesWatched: typeof raw.episodesWatched === 'number' ? raw.episodesWatched : 0,
    genres: Array.isArray(raw.genres) ? raw.genres : [],
    studios: Array.isArray(raw.studios) ? raw.studios : [],
    durationMinutes: raw.durationMinutes ?? 24,
  };
}

function loadInitialWatchlist(): SavedTitle[] {
  const v2 = readJson<Partial<SavedTitle>[] | null>(WATCHLIST_KEY, null);
  if (Array.isArray(v2)) {
    return v2.map(normalizeSavedTitle).filter((item) => item.anilistId > 0);
  }
  const legacy = readJson<Partial<SavedTitle>[]>(LEGACY_WATCHLIST_KEY, []);
  return legacy.map(normalizeSavedTitle).filter((item) => item.anilistId > 0);
}

function loadInitialPreferences(): ViewerPreferences {
  const stored = readJson<Partial<ViewerPreferences>>(PREFS_KEY, {});
  return {
    ...DEFAULT_PREFERENCES,
    ...stored,
    subtitleStyle: {
      ...DEFAULT_SUBTITLE_STYLE,
      ...(stored.subtitleStyle ?? {}),
    },
  };
}

const DEFAULT_COLLECTIONS: AnimeCollection[] = [
  {
    id: 'starter-classics',
    name: 'Essential Late-Night Cinema',
    description: 'High-craft anime with unforgettable atmosphere and zero filler.',
    items: [
      {
        anilistId: 154587,
        title: "Frieren: Beyond Journey's End",
        poster: 'https://anipm.pk/api/anime/cover?anilistId=154587&malId=52991',
      },
      {
        anilistId: 1,
        title: 'Cowboy Bebop',
        poster: 'https://anipm.pk/api/anime/cover?anilistId=1&malId=1',
      },
    ],
    createdAt: Date.now() - 86400000,
  },
];

export function encodeCollectionShare(col: Pick<AnimeCollection, 'name' | 'description' | 'items'>): string {
  const compact = {
    n: col.name,
    d: col.description,
    i: col.items.map((item) => [item.anilistId, item.title]),
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return encodeURIComponent(btoa(binary));
}

export function decodeCollectionShare(token: string): Omit<AnimeCollection, 'id' | 'createdAt'> | null {
  try {
    const binary = atob(decodeURIComponent(token));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      n?: string;
      d?: string;
      i?: Array<[number, string]>;
    };
    if (!parsed.n || !Array.isArray(parsed.i)) return null;
    return {
      name: String(parsed.n).slice(0, 80),
      description: String(parsed.d || '').slice(0, 200),
      items: parsed.i
        .filter((pair) => Array.isArray(pair) && Number(pair[0]) > 0)
        .slice(0, 40)
        .map(([id, title]) => ({
          anilistId: Number(id),
          title: String(title || `Anime #${id}`),
          poster: `https://anipm.pk/api/anime/cover?anilistId=${Number(id)}`,
        })),
    };
  } catch {
    return null;
  }
}

export function useLibrary() {
  const [watchlist, setWatchlist] = useState<SavedTitle[]>(loadInitialWatchlist);
  const [history, setHistory] = useState<WatchProgress[]>(() =>
    readJson<WatchProgress[]>(PROGRESS_KEY, [])
  );
  const [followed, setFollowed] = useState<FollowedRelease[]>(() =>
    readJson<FollowedRelease[]>(FOLLOWED_KEY, [])
  );
  const [collections, setCollections] = useState<AnimeCollection[]>(() =>
    readJson<AnimeCollection[]>(COLLECTIONS_KEY, DEFAULT_COLLECTIONS)
  );
  const [preferences, setPreferences] = useState<ViewerPreferences>(loadInitialPreferences);
  const [skipMap, setSkipMap] = useState<Record<string, EpisodeSkipRange>>(() =>
    readJson<Record<string, EpisodeSkipRange>>(SKIPS_KEY, {})
  );

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    } catch {
      // ignore storage errors
    }
  }, [watchlist]);

  useEffect(() => {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(history));
    } catch {
      // ignore storage errors
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLLOWED_KEY, JSON.stringify(followed));
    } catch {
      // ignore storage errors
    }
  }, [followed]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(collections));
    } catch {
      // ignore storage errors
    }
  }, [collections]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(preferences));
    } catch {
      // ignore storage errors
    }
  }, [preferences]);

  useEffect(() => {
    try {
      localStorage.setItem(SKIPS_KEY, JSON.stringify(skipMap));
    } catch {
      // ignore storage errors
    }
  }, [skipMap]);

  const isSaved = useCallback(
    (anilistId: number) => watchlist.some((item) => item.anilistId === anilistId),
    [watchlist]
  );

  const getTrackedEntry = useCallback(
    (anilistId: number) => watchlist.find((item) => item.anilistId === anilistId) ?? null,
    [watchlist]
  );

  const buildEntry = (anime: AnimeTitle | SavedTitle, status: WatchStatus): SavedTitle => ({
    anilistId: anime.anilistId,
    malId: anime.malId,
    title: anime.title,
    nativeTitle: anime.nativeTitle,
    poster: anime.poster,
    format: anime.format,
    year: anime.year,
    score: anime.score,
    episodes: anime.episodes,
    savedAt: Date.now(),
    status,
    userRating: 'userRating' in anime ? anime.userRating : null,
    episodesWatched:
      'episodesWatched' in anime
        ? anime.episodesWatched
        : status === 'completed'
          ? anime.episodes.total || anime.episodes.sub || 1
          : 0,
    genres: 'genres' in anime && Array.isArray(anime.genres) ? anime.genres : [],
    studios: 'studios' in anime && Array.isArray(anime.studios) ? anime.studios : [],
    durationMinutes: 'durationMinutes' in anime ? anime.durationMinutes : 24,
  });

  const toggleWatchlist = useCallback((anime: AnimeTitle | SavedTitle) => {
    setWatchlist((prev) => {
      const exists = prev.some((item) => item.anilistId === anime.anilistId);
      if (exists) {
        return prev.filter((item) => item.anilistId !== anime.anilistId);
      }
      return [buildEntry(anime, 'planned'), ...prev].slice(0, 200);
    });
  }, []);

  const setAnimeStatus = useCallback((anime: AnimeTitle | SavedTitle, status: WatchStatus) => {
    setWatchlist((prev) => {
      const existing = prev.find((item) => item.anilistId === anime.anilistId);
      if (existing) {
        return prev.map((item) =>
          item.anilistId === anime.anilistId
            ? {
                ...item,
                status,
                episodesWatched:
                  status === 'completed'
                    ? Math.max(item.episodesWatched, item.episodes.total || item.episodes.sub || 1)
                    : item.episodesWatched,
              }
            : item
        );
      }
      return [buildEntry(anime, status), ...prev].slice(0, 200);
    });
  }, []);

  const setAnimeRating = useCallback((anilistId: number, rating: number | null) => {
    setWatchlist((prev) =>
      prev.map((item) =>
        item.anilistId === anilistId ? { ...item, userRating: rating } : item
      )
    );
  }, []);

  const incrementWatchedEpisode = useCallback((anilistId: number) => {
    setWatchlist((prev) =>
      prev.map((item) => {
        if (item.anilistId !== anilistId) return item;
        const maxEp = item.episodes.total || item.episodes.sub || 9999;
        const nextEp = Math.min(maxEp, item.episodesWatched + 1);
        const autoComplete = maxEp < 9999 && nextEp >= maxEp;
        return {
          ...item,
          episodesWatched: nextEp,
          status: autoComplete ? 'completed' : item.status === 'planned' ? 'watching' : item.status,
        };
      })
    );
  }, []);

  const recordProgress = useCallback(
    (entry: {
      anilistId: number;
      title: string;
      poster: string | null;
      episode: number;
      totalEpisodes: number;
      lang: AudioLang;
      currentTime: number;
      duration: number;
    }) => {
      setHistory((prev) => {
        const next: WatchProgress = {
          ...entry,
          updatedAt: Date.now(),
        };
        const filtered = prev.filter((item) => item.anilistId !== entry.anilistId);
        return [next, ...filtered].slice(0, 40);
      });

      setWatchlist((prev) =>
        prev.map((item) => {
          if (item.anilistId !== entry.anilistId) return item;
          const nextEp = Math.max(item.episodesWatched, entry.episode);
          return {
            ...item,
            episodesWatched: nextEp,
            status: item.status === 'planned' ? 'watching' : item.status,
          };
        })
      );
    },
    []
  );

  const removeHistoryItem = useCallback((anilistId: number) => {
    setHistory((prev) => prev.filter((item) => item.anilistId !== anilistId));
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  const getProgressFor = useCallback(
    (anilistId: number) => history.find((item) => item.anilistId === anilistId) ?? null,
    [history]
  );

  const isFollowed = useCallback(
    (anilistId: number) => followed.some((f) => f.anilistId === anilistId),
    [followed]
  );

  const toggleFollow = useCallback(
    (item: {
      anilistId: number;
      title: string;
      poster: string | null;
      nextEpisode?: number;
      airingAt?: string;
    }) => {
      setFollowed((prev) => {
        const exists = prev.some((f) => f.anilistId === item.anilistId);
        if (exists) {
          return prev.filter((f) => f.anilistId !== item.anilistId);
        }
        return [{ ...item, followedAt: Date.now() }, ...prev].slice(0, 100);
      });
    },
    []
  );

  const createCollection = useCallback(
    (name: string, description: string, initialItems: CollectionItemRef[] = []) => {
      const cleanName = name.trim();
      if (!cleanName) return null;
      const created: AnimeCollection = {
        id: `col-${Date.now().toString(36)}`,
        name: cleanName,
        description: description.trim(),
        items: initialItems,
        createdAt: Date.now(),
      };
      setCollections((prev) => [created, ...prev]);
      return created;
    },
    []
  );

  const addToCollection = useCallback((collectionId: string, item: CollectionItemRef) => {
    setCollections((prev) =>
      prev.map((col) => {
        if (col.id !== collectionId) return col;
        if (col.items.some((i) => i.anilistId === item.anilistId)) return col;
        return { ...col, items: [item, ...col.items] };
      })
    );
  }, []);

  const removeFromCollection = useCallback((collectionId: string, anilistId: number) => {
    setCollections((prev) =>
      prev.map((col) =>
        col.id === collectionId
          ? { ...col, items: col.items.filter((i) => i.anilistId !== anilistId) }
          : col
      )
    );
  }, []);

  const deleteCollection = useCallback((collectionId: string) => {
    setCollections((prev) => prev.filter((col) => col.id !== collectionId));
  }, []);

  const updatePreferences = useCallback((patch: Partial<ViewerPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateSubtitleStyle = useCallback((patch: Partial<SubtitleStyle>) => {
    setPreferences((prev) => ({
      ...prev,
      subtitleStyle: { ...prev.subtitleStyle, ...patch },
    }));
  }, []);

  const getSkipRange = useCallback(
    (anilistId: number, episode: number): EpisodeSkipRange => {
      return (
        skipMap[`${anilistId}-${episode}`] ?? {
          introStart: 60,
          introEnd: 150,
          outroStart: 1290,
        }
      );
    },
    [skipMap]
  );

  const setSkipRange = useCallback(
    (anilistId: number, episode: number, range: EpisodeSkipRange) => {
      setSkipMap((prev) => ({
        ...prev,
        [`${anilistId}-${episode}`]: range,
      }));
    },
    []
  );

  const journeyStats = useMemo<JourneyStats>(() => {
    let completed = 0;
    let watching = 0;
    let planned = 0;
    let dropped = 0;
    let episodesWatched = 0;
    let minutesWatched = 0;
    const ratingList: number[] = [];
    const genreWeight = new Map<string, number>();

    for (const item of watchlist) {
      if (item.status === 'completed') completed++;
      else if (item.status === 'watching') watching++;
      else if (item.status === 'planned') planned++;
      else if (item.status === 'dropped') dropped++;

      const eps = Math.max(0, item.episodesWatched);
      episodesWatched += eps;
      minutesWatched += eps * (item.durationMinutes || 24);

      if (typeof item.userRating === 'number') {
        ratingList.push(item.userRating);
      }

      if (item.status !== 'dropped') {
        const boost =
          (item.status === 'completed' ? 3 : item.status === 'watching' ? 2 : 1) +
          (item.userRating && item.userRating >= 8 ? 2 : 0);
        for (const g of item.genres) {
          genreWeight.set(g, (genreWeight.get(g) ?? 0) + boost);
        }
      }
    }

    // Also include history episodes for titles not explicitly in watchlist
    for (const h of history) {
      if (!watchlist.some((w) => w.anilistId === h.anilistId)) {
        episodesWatched += Math.max(1, h.episode);
        minutesWatched += Math.max(1, h.episode) * 24;
      }
    }

    const topGenres = Array.from(genreWeight.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([g]) => g)
      .slice(0, 4);

    const avgRating =
      ratingList.length > 0
        ? ratingList.reduce((acc, v) => acc + v, 0) / ratingList.length
        : null;

    return {
      completed,
      watching,
      planned,
      dropped,
      followed: followed.length,
      totalTracked: watchlist.length,
      episodesWatched,
      hoursWatched: Math.round((minutesWatched / 60) * 10) / 10,
      avgRating,
      topGenres,
    };
  }, [watchlist, history, followed.length]);

  return {
    watchlist,
    history,
    followed,
    collections,
    preferences,
    journeyStats,
    isSaved,
    getTrackedEntry,
    toggleWatchlist,
    setAnimeStatus,
    setAnimeRating,
    incrementWatchedEpisode,
    recordProgress,
    removeHistoryItem,
    clearHistory,
    getProgressFor,
    isFollowed,
    toggleFollow,
    createCollection,
    addToCollection,
    removeFromCollection,
    deleteCollection,
    updatePreferences,
    updateSubtitleStyle,
    getSkipRange,
    setSkipRange,
  };
}
