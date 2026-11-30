import { useCallback, useEffect, useState } from 'react';
import type { AnimeTitle, AudioLang, SavedTitle, WatchProgress } from '../types/anipm';

const WATCHLIST_KEY = 'miru:watchlist:v1';
const PROGRESS_KEY = 'miru:progress:v1';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useLibrary() {
  const [watchlist, setWatchlist] = useState<SavedTitle[]>(() =>
    readJson<SavedTitle[]>(WATCHLIST_KEY, [])
  );
  const [history, setHistory] = useState<WatchProgress[]>(() =>
    readJson<WatchProgress[]>(PROGRESS_KEY, [])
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

  const isSaved = useCallback(
    (anilistId: number) => watchlist.some((item) => item.anilistId === anilistId),
    [watchlist]
  );

  const toggleWatchlist = useCallback((anime: AnimeTitle | SavedTitle) => {
    setWatchlist((prev) => {
      const exists = prev.some((item) => item.anilistId === anime.anilistId);
      if (exists) {
        return prev.filter((item) => item.anilistId !== anime.anilistId);
      }
      const entry: SavedTitle = {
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
      };
      return [entry, ...prev].slice(0, 120);
    });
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

  return {
    watchlist,
    history,
    isSaved,
    toggleWatchlist,
    recordProgress,
    removeHistoryItem,
    clearHistory,
    getProgressFor,
  };
}
