import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  Bookmark,
  BookmarkCheck,
  Compass,
  Filter,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  getTopAnime,
  getWeeklySchedule,
  lookupByIds,
  searchTitles,
  type TopRange,
} from '../services/anipmApi';
import type {
  AnimeTitle,
  AudioLang,
  LookupItem,
  ScheduleItem,
} from '../types/anipm';
import { formatScheduleTime } from '../utils/episodeIntelligence';
import { playDialTick, playStampThump } from '../utils/soundFx';
import { AnimePoster } from './AnimePoster';

interface SearchViewProps {
  preferredLang: AudioLang;
  timezoneMode: 'IST' | 'LOCAL';
  lowDataMode: boolean;
  topGenres: string[];
  isSaved: (anilistId: number) => boolean;
  isFollowed: (anilistId: number) => boolean;
  onToggleWatchlist: (anime: AnimeTitle) => void;
  onToggleFollow: (item: {
    anilistId: number;
    title: string;
    poster: string | null;
    nextEpisode?: number;
    airingAt?: string;
  }) => void;
  onWatch: (anilistId: number, episode?: number, lang?: AudioLang) => void;
}

type ExploreMode = 'browse' | 'genres' | 'lookup' | 'seasonal';

const FORMAT_OPTIONS = ['ALL', 'TV', 'MOVIE', 'ONA', 'OVA'] as const;

const GENRE_THEMES: Array<{
  genre: string;
  title: string;
  note: string;
  queryHint: string;
}> = [
  {
    genre: 'Action',
    title: 'Sakuga & High-Stakes Action',
    note: 'Kinetic fights, razor-sharp choreography, zero lull',
    queryHint: 'Jujutsu',
  },
  {
    genre: 'Fantasy',
    title: 'Atmospheric Fantasy & Journeys',
    note: 'Quiet roads, ancient magic, lyrical worldbuilding',
    queryHint: 'Frieren',
  },
  {
    genre: 'Drama',
    title: 'Character-First Drama',
    note: 'Slow burns, lived-in dialogue, unforgettable endings',
    queryHint: 'Vinland',
  },
  {
    genre: 'Mystery',
    title: 'Noir, Thrillers & Mind Games',
    note: 'Unreliable narrators and late-night tension',
    queryHint: 'Monster',
  },
  {
    genre: 'Sci-Fi',
    title: 'Cyberpunk & Space Opera',
    note: 'Neon alleys, jazz-scored bounty hunters, hard sci-fi',
    queryHint: 'Cowboy',
  },
  {
    genre: 'Slice of Life',
    title: 'Cozy & Healing Evenings',
    note: 'Low-stakes warmth after a long workday',
    queryHint: 'Mushishi',
  },
  {
    genre: 'Adventure',
    title: 'Grand Expeditions',
    note: 'Uncharted islands, sprawling arcs, found crews',
    queryHint: 'One Piece',
  },
  {
    genre: 'Comedy',
    title: 'Sharp Deadpan Comedy',
    note: 'Impeccable timing and absurd ensemble chemistry',
    queryHint: 'Gintama',
  },
  {
    genre: 'Sports',
    title: 'Sports & Pure Grit',
    note: 'Earned victories, rivals, and deafening match points',
    queryHint: 'Haikyu',
  },
  {
    genre: 'Romance',
    title: 'Sincere Romance',
    note: 'Quiet glances, bittersweet seasons, honest writing',
    queryHint: 'Kaguya',
  },
];

const SUGGESTED_QUERIES = [
  'Frieren',
  'One Piece',
  'Jujutsu Kaisen',
  'Solo Leveling',
  'Vinland Saga',
  'Cowboy Bebop',
  'Monster',
  'Dandadan',
];

export function SearchView({
  preferredLang,
  timezoneMode,
  lowDataMode,
  topGenres,
  isSaved,
  isFollowed,
  onToggleWatchlist,
  onToggleFollow,
  onWatch,
}: SearchViewProps) {
  const [mode, setMode] = useState<ExploreMode>('browse');

  // Browse / Search state
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<(typeof FORMAT_OPTIONS)[number]>('ALL');
  const [genreFilter, setGenreFilter] = useState<string>('ALL');
  const [sortRange, setSortRange] = useState<TopRange>('week');
  const [minScore, setMinScore] = useState<number>(0);

  const [catalogue, setCatalogue] = useState<AnimeTitle[]>([]);
  const [results, setResults] = useState<AnimeTitle[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Batch ID lookup state
  const [idSource, setIdSource] = useState<'anilist' | 'mal'>('anilist');
  const [idInput, setIdInput] = useState('154587, 21, 16498');
  const [lookupResults, setLookupResults] = useState<LookupItem[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Seasonal Radar state
  const [seasonalItems, setSeasonalItems] = useState<ScheduleItem[]>([]);
  const [seasonalLoading, setSeasonalLoading] = useState(false);
  const [seasonalError, setSeasonalError] = useState<string | null>(null);

  // Load baseline catalogue for instant filterable Explore when query is empty
  useEffect(() => {
    if (mode !== 'browse') return;
    if (query.trim().length >= 2) return;

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    getTopAnime(
      {
        range: sortRange,
        limit: 36,
        genre: genreFilter !== 'ALL' ? genreFilter : undefined,
        format: formatFilter !== 'ALL' ? formatFilter : undefined,
        adult: false,
      },
      controller.signal
    )
      .then((res) => {
        setCatalogue(res.data);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err.message || 'Unable to load catalogue.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [mode, sortRange, genreFilter, formatFilter, query]);

  // Debounced live title search
  useEffect(() => {
    if (mode !== 'browse') return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setTotal(0);
      setHasMore(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      searchTitles(trimmed, { page: 1, limit: 24, adult: false }, controller.signal)
        .then((res) => {
          setResults(res.data);
          setPage(1);
          setTotal(res.total);
          setHasMore(res.hasMore);
        })
        .catch((err) => {
          if (err.name !== 'AbortError') {
            setError(err.message || 'Search failed.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, mode]);

  // Load seasonal radar when tab is active
  useEffect(() => {
    if (mode !== 'seasonal' || seasonalItems.length > 0) return;
    const controller = new AbortController();
    setSeasonalLoading(true);
    setSeasonalError(null);

    getWeeklySchedule({ adult: false }, controller.signal)
      .then((res) => {
        // Deduplicate by anilistId keeping earliest upcoming episode
        const map = new Map<number, ScheduleItem>();
        const sorted = [...res.data].sort(
          (a, b) => new Date(a.airingAt).getTime() - new Date(b.airingAt).getTime()
        );
        for (const item of sorted) {
          if (!map.has(item.anilistId)) {
            map.set(item.anilistId, item);
          }
        }
        setSeasonalItems(Array.from(map.values()));
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setSeasonalError(err.message || 'Could not load seasonal schedule.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSeasonalLoading(false);
      });

    return () => controller.abort();
  }, [mode, seasonalItems.length]);

  const isSearching = query.trim().length >= 2;
  const activePool = isSearching ? results : catalogue;

  const availableGenres = useMemo(() => {
    const set = new Set<string>(GENRE_THEMES.map((g) => g.genre));
    for (const anime of activePool) {
      for (const g of anime.genres) set.add(g);
    }
    return ['ALL', ...Array.from(set).sort()];
  }, [activePool]);

  const filteredList = useMemo(() => {
    return activePool.filter((anime) => {
      if (formatFilter !== 'ALL' && (anime.format || '').toUpperCase() !== formatFilter) {
        return false;
      }
      if (
        genreFilter !== 'ALL' &&
        !anime.genres.some((g) => g.toLowerCase() === genreFilter.toLowerCase())
      ) {
        return false;
      }
      if (minScore > 0 && (anime.score ?? 0) < minScore) {
        return false;
      }
      return true;
    });
  }, [activePool, formatFilter, genreFilter, minScore]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await searchTitles(query, {
        page: nextPage,
        limit: 24,
        adult: false,
      });
      setResults((prev) => [...prev, ...res.data]);
      setPage(nextPage);
      setHasMore(res.hasMore);
    } catch {
      // preserve current list
    } finally {
      setLoadingMore(false);
    }
  };

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedIds = idInput
      .split(/[\s,]+/)
      .map((token) => Number(token.replace(/[^0-9]/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0);

    if (parsedIds.length === 0) {
      setLookupError('Enter one or more numeric AniList or MyAnimeList IDs.');
      return;
    }

    setLookupLoading(true);
    setLookupError(null);
    try {
      const items = await lookupByIds(
        idSource === 'anilist' ? { anilist: parsedIds } : { mal: parsedIds }
      );
      setLookupResults(items);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLookupLoading(false);
    }
  };

  const jumpToGenre = (genre: string) => {
    playDialTick(560);
    setQuery('');
    setGenreFilter(genre);
    setFormatFilter('ALL');
    setSortRange('all');
    setMode('browse');
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-10 sm:px-6 lg:px-10">
      {/* Editorial Explore Header */}
      <div className="flex flex-col gap-5 border-b-2 border-[#1C1B1A] pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-hand text-2xl text-[#E33529]">
            filters, genres, AniList/MAL IDs &amp; seasonal radar
          </p>
          <h1 className="mt-1 font-display text-5xl uppercase leading-none text-[#1C1B1A] sm:text-6xl">
            EXPLORE ANIME
          </h1>
        </div>

        <div
          role="group"
          aria-label="Explore sections"
          className="inline-flex flex-wrap items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1 self-start lg:self-auto"
        >
          {(
            [
              { id: 'browse', label: 'Search & Filters' },
              { id: 'genres', label: 'Genres & Themes' },
              { id: 'lookup', label: 'AniList / MAL ID' },
              { id: 'seasonal', label: 'Seasonal Radar' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                playDialTick(520);
                setMode(tab.id);
              }}
              className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === tab.id
                  ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                  : 'text-[#6B6862] hover:text-[#1C1B1A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* MODE 1: SEARCH & ADVANCED FILTERS */}
      {mode === 'browse' && (
        <div className="mt-8">
          {/* Oversized Editorial Search Bar */}
          <div className="relative max-w-3xl">
            <Search
              className="pointer-events-none absolute left-0 top-1/2 h-6 w-6 -translate-y-1/2 text-[#E33529]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="SEARCH ROMAJI, ENGLISH OR NATIVE…"
              aria-label="Search anime catalogue"
              className="h-16 w-full border-b-2 border-[#1C1B1A] bg-transparent pl-10 pr-10 font-display text-3xl uppercase text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529] focus:outline-none sm:text-4xl"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search query"
                className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-sm text-[#6B6862] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Advanced Filter Bar */}
          <div className="mt-6 flex flex-wrap items-center gap-3 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[#6B6862] mr-1">
              <Filter className="h-3.5 w-3.5 text-[#E33529]" />
              Filters
            </span>

            <label className="flex items-center gap-2 font-mono text-xs text-[#6B6862]">
              <span>Format</span>
              <select
                value={formatFilter}
                onChange={(e) =>
                  setFormatFilter(e.target.value as (typeof FORMAT_OPTIONS)[number])
                }
                className="h-8 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
              >
                {FORMAT_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f === 'ALL' ? 'All Formats' : f}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 font-mono text-xs text-[#6B6862]">
              <span>Genre</span>
              <select
                value={genreFilter}
                onChange={(e) => setGenreFilter(e.target.value)}
                className="h-8 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
              >
                {availableGenres.map((g) => (
                  <option key={g} value={g}>
                    {g === 'ALL' ? 'All Genres' : g}
                  </option>
                ))}
              </select>
            </label>

            {!isSearching && (
              <label className="flex items-center gap-2 font-mono text-xs text-[#6B6862]">
                <span>Chart</span>
                <select
                  value={sortRange}
                  onChange={(e) => setSortRange(e.target.value as TopRange)}
                  className="h-8 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
                >
                  <option value="today">Trending Today</option>
                  <option value="week">Top This Week</option>
                  <option value="month">Top This Month</option>
                  <option value="all">All-Time Classics</option>
                </select>
              </label>
            )}

            <label className="flex items-center gap-2 font-mono text-xs text-[#6B6862]">
              <span>Min Score</span>
              <select
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="h-8 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
              >
                <option value={0}>Any Score</option>
                <option value={7}>7.0+</option>
                <option value={8}>8.0+</option>
                <option value={8.5}>8.5+</option>
              </select>
            </label>

            {(formatFilter !== 'ALL' || genreFilter !== 'ALL' || minScore > 0 || query) && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setFormatFilter('ALL');
                  setGenreFilter('ALL');
                  setMinScore(0);
                }}
                className="ml-auto font-mono text-xs font-semibold uppercase text-[#E33529] hover:underline cursor-pointer"
              >
                Reset All
              </button>
            )}
          </div>

          {/* Quick Searches & Personal Taste Shortcuts */}
          {!isSearching && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {topGenres.length > 0 && (
                <button
                  type="button"
                  onClick={() => setGenreFilter(topGenres[0])}
                  className="inline-flex h-8 items-center gap-1.5 rounded-sm border-[1.5px] border-[#E33529] bg-[#E33529]/10 px-3 font-mono text-xs font-semibold text-[#E33529] hover:bg-[#E33529] hover:text-[#F3F3E9] cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  Your Top Genre: {topGenres[0]}
                </button>
              )}
              {SUGGESTED_QUERIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuery(q)}
                  className="h-8 rounded-sm border border-[#1C1B1A]/30 bg-[#FAF9F3] px-3 font-mono text-xs font-medium text-[#1C1B1A] transition-colors hover:border-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Results Grid */}
          {loading ? (
            <div className="mt-9 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 12 }).map((_, idx) => (
                <div key={idx} className="space-y-2.5">
                  <div className="aspect-[2/3] rounded-sm bg-[#E5E4D7] animate-pulse" />
                  <div className="h-4 w-4/5 bg-[#1C1B1A]/10 animate-pulse" />
                  <div className="h-3 w-3/5 bg-[#1C1B1A]/8 animate-pulse" />
                </div>
              ))}
            </div>
          ) : error ? (
            <p className="mt-8 font-mono text-sm font-semibold text-[#E33529]">{error}</p>
          ) : filteredList.length === 0 ? (
            <div className="mt-10 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-12 text-center">
              <p className="font-hand text-2xl text-[#E33529]">strict filters, empty shelf</p>
              <p className="mt-1 font-display text-3xl uppercase text-[#1C1B1A]">
                {isSearching
                  ? `No titles matched “${query.trim()}” with current filters`
                  : 'No titles match that filter combo'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setFormatFilter('ALL');
                  setGenreFilter('ALL');
                  setMinScore(0);
                }}
                className="mt-5 inline-flex h-10 items-center rounded-sm bg-[#1C1B1A] px-5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#E33529] cursor-pointer"
              >
                Clear Filters
              </button>
            </div>
          ) : (
            <div className="mt-8">
              <p className="mb-5 font-mono text-xs font-semibold text-[#6B6862] tabular-nums">
                {isSearching
                  ? `Showing ${filteredList.length} of ${total} matching works`
                  : `Browsing ${filteredList.length} live catalogue titles`}
                {genreFilter !== 'ALL' ? ` · ${genreFilter}` : ''}
                {formatFilter !== 'ALL' ? ` · ${formatFilter}` : ''}
                {minScore > 0 ? ` · ${minScore}+` : ''}
              </p>

              <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {filteredList.map((anime) => {
                  const saved = isSaved(anime.anilistId);
                  return (
                    <article key={anime.anilistId} className="group flex flex-col">
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => onWatch(anime.anilistId, 1, preferredLang)}
                          data-cursor="WATCH ▶"
                          className="block w-full text-left cursor-pointer"
                        >
                          <div
                            className={`relative aspect-[2/3] overflow-hidden rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1.5 ${
                              lowDataMode ? '' : 'poster-card-lift'
                            }`}
                          >
                            <div className="h-full w-full overflow-hidden">
                              <AnimePoster
                                src={anime.poster}
                                title={anime.title}
                                className="h-full w-full"
                                imgClassName={
                                  lowDataMode
                                    ? ''
                                    : 'transition-transform duration-300 group-hover:scale-[1.04]'
                                }
                              />
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            playStampThump();
                            onToggleWatchlist(anime);
                          }}
                          aria-label={
                            saved
                              ? `Remove ${anime.title} from My Anime`
                              : `Track ${anime.title} in My Anime`
                          }
                          className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#1C1B1A] bg-[#F3F3E9]/95 text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                        >
                          {saved ? (
                            <BookmarkCheck className="h-3.5 w-3.5 text-[#E33529]" />
                          ) : (
                            <Bookmark className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onWatch(anime.anilistId, 1, preferredLang)}
                        className="mt-3 text-left cursor-pointer"
                      >
                        <h2 className="text-sm font-semibold text-[#1C1B1A] line-clamp-1 group-hover:text-[#E33529] transition-colors">
                          {anime.title}
                        </h2>
                        <p className="mt-0.5 font-mono text-[11px] text-[#6B6862] tabular-nums truncate">
                          {[
                            anime.format,
                            anime.year,
                            anime.score ? anime.score.toFixed(1) : null,
                            anime.episodes.sub > 0 ? `${anime.episodes.sub} ep` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </button>
                    </article>
                  );
                })}
              </div>

              {isSearching && hasMore && (
                <div className="mt-10 flex justify-center">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="poster-card-lift inline-flex h-11 items-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-7 font-mono text-xs font-semibold uppercase text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] disabled:opacity-50 cursor-pointer"
                  >
                    {loadingMore ? 'Loading more…' : 'Load more results'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODE 2: GENRE & THEME DISCOVERY */}
      {mode === 'genres' && (
        <div className="mt-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-hand text-xl text-[#E33529]">
                pick a mood or thematic lane — zero endless scrolling
              </p>
              <h2 className="mt-1 font-display text-3xl uppercase text-[#1C1B1A]">
                GENRE &amp; THEME SHELVES
              </h2>
            </div>
            {topGenres.length > 0 && (
              <p className="font-mono text-xs text-[#6B6862]">
                Based on your list: <span className="font-semibold text-[#1C1B1A]">{topGenres.join(' · ')}</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {GENRE_THEMES.map((shelf, idx) => {
              const isFavorite = topGenres.some(
                (g) => g.toLowerCase() === shelf.genre.toLowerCase()
              );
              return (
                <button
                  key={shelf.genre}
                  type="button"
                  onClick={() => jumpToGenre(shelf.genre)}
                  className="poster-card-lift group flex flex-col justify-between rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-6 text-left cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-semibold uppercase text-[#6B6862]">
                      <span>
                        {String(idx + 1).padStart(2, '0')} / {shelf.genre}
                      </span>
                      {isFavorite && (
                        <span className="text-[#E33529]">Matches your taste</span>
                      )}
                    </div>
                    <h3 className="mt-2 font-display text-3xl uppercase leading-tight text-[#1C1B1A] group-hover:text-[#E33529] transition-colors">
                      {shelf.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#45433E]">
                      {shelf.note}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#1C1B1A]/15 pt-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A]">
                    <span>Open {shelf.genre} shelf</span>
                    <ArrowRight className="h-4 w-4 text-[#E33529] transition-transform group-hover:translate-x-1" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* MODE 3: ANILIST / MAL ID LOOKUP */}
      {mode === 'lookup' && (
        <div className="mt-8 max-w-4xl">
          <form
            onSubmit={handleLookupSubmit}
            className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-6 shadow-[6px_6px_0_0_#1C1B1A]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="lookup-ids" className="text-sm font-semibold text-[#1C1B1A]">
                Jump directly via AniList or MyAnimeList IDs (up to 50 at once)
              </label>

              <div
                role="group"
                aria-label="ID database"
                className="inline-flex items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] p-1"
              >
                <button
                  type="button"
                  onClick={() => {
                    setIdSource('anilist');
                    setIdInput('154587, 21, 16498');
                  }}
                  className={`h-7 rounded-sm px-2.5 font-mono text-xs font-semibold cursor-pointer ${
                    idSource === 'anilist'
                      ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                      : 'text-[#6B6862] hover:text-[#1C1B1A]'
                  }`}
                >
                  AniList IDs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIdSource('mal');
                    setIdInput('52991, 21, 16498');
                  }}
                  className={`h-7 rounded-sm px-2.5 font-mono text-xs font-semibold cursor-pointer ${
                    idSource === 'mal'
                      ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                      : 'text-[#6B6862] hover:text-[#1C1B1A]'
                  }`}
                >
                  MyAnimeList IDs
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                id="lookup-ids"
                type="text"
                value={idInput}
                onChange={(e) => setIdInput(e.target.value)}
                placeholder="e.g. 154587, 21, 16498"
                className="h-11 flex-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3.5 font-mono text-sm text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529] focus:outline-none"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-sm bg-[#E33529] px-5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {lookupLoading ? 'Resolving…' : 'Resolve IDs'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {lookupError && (
              <p className="mt-3 font-mono text-xs font-semibold text-[#E33529]">
                {lookupError}
              </p>
            )}
          </form>

          {lookupResults.length > 0 && (
            <div className="mt-7 overflow-x-auto rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3]">
              <table className="w-full text-left text-sm">
                <thead className="border-b-[1.5px] border-[#1C1B1A] bg-[#1C1B1A] font-mono text-xs uppercase text-[#F3F3E9]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Title</th>
                    <th className="px-4 py-3 font-semibold">AniList</th>
                    <th className="px-4 py-3 font-semibold">MAL</th>
                    <th className="px-4 py-3 font-semibold">Sub / Dub</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C1B1A]/15">
                  {lookupResults.map((row, i) => {
                    const available = Boolean(row.anilistId && row.embed);
                    return (
                      <tr
                        key={`${row.anilistId ?? row.malId ?? i}`}
                        className="hover:bg-[#F3F3E9]"
                      >
                        <td className="px-4 py-3.5 font-display text-lg uppercase text-[#1C1B1A]">
                          {row.title ||
                            (available ? `Anime #${row.anilistId}` : 'Not indexed')}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[#6B6862] tabular-nums">
                          {row.anilistId ?? '—'}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[#6B6862] tabular-nums">
                          {row.malId ?? '—'}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[#1C1B1A] tabular-nums">
                          {row.episodes
                            ? `${row.episodes.sub} / ${row.episodes.dub}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {available && row.anilistId ? (
                            <button
                              type="button"
                              onClick={() => onWatch(row.anilistId!, 1, preferredLang)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#E33529] px-3 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              Watch
                            </button>
                          ) : (
                            <span className="font-mono text-xs text-[#A09C92]">
                              Unavailable
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODE 4: SEASONAL RADAR */}
      {mode === 'seasonal' && (
        <div className="mt-8">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-hand text-xl text-[#E33529]">
                follow airing seasonal shows &amp; get local release reminders
              </p>
              <h2 className="mt-1 font-display text-3xl uppercase text-[#1C1B1A]">
                SEASONAL RADAR ({timezoneMode === 'IST' ? 'IST · INDIA' : 'LOCAL TIME'})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#6B6862]">
              <Compass className="h-3.5 w-3.5 text-[#E33529]" />
              {seasonalItems.length} active seasonal series
            </span>
          </div>

          {seasonalLoading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-28 rounded-sm border-[1.5px] border-[#1C1B1A]/20 bg-[#FAF9F3] animate-pulse"
                />
              ))}
            </div>
          ) : seasonalError ? (
            <p className="font-mono text-sm font-semibold text-[#E33529]">
              {seasonalError}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {seasonalItems.map((item) => {
                const followed = isFollowed(item.anilistId);
                const formatted = formatScheduleTime(item.airingAt, timezoneMode);
                return (
                  <article
                    key={item.anilistId}
                    className="flex items-center gap-4 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-3.5"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onWatch(item.anilistId, Math.max(1, item.episode), preferredLang)
                      }
                      className="shrink-0 cursor-pointer"
                    >
                      <AnimePoster
                        src={item.poster}
                        title={item.title}
                        className="h-24 w-16 border border-[#1C1B1A]/25"
                      />
                    </button>

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-display text-xl uppercase leading-tight text-[#1C1B1A]">
                        {item.title}
                      </h3>
                      <p className="mt-1 font-mono text-xs text-[#6B6862] tabular-nums">
                        Ep {item.episode} · {formatted.weekday} {formatted.time}{' '}
                        {formatted.zoneLabel}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            playStampThump();
                            onToggleFollow({
                              anilistId: item.anilistId,
                              title: item.title,
                              poster: item.poster,
                              nextEpisode: item.episode,
                              airingAt: item.airingAt,
                            });
                          }}
                          className={`inline-flex h-8 items-center gap-1.5 rounded-sm border-[1.5px] px-2.5 font-mono text-[11px] font-semibold uppercase cursor-pointer ${
                            followed
                              ? 'border-[#E33529] bg-[#E33529] text-[#F3F3E9]'
                              : 'border-[#1C1B1A] bg-[#F3F3E9] text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9]'
                          }`}
                        >
                          {followed ? (
                            <>
                              <BellRing className="h-3 w-3" />
                              Following
                            </>
                          ) : (
                            <>
                              <Bell className="h-3 w-3" />
                              Follow
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onWatch(item.anilistId, Math.max(1, item.episode), preferredLang)
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-sm bg-[#1C1B1A] px-2.5 font-mono text-[11px] font-semibold uppercase text-[#F3F3E9] hover:bg-[#E33529] cursor-pointer"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Watch
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
