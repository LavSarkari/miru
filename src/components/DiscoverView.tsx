import { useEffect, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
} from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  Play,
  RotateCcw,
  Sparkles,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  formatClock,
  formatCompactNumber,
  formatRelativeTime,
  formatRuntime,
  getRecentEpisodes,
  getTopAnime,
  type TopRange,
} from '../services/anipmApi';
import type {
  AnimeTitle,
  AudioLang,
  JourneyStats,
  RecentEpisodeItem,
  SavedTitle,
  WatchProgress,
} from '../types/anipm';
import { playDialTick, playStampThump } from '../utils/soundFx';
import { AnimePoster } from './AnimePoster';
import { PolaroidDeck } from './PolaroidDeck';
import { MoodPlayground } from './MoodPlayground';

interface DiscoverViewProps {
  watchlist: SavedTitle[];
  history: WatchProgress[];
  journeyStats: JourneyStats;
  lowDataMode: boolean;
  preferredLang: AudioLang;
  isSaved: (anilistId: number) => boolean;
  onToggleWatchlist: (anime: AnimeTitle) => void;
  onToggleLowData: () => void;
  onWatch: (anilistId: number, episode?: number, lang?: AudioLang, start?: number) => void;
  onFeaturedLoaded?: (featured: AnimeTitle) => void;
  onOpenMyAnime?: () => void;
  onOpenSchedule?: () => void;
  onOpenStudio?: () => void;
}

const RANGES: Array<{ id: TopRange; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'all', label: 'All Time' },
];

const FORMATS = ['All', 'TV', 'MOVIE', 'OVA', 'ONA'];

const GENRES = [
  'All',
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Mystery',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Supernatural',
  'Thriller',
];

const KINETIC_WORDS = ['ANIME', 'STORIES', 'CONTINUITY', 'SIGNAL'];

const FAQS = [
  {
    q: 'How does Smart Source Recovery work?',
    a: 'When you open an episode, Miru starts the active stream. If playback fails or the preview frame is sandboxed, Miru detects it, switches to the next live source, and notifies you clearly—preserving exact seek position where two-way SDK sync is supported and carrying your episode and language across failover hosts.',
  },
  {
    q: 'How does Miru personalize recommendations?',
    a: 'As you mark titles as Watching, Completed, or give them a 1–10 personal rating in My Anime, Miru weighs your favorite genres and studios to surface fresh picks while filtering out shows you have already finished or dropped.',
  },
  {
    q: 'Is Miru built for India-first schedules and low bandwidth?',
    a: 'Yes. The Release Schedule defaults to IST (Asia/Kolkata) with one-click switching to your local timezone, audio preferences are freely configurable across Japanese Sub, English Dub, and Hindi (via VidNest), and Low-Data Mode trims heavy previews and animations.',
  },
  {
    q: 'Can I embed these anime players on my own website?',
    a: 'Yes! Open Embed Studio to configure starting timestamps, colors, subtitles, and audio tracks, fire live postMessage commands, and copy ready-to-paste iframe or JS SDK snippets.',
  },
];

export function DiscoverView({
  watchlist,
  history,
  journeyStats,
  lowDataMode,
  preferredLang,
  isSaved,
  onToggleWatchlist,
  onToggleLowData,
  onWatch,
  onFeaturedLoaded,
  onOpenMyAnime,
  onOpenSchedule,
  onOpenStudio,
}: DiscoverViewProps) {
  const [spotlight, setSpotlight] = useState<AnimeTitle[]>([]);
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [spotlightLoading, setSpotlightLoading] = useState(true);
  const [spotlightError, setSpotlightError] = useState<string | null>(null);

  const [wordIndex, setWordIndex] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [stampBurst, setStampBurst] = useState(0);

  // Smart Personalized Recommendations driven by journeyStats.topGenres
  const [recs, setRecs] = useState<AnimeTitle[]>([]);
  const [recsLoading, setRecsLoading] = useState(true);
  const primaryTasteGenre = journeyStats.topGenres[0] ?? 'Fantasy';
  const hasPersonalTaste = journeyStats.topGenres.length > 0;

  const [range, setRange] = useState<TopRange>('week');
  const [format, setFormat] = useState<string>('All');
  const [genre, setGenre] = useState<string>('All');
  const [topItems, setTopItems] = useState<AnimeTitle[]>([]);
  const [topLoading, setTopLoading] = useState(true);
  const [topError, setTopError] = useState<string | null>(null);

  const [recentItems, setRecentItems] = useState<RecentEpisodeItem[]>([]);
  const [recentPage, setRecentPage] = useState(1);
  const [recentHasMore, setRecentHasMore] = useState(false);
  const [recentLoading, setRecentLoading] = useState(true);
  const [recentLoadingMore, setRecentLoadingMore] = useState(false);
  const [recentError, setRecentError] = useState<string | null>(null);

  // Spring-tracked B-Roll floating Polaroid preview on Latest Releases rows
  const [hoveredRelease, setHoveredRelease] = useState<RecentEpisodeItem | null>(null);
  const previewRawX = useMotionValue(0);
  const previewRawY = useMotionValue(0);
  const previewX = useSpring(previewRawX, { stiffness: 320, damping: 28 });
  const previewY = useSpring(previewRawY, { stiffness: 320, damping: 28 });

  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    if (lowDataMode) return;
    const id = window.setInterval(() => {
      setWordIndex((prev) => (prev + 1) % KINETIC_WORDS.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, [lowDataMode]);

  useEffect(() => {
    const controller = new AbortController();
    setSpotlightLoading(true);
    setSpotlightError(null);

    getTopAnime({ range: 'week', limit: 6, adult: false }, controller.signal)
      .then((res) => {
        setSpotlight(res.data);
        if (res.data[0]) {
          onFeaturedLoaded?.(res.data[0]);
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setSpotlightError(err.message || 'Unable to load featured catalogue.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSpotlightLoading(false);
      });

    return () => controller.abort();
  }, [retryToken, onFeaturedLoaded]);

  // Fetch personalized recommendations based on top liked/completed genre
  useEffect(() => {
    const controller = new AbortController();
    setRecsLoading(true);

    getTopAnime(
      { range: 'all', genre: primaryTasteGenre, limit: 12, adult: false },
      controller.signal
    )
      .then((res) => {
        const excluded = new Set(
          watchlist
            .filter((w) => w.status === 'completed' || w.status === 'dropped')
            .map((w) => w.anilistId)
        );
        const filtered = res.data.filter((item) => !excluded.has(item.anilistId));
        setRecs(filtered.slice(0, 6));
      })
      .catch(() => {
        setRecs([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRecsLoading(false);
      });

    return () => controller.abort();
  }, [primaryTasteGenre, watchlist]);

  useEffect(() => {
    const controller = new AbortController();
    setTopLoading(true);
    setTopError(null);

    getTopAnime(
      { range, format, genre, limit: 15, adult: false },
      controller.signal
    )
      .then((res) => {
        setTopItems(res.data);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setTopError(err.message || 'Unable to load top charts.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTopLoading(false);
      });

    return () => controller.abort();
  }, [range, format, genre, retryToken]);

  useEffect(() => {
    const controller = new AbortController();
    setRecentLoading(true);
    setRecentError(null);

    getRecentEpisodes({ page: 1, limit: 12, adult: false }, controller.signal)
      .then((res) => {
        setRecentItems(res.data);
        setRecentPage(1);
        setRecentHasMore(res.hasMore);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setRecentError(err.message || 'Unable to load recent episodes.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRecentLoading(false);
      });

    return () => controller.abort();
  }, [retryToken]);

  const handleLoadMoreRecent = async () => {
    if (recentLoadingMore || !recentHasMore) return;
    setRecentLoadingMore(true);
    try {
      const nextPage = recentPage + 1;
      const res = await getRecentEpisodes({
        page: nextPage,
        limit: 12,
        adult: false,
      });
      setRecentItems((prev) => [...prev, ...res.data]);
      setRecentPage(nextPage);
      setRecentHasMore(res.hasMore);
    } catch {
      // keep existing items intact
    } finally {
      setRecentLoadingMore(false);
    }
  };

  const hero = spotlight[spotlightIndex] ?? null;
  const heroSaved = hero ? isSaved(hero.anilistId) : false;

  const stepSpotlight = (delta: number) => {
    if (spotlight.length === 0) return;
    setSpotlightIndex((prev) => (prev + delta + spotlight.length) % spotlight.length);
  };

  const handleHeroSave = (anime: AnimeTitle) => {
    const wasSaved = isSaved(anime.anilistId);
    onToggleWatchlist(anime);
    playStampThump();
    if (!wasSaved) {
      setStampBurst((n) => n + 1);
    }
  };

  const handleLedgerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lowDataMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    previewRawX.set(e.clientX - rect.left + 26);
    previewRawY.set(e.clientY - rect.top - 110);
  };

  const leadTrio = topItems.slice(0, 3);
  const galleryRest = topItems.slice(3);

  return (
    <div className="pb-24">
      {/* 1. Central Promise Hero + Physics-Draggable Polaroid Deck */}
      <section
        aria-label="Miru home spotlight"
        className="border-b-2 border-[#1C1B1A] bg-[#F3F3E9]"
      >
        <div className="mx-auto max-w-[1440px] px-4 pt-10 pb-12 sm:px-6 lg:px-10 lg:pt-14 lg:pb-16">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
            {/* Left: Brand Promise Statement + Featured Screening */}
            <div className="lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex flex-col">
                  <span className="font-hand text-2xl leading-none text-[#E33529]">
                    miru — designed around the viewer
                  </span>
                  <svg
                    viewBox="0 0 240 12"
                    fill="none"
                    aria-hidden="true"
                    className="mt-1 h-2.5 w-48 text-[#E33529]"
                  >
                    <motion.path
                      d="M2 8.5C58 2.5 142 2 238 7.5"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      initial={lowDataMode ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </svg>
                </div>

                {/* Lightweight Low-Data Mode toggle */}
                <button
                  type="button"
                  onClick={() => {
                    playDialTick(560);
                    onToggleLowData();
                  }}
                  aria-pressed={lowDataMode}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-sm border-[1.5px] px-2.5 font-mono text-[11px] font-semibold uppercase transition-colors cursor-pointer whitespace-nowrap ${
                    lowDataMode
                      ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]'
                      : 'border-[#1C1B1A]/30 bg-[#FAF9F3] text-[#6B6862] hover:border-[#1C1B1A] hover:text-[#1C1B1A]'
                  }`}
                >
                  {lowDataMode ? (
                    <>
                      <WifiOff className="h-3 w-3 text-[#E33529]" />
                      Low-Data Active
                    </>
                  ) : (
                    <>
                      <Wifi className="h-3 w-3" />
                      Low-Data Mode
                    </>
                  )}
                </button>
              </div>

              <h1 className="mt-4 font-display text-5xl uppercase leading-[0.94] tracking-tight text-[#1C1B1A] sm:text-7xl xl:text-[5rem]">
                LESS SEARCHING.
                <br />
                LESS BUFFERING.
                <br />
                MORE{' '}
                <span className="inline-flex items-baseline text-[#E33529]">
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={KINETIC_WORDS[wordIndex]}
                      initial={lowDataMode ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -12 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="inline-block"
                    >
                      {KINETIC_WORDS[wordIndex]}
                    </motion.span>
                  </AnimatePresence>
                  <span className="hero-caret" aria-hidden="true" />
                </span>
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#45433E] sm:text-[15px]">
                A streamlined anime discovery and viewing experience with automatic source recovery, IST airing alerts, and universal watch continuity.
              </p>

              {/* Active Featured Title Editorial Callout */}
              {spotlightLoading ? (
                <div className="mt-7 space-y-3 max-w-xl">
                  <div className="h-5 w-44 rounded-sm bg-[#1C1B1A]/10 animate-pulse" />
                  <div className="h-9 w-4/5 rounded-sm bg-[#1C1B1A]/12 animate-pulse" />
                  <div className="h-14 w-full rounded-sm bg-[#1C1B1A]/8 animate-pulse" />
                </div>
              ) : spotlightError || !hero ? (
                <div className="mt-7 max-w-lg rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-6">
                  <p className="font-display text-xl uppercase text-[#1C1B1A]">
                    Could not load featured titles
                  </p>
                  <p className="mt-1.5 text-sm text-[#6B6862]">
                    {spotlightError || 'No titles were returned by the catalogue APIs.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setRetryToken((t) => t + 1)}
                    className="mt-4 inline-flex h-10 items-center gap-2 rounded-sm bg-[#E33529] px-4 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry Feed
                  </button>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={hero.anilistId}
                    initial={lowDataMode ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="mt-7 max-w-xl border-t-[1.5px] border-[#1C1B1A]/20 pt-5"
                  >
                    <p className="font-mono text-xs font-medium text-[#6B6862] tabular-nums">
                      Spotlight {String(spotlightIndex + 1).padStart(2, '0')} /{' '}
                      {String(spotlight.length).padStart(2, '0')} ·{' '}
                      {[
                        hero.format,
                        hero.year,
                        hero.score ? `Score ${hero.score.toFixed(1)}` : null,
                        hero.episodes.sub > 0 ? `${hero.episodes.sub} Sub` : null,
                        hero.episodes.dub > 0 ? `${hero.episodes.dub} Dub` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>

                    <h2 className="mt-1.5 font-display text-3xl uppercase leading-[1.02] text-[#1C1B1A] text-balance sm:text-4xl">
                      {hero.title}
                    </h2>

                    {hero.synopsis && (
                      <p className="mt-2.5 text-[15px] leading-[1.65] text-[#45433E] line-clamp-2">
                        {hero.synopsis}
                      </p>
                    )}

                    {hero.genres.length > 0 && (
                      <p className="mt-2 font-mono text-xs text-[#6B6862]">
                        {hero.genres.slice(0, 5).join(' · ')}
                        {hero.views != null ? ` · ${formatCompactNumber(hero.views)} weekly plays` : ''}
                      </p>
                    )}

                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => onWatch(hero.anilistId, 1, preferredLang)}
                        data-cursor="SCREEN EP 01"
                        className="poster-card-lift inline-flex h-12 items-center gap-2.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#E33529] px-6 font-mono text-xs font-semibold uppercase tracking-wide text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        Watch Episode 01
                      </motion.button>

                      <div className="relative">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.92 }}
                          onClick={() => handleHeroSave(hero)}
                          className="inline-flex h-12 items-center gap-2 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {heroSaved ? (
                            <>
                              <BookmarkCheck className="h-4 w-4 text-[#E33529]" />
                              Tracked
                            </>
                          ) : (
                            <>
                              <Bookmark className="h-4 w-4" />
                              Track Anime
                            </>
                          )}
                        </motion.button>

                        <AnimatePresence>
                          {stampBurst > 0 && heroSaved && (
                            <motion.span
                              key={stampBurst}
                              initial={{ opacity: 0, scale: 1.8, y: -4, rotate: -14 }}
                              animate={{ opacity: [0, 1, 1, 0], scale: [1.7, 0.95, 1, 1.05], y: -26 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
                              aria-hidden="true"
                              className="pointer-events-none absolute -right-3 -top-3 rounded-sm border-2 border-[#E33529] bg-[#FAF9F3] px-2 py-0.5 font-display text-xs uppercase text-[#E33529] shadow-[2px_2px_0_0_#1C1B1A]"
                            >
                              TRACKED!
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              )}
            </div>

            {/* Right: Physics-Draggable Polaroid Throw Deck (or Lightweight Plate in Low-Data Mode) */}
            <div className="flex flex-col items-center lg:col-span-5 lg:items-end">
              {spotlightLoading ? (
                <div className="h-[430px] w-72 rounded-sm border-[1.5px] border-[#1C1B1A]/20 bg-[#FAF9F3] p-3 animate-pulse sm:w-80" />
              ) : hero ? (
                lowDataMode ? (
                  <button
                    type="button"
                    onClick={() => onWatch(hero.anilistId, 1, preferredLang)}
                    className="w-72 rounded-sm border-2 border-[#1C1B1A] bg-[#FAF9F3] p-4 text-left shadow-[6px_6px_0_0_#1C1B1A] cursor-pointer"
                  >
                    <p className="font-mono text-[11px] uppercase text-[#E33529]">
                      Low-Data Plate · #{String(spotlightIndex + 1).padStart(2, '0')}
                    </p>
                    <p className="mt-2 font-display text-3xl uppercase leading-none text-[#1C1B1A]">
                      {hero.title}
                    </p>
                    <p className="mt-3 font-mono text-xs text-[#6B6862]">
                      {[hero.format, hero.year, hero.score ? `${hero.score.toFixed(1)} ★` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <p className="mt-4 font-mono text-xs font-semibold uppercase text-[#E33529]">
                      Press to stream →
                    </p>
                  </button>
                ) : (
                  <PolaroidDeck
                    items={spotlight}
                    activeIndex={spotlightIndex}
                    onStep={stepSpotlight}
                    onSelectIndex={setSpotlightIndex}
                    onWatch={(anime) => onWatch(anime.anilistId, 1, preferredLang)}
                  />
                )
              ) : null}
            </div>
          </div>

          {/* 4-Column Full-Width Anime Journey Pulse OR Miru Core Pillars */}
          {journeyStats.totalTracked > 0 || journeyStats.followed > 0 ? (
            <div className="mt-12 grid grid-cols-2 gap-4 border-t-[1.5px] border-[#1C1B1A]/20 pt-7 sm:grid-cols-5">
              {[
                { label: 'Completed', value: journeyStats.completed, accent: true },
                { label: 'Watching', value: journeyStats.watching, accent: false },
                { label: 'Planned', value: journeyStats.planned, accent: false },
                { label: 'Followed Drops', value: journeyStats.followed, accent: false },
                { label: 'Hours Watched', value: `${journeyStats.hoursWatched}h`, accent: false },
              ].map((stat) => (
                <button
                  key={stat.label}
                  type="button"
                  onClick={onOpenMyAnime}
                  className="group rounded-sm border-[1.5px] border-[#1C1B1A]/20 bg-[#FAF9F3] px-4 py-3 text-left transition-colors hover:border-[#1C1B1A] cursor-pointer"
                >
                  <p className="font-mono text-[11px] uppercase text-[#6B6862]">
                    {stat.label}
                  </p>
                  <p
                    className={`mt-1 font-display text-3xl leading-none tabular-nums ${
                      stat.accent ? 'text-[#E33529]' : 'text-[#1C1B1A]'
                    }`}
                  >
                    {stat.value}
                  </p>
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-12 grid grid-cols-2 gap-6 border-t-[1.5px] border-[#1C1B1A]/20 pt-7 lg:grid-cols-4">
              <div>
                <p className="font-mono text-xs text-[#E33529] tabular-nums">01.</p>
                <p className="mt-1 font-display text-xl uppercase text-[#1C1B1A]">
                  Smart Source Recovery
                </p>
                <p className="mt-0.5 text-xs text-[#6B6862]">
                  Auto-detects playback failures &amp; recovers across 5 hosts
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSchedule}
                className="text-left group cursor-pointer"
              >
                <p className="font-mono text-xs text-[#E33529] tabular-nums">02.</p>
                <p className="mt-1 font-display text-xl uppercase text-[#1C1B1A] group-hover:text-[#E33529] transition-colors">
                  India-First IST Schedule
                </p>
                <p className="mt-0.5 text-xs text-[#6B6862]">
                  Asia/Kolkata release times + Sub, Dub &amp; Hindi options
                </p>
              </button>
              <button
                type="button"
                onClick={onOpenMyAnime}
                className="text-left group cursor-pointer"
              >
                <p className="font-mono text-xs text-[#E33529] tabular-nums">03.</p>
                <p className="mt-1 font-display text-xl uppercase text-[#1C1B1A] group-hover:text-[#E33529] transition-colors">
                  Anime Journey Tracking
                </p>
                <p className="mt-0.5 text-xs text-[#6B6862]">
                  Watching, Completed, Planned, ratings &amp; shareable lists
                </p>
              </button>
              <div>
                <p className="font-mono text-xs text-[#E33529] tabular-nums">04.</p>
                <p className="mt-1 font-display text-xl uppercase text-[#1C1B1A]">
                  Viewer-First Controls
                </p>
                <p className="mt-0.5 text-xs text-[#6B6862]">
                  Spoiler Guard, Episode Intelligence, Skip OP/ED &amp; Low-Data
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-[1440px] px-4 pt-14 sm:px-6 lg:px-10">
        {/* 2. Continue Watching Shelf */}
        {history.length > 0 && (
          <section aria-labelledby="continue-heading" className="mb-16">
            <div className="mb-5 flex items-baseline justify-between gap-4">
              <div>
                <p className="font-hand text-xl text-[#E33529]">exact timestamp continuity</p>
                <h2
                  id="continue-heading"
                  className="font-display text-3xl uppercase leading-none text-[#1C1B1A] sm:text-4xl"
                >
                  CONTINUE WATCHING
                </h2>
              </div>
              <span className="font-mono text-xs text-[#6B6862] tabular-nums">
                {history.length} {history.length === 1 ? 'reel' : 'reels'} saved locally
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {history.slice(0, 4).map((item) => {
                const pct =
                  item.duration > 0
                    ? Math.min(100, Math.round((item.currentTime / item.duration) * 100))
                    : 0;
                return (
                  <button
                    key={item.anilistId}
                    type="button"
                    data-cursor="RESUME ↗"
                    onClick={() =>
                      onWatch(
                        item.anilistId,
                        item.episode,
                        item.lang,
                        Math.floor(item.currentTime)
                      )
                    }
                    className="poster-card-lift group flex items-center gap-4 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-3 text-left cursor-pointer"
                  >
                    {!lowDataMode && (
                      <AnimePoster
                        src={item.poster}
                        title={item.title}
                        className="h-20 w-14 shrink-0 border border-[#1C1B1A]/20"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-lg uppercase leading-tight text-[#1C1B1A]">
                        {item.title}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-[#6B6862] tabular-nums">
                        Ep {item.episode} · {item.lang.toUpperCase()}
                      </p>
                      <div className="mt-3 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden bg-[#1C1B1A]/12">
                          <div
                            className="h-full bg-[#E33529]"
                            style={{ width: `${Math.max(6, pct)}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] text-[#6B6862] tabular-nums">
                          {formatClock(item.currentTime)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 3. Smart Anime Discovery — Personalized Recommendations */}
        <section aria-labelledby="recs-heading" className="mb-20">
          <div className="mb-6 flex flex-col gap-2 border-b-2 border-[#1C1B1A] pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="inline-flex items-center gap-1.5 font-hand text-xl text-[#E33529]">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {hasPersonalTaste
                  ? `because you gravitate toward ${journeyStats.topGenres.slice(0, 2).join(' & ')}`
                  : 'smart discovery · track or rate a title to personalize'}
              </p>
              <h2
                id="recs-heading"
                className="mt-1 font-display text-4xl uppercase leading-none text-[#1C1B1A] sm:text-5xl"
              >
                PICKED FOR YOU
              </h2>
            </div>

            {onOpenMyAnime && (
              <button
                type="button"
                onClick={onOpenMyAnime}
                className="font-mono text-xs font-semibold uppercase text-[#1C1B1A] underline decoration-[#E33529] decoration-2 underline-offset-4 hover:text-[#E33529] cursor-pointer self-start sm:self-auto"
              >
                Tune taste in My Anime →
              </button>
            )}
          </div>

          {recsLoading ? (
            <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-[2/3] rounded-sm bg-[#E5E4D7] animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-6">
              {recs.map((anime) => {
                const tracked = isSaved(anime.anilistId);
                return (
                  <article key={anime.anilistId} className="group flex flex-col">
                    <div className="poster-card-lift relative aspect-[2/3] overflow-hidden rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1.5">
                      <button
                        type="button"
                        data-cursor="WATCH ↗"
                        onClick={() => onWatch(anime.anilistId, 1, preferredLang)}
                        className="block h-full w-full overflow-hidden text-left cursor-pointer"
                      >
                        {lowDataMode ? (
                          <div className="flex h-full w-full flex-col justify-between bg-[#1C1B1A] p-3 text-[#F3F3E9]">
                            <span className="font-mono text-[10px] uppercase text-[#E33529]">
                              {primaryTasteGenre}
                            </span>
                            <span className="font-display text-xl uppercase leading-tight line-clamp-4">
                              {anime.title}
                            </span>
                          </div>
                        ) : (
                          <AnimePoster
                            src={anime.poster}
                            title={anime.title}
                            className="h-full w-full"
                            imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          playStampThump();
                          onToggleWatchlist(anime);
                        }}
                        aria-label={tracked ? `Remove ${anime.title}` : `Plan to watch ${anime.title}`}
                        className={`absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#1C1B1A] transition-colors cursor-pointer ${
                          tracked
                            ? 'bg-[#E33529] text-[#F3F3E9]'
                            : 'bg-[#FAF9F3]/95 text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9]'
                        }`}
                      >
                        {tracked ? (
                          <BookmarkCheck className="h-3.5 w-3.5" />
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
                      <h3 className="text-sm font-semibold leading-snug text-[#1C1B1A] line-clamp-1 group-hover:text-[#E33529]">
                        {anime.title}
                      </h3>
                      <p className="mt-0.5 font-mono text-[11px] text-[#6B6862] tabular-nums truncate">
                        {[
                          anime.format,
                          anime.score ? `${anime.score.toFixed(1)} ★` : null,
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
          )}
        </section>

        {/* 4. Section 01: Trending & Popular */}
        <section aria-labelledby="charts-heading" className="mb-20">
          <div className="mb-8 flex flex-col gap-5 border-b-2 border-[#1C1B1A] pb-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="font-hand text-xl text-[#E33529]">
                01. trending &amp; popular right now
              </p>
              <h2
                id="charts-heading"
                className="mt-1 font-display text-4xl uppercase leading-none text-[#1C1B1A] sm:text-5xl"
              >
                MOST WATCHED
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div
                role="group"
                aria-label="Chart time range"
                className="inline-flex items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1"
              >
                {RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      playDialTick(560);
                      setRange(r.id);
                    }}
                    className={`relative h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      range === r.id
                        ? 'text-[#F3F3E9]'
                        : 'text-[#6B6862] hover:text-[#1C1B1A]'
                    }`}
                  >
                    {range === r.id && (
                      <motion.span
                        layoutId="miru-range-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                        className="absolute inset-0 rounded-sm bg-[#1C1B1A]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{r.label}</span>
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter by format"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                className="h-10 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
              >
                {FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f === 'All' ? 'All Formats' : f}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="h-10 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
              >
                {GENRES.map((g) => (
                  <option key={g} value={g}>
                    {g === 'All' ? 'All Genres' : g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {topLoading ? (
            <div className="space-y-8">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-48 rounded-sm border-[1.5px] border-[#1C1B1A]/15 bg-[#FAF9F3] animate-pulse"
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="space-y-2.5">
                    <div className="aspect-[2/3] rounded-sm bg-[#E5E4D7] animate-pulse" />
                    <div className="h-4 w-4/5 bg-[#1C1B1A]/10 animate-pulse" />
                    <div className="h-3 w-3/5 bg-[#1C1B1A]/8 animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          ) : topError ? (
            <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-8 text-center">
              <p className="text-sm text-[#45433E]">{topError}</p>
              <button
                type="button"
                onClick={() => setRetryToken((t) => t + 1)}
                className="mt-4 inline-flex h-10 items-center rounded-sm bg-[#E33529] px-5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
              >
                Try again
              </button>
            </div>
          ) : topItems.length === 0 ? (
            <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-12 text-center">
              <p className="font-display text-2xl uppercase text-[#1C1B1A]">
                No titles match these filters
              </p>
              <button
                type="button"
                onClick={() => {
                  setFormat('All');
                  setGenre('All');
                }}
                className="mt-4 inline-flex h-10 items-center rounded-sm bg-[#1C1B1A] px-5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#E33529] cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <>
              {/* Tier 1: Editorial Lead Trio (#01–#03) */}
              <div className="mb-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
                {leadTrio.map((anime, idx) => (
                  <button
                    key={anime.anilistId}
                    type="button"
                    data-cursor={`PLAY #${String(idx + 1).padStart(2, '0')} ↗`}
                    onClick={() => onWatch(anime.anilistId, 1, preferredLang)}
                    className="poster-card-lift group flex gap-4 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4 text-left cursor-pointer"
                  >
                    {!lowDataMode && (
                      <AnimePoster
                        src={anime.poster}
                        title={anime.title}
                        className="h-40 w-28 shrink-0 border border-[#1C1B1A]/20"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    )}
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-display text-3xl leading-none text-[#E33529] tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {idx === 0 ? (
                            <span className="font-hand text-base text-[#1C1B1A]">
                              crowd favourite!
                            </span>
                          ) : anime.score ? (
                            <span className="font-mono text-xs font-semibold text-[#6B6862] tabular-nums">
                              Score {anime.score.toFixed(1)}
                            </span>
                          ) : null}
                        </div>

                        <h3 className="mt-2 font-display text-xl uppercase leading-[1.08] text-[#1C1B1A] line-clamp-2 group-hover:text-[#E33529] transition-colors">
                          {anime.title}
                        </h3>

                        {anime.synopsis && (
                          <p className="mt-2 text-xs leading-relaxed text-[#6B6862] line-clamp-2">
                            {anime.synopsis}
                          </p>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-[#1C1B1A]/15 pt-2.5 font-mono text-[11px] text-[#6B6862] tabular-nums">
                        <span>
                          {[
                            anime.format,
                            anime.episodes.sub > 0 ? `${anime.episodes.sub} ep` : null,
                            anime.episodes.dub > 0 ? 'Dub' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 text-[#1C1B1A] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#E33529]" />
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Tier 2: Tactile Poster Photo Album (#04–#15) */}
              {galleryRest.length > 0 && (
                <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {galleryRest.map((anime, idx) => (
                    <article key={anime.anilistId} className="group flex flex-col">
                      <button
                        type="button"
                        data-cursor="WATCH ↗"
                        onClick={() => onWatch(anime.anilistId, 1, preferredLang)}
                        className="text-left focus-visible:outline-none cursor-pointer"
                      >
                        <div className="poster-card-lift relative aspect-[2/3] overflow-hidden rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1.5">
                          <div className="relative h-full w-full overflow-hidden">
                            {lowDataMode ? (
                              <div className="flex h-full w-full flex-col justify-between bg-[#1C1B1A] p-3 text-[#F3F3E9]">
                                <span className="font-mono text-[10px] text-[#E33529]">
                                  #{String(idx + 4).padStart(2, '0')}
                                </span>
                                <span className="font-display text-lg uppercase leading-tight line-clamp-4">
                                  {anime.title}
                                </span>
                              </div>
                            ) : (
                              <>
                                <AnimePoster
                                  src={anime.poster}
                                  title={anime.title}
                                  className="h-full w-full"
                                  imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                                />
                                <div
                                  className="absolute inset-0 bg-gradient-to-t from-[#1C1B1A]/85 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                                  aria-hidden="true"
                                />
                                <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase text-[#F3F3E9] opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                                  <Play className="h-3 w-3 fill-current text-[#E33529]" />
                                  Watch
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 flex items-baseline gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#E33529] tabular-nums shrink-0">
                            {String(idx + 4).padStart(2, '0')}
                          </span>
                          <h3 className="text-sm font-semibold leading-snug text-[#1C1B1A] line-clamp-1 group-hover:text-[#E33529] transition-colors">
                            {anime.title}
                          </h3>
                        </div>

                        <p className="mt-0.5 pl-6 font-mono text-[11px] text-[#6B6862] tabular-nums truncate">
                          {[
                            anime.format,
                            anime.score ? anime.score.toFixed(1) : null,
                            anime.episodes.sub > 0 ? `${anime.episodes.sub} ep` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>

        {/* 5. Interactive Mood Dial & Perforated Ticket Dispenser (hidden in Low-Data Mode for ultra-light browsing) */}
        {!lowDataMode && (
          <MoodPlayground
            onWatch={(id, ep) => onWatch(id, ep ?? 1, preferredLang)}
          />
        )}

        {/* 6. Section 02: Recently Released Ledger */}
        <section aria-labelledby="recent-heading" className="mb-20">
          <div className="mb-6 flex flex-col gap-2 border-b-2 border-[#1C1B1A] pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-hand text-xl text-[#E33529]">
                02. fresh off the broadcast wire
              </p>
              <h2
                id="recent-heading"
                className="mt-1 font-display text-4xl uppercase leading-none text-[#1C1B1A] sm:text-5xl"
              >
                RECENTLY RELEASED
              </h2>
            </div>
            <p className="font-mono text-xs text-[#6B6862]">
              {lowDataMode
                ? 'Lightweight text ledger active'
                : 'Hover any row for B-roll preview · Click to stream'}
            </p>
          </div>

          {recentLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-20 rounded-sm border border-[#1C1B1A]/15 bg-[#FAF9F3] animate-pulse"
                />
              ))}
            </div>
          ) : recentError ? (
            <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-8 text-center">
              <p className="text-sm text-[#6B6862]">{recentError}</p>
            </div>
          ) : (
            <div
              className="relative"
              onPointerMove={handleLedgerPointerMove}
              onPointerLeave={() => setHoveredRelease(null)}
            >
              {/* Floating Spring-Tracked B-Roll Polaroid Preview (desktop & standard mode only) */}
              <AnimatePresence>
                {!lowDataMode && hoveredRelease && hoveredRelease.poster && (
                  <motion.div
                    aria-hidden="true"
                    style={{ x: previewX, y: previewY }}
                    initial={{ opacity: 0, scale: 0.85, rotate: -6 }}
                    animate={{ opacity: 1, scale: 1, rotate: -3 }}
                    exit={{ opacity: 0, scale: 0.85, rotate: 4 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                    className="pointer-events-none absolute left-0 top-0 z-30 hidden w-44 rounded-sm border-2 border-[#1C1B1A] bg-[#FAF9F3] p-2 shadow-[6px_6px_0_0_#1C1B1A] lg:block"
                  >
                    <div className="aspect-[2/3] w-full overflow-hidden border border-[#1C1B1A]/20">
                      <img
                        src={hoveredRelease.poster}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <p className="mt-1.5 truncate text-center font-hand text-base text-[#1C1B1A]">
                      Ep {String(hoveredRelease.episode).padStart(2, '0')} · ready now
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-2">
                {recentItems.map((ep) => {
                  const audioLabel =
                    ep.sub && ep.dub ? 'Sub / Dub' : ep.dub ? 'Dub' : 'Sub';
                  return (
                    <button
                      key={`${ep.anilistId}-${ep.episode}-${ep.addedAt}`}
                      type="button"
                      onMouseEnter={() => !lowDataMode && setHoveredRelease(ep)}
                      onClick={() =>
                        onWatch(
                          ep.anilistId,
                          ep.episode,
                          preferredLang === 'hindi'
                            ? 'hindi'
                            : ep.sub
                              ? 'sub'
                              : 'dub'
                        )
                      }
                      className="group flex items-center gap-4 border-b border-[#1C1B1A]/15 py-4 px-2 -mx-2 text-left transition-colors duration-150 hover:bg-[#FAF9F3] cursor-pointer"
                    >
                      {!lowDataMode && (
                        <AnimePoster
                          src={ep.poster}
                          title={ep.title}
                          className="h-16 w-11 shrink-0 border border-[#1C1B1A]/25"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-display text-xl uppercase leading-tight text-[#1C1B1A] group-hover:text-[#E33529] transition-colors">
                          {ep.title}
                        </h3>
                        <p className="mt-1 font-mono text-xs text-[#6B6862] tabular-nums">
                          Ep {String(ep.episode).padStart(2, '0')}
                          {ep.episodeTitle ? ` — ${ep.episodeTitle}` : ''}
                        </p>
                      </div>

                      <div className="hidden text-right sm:block shrink-0">
                        <p className="font-mono text-xs font-semibold text-[#1C1B1A]">
                          {audioLabel}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-[#6B6862] tabular-nums">
                          {[formatRuntime(ep.runtimeSeconds), formatRelativeTime(ep.addedAt)]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>

                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] text-[#1C1B1A] transition-colors duration-150 group-hover:border-[#E33529] group-hover:bg-[#E33529] group-hover:text-[#F3F3E9]">
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </span>
                    </button>
                  );
                })}
              </div>

              {recentHasMore && (
                <div className="mt-10 flex justify-center">
                  <button
                    type="button"
                    onClick={handleLoadMoreRecent}
                    disabled={recentLoadingMore}
                    className="poster-card-lift inline-flex h-11 items-center justify-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-7 font-mono text-xs font-semibold uppercase text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] disabled:opacity-50 cursor-pointer"
                  >
                    {recentLoadingMore ? 'Loading more episodes…' : 'Load more releases'}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 7. Signature worksruthi "FAQs | before you ask" Spring Accordion */}
        <section aria-labelledby="faq-heading">
          <div className="grid grid-cols-1 gap-10 border-t-2 border-[#1C1B1A] pt-12 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="font-hand text-2xl text-[#E33529]">before you ask</p>
              <h2
                id="faq-heading"
                className="mt-1 font-display text-4xl uppercase leading-[0.96] text-[#1C1B1A] sm:text-5xl"
              >
                FAQs &amp; HOW MIRU WORKS
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[#6B6862]">
                Built around watch continuity, honest failover recovery, and India-first IST release tracking.
              </p>
              {onOpenStudio && (
                <button
                  type="button"
                  onClick={onOpenStudio}
                  className="mt-6 inline-flex h-10 items-center gap-2 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-4 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#E33529] hover:border-[#E33529] hover:text-[#F3F3E9] cursor-pointer"
                >
                  Open Embed Studio
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="divide-y divide-[#1C1B1A]/20 border-y border-[#1C1B1A]/20 lg:col-span-8">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => {
                        playDialTick(500);
                        setOpenFaq(isOpen ? null : idx);
                      }}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 py-5 text-left cursor-pointer group"
                    >
                      <span className="flex items-baseline gap-3">
                        <span className="font-mono text-xs font-semibold text-[#E33529] tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-display text-xl uppercase leading-snug text-[#1C1B1A] group-hover:text-[#E33529] transition-colors sm:text-2xl">
                          {item.q}
                        </span>
                      </span>
                      <ChevronDown
                        className={`h-5 w-5 shrink-0 text-[#1C1B1A] transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#E33529]' : ''
                        }`}
                      />
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                          className="pb-5 pl-7 pr-8 text-sm leading-[1.7] text-[#45433E]"
                        >
                          {item.a}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
