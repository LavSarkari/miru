import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Play,
  RotateCcw,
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
  RecentEpisodeItem,
  WatchProgress,
} from '../types/anipm';
import { AnimePoster } from './AnimePoster';

interface DiscoverViewProps {
  history: WatchProgress[];
  isSaved: (anilistId: number) => boolean;
  onToggleWatchlist: (anime: AnimeTitle) => void;
  onWatch: (anilistId: number, episode?: number, lang?: AudioLang, start?: number) => void;
  onFeaturedLoaded?: (featured: AnimeTitle) => void;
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

const KINETIC_PHRASES = [
  'HITS DIFFERENT',
  'PLAYS INSTANTLY',
  'NEVER BUFFERS',
  'STAYS WITH YOU',
];

const FAQS = [
  {
    q: 'Why does Miru have 5 different streaming servers?',
    a: 'If one embed host is down, region-blocked, or refuses to run inside a sandboxed preview frame, Miru automatically fails over across VidNest, VidLink, VidSrc, anipm.pk, and ani.pm so your episode actually plays.',
  },
  {
    q: 'Do I need an account to save my watchlist or resume episodes?',
    a: 'Nope. Your Watchlist bookmarks and exact episode resume timestamps are stored locally in your browser so you can pick up right where you left off with zero sign-in walls.',
  },
  {
    q: 'How are weekly release schedule times calculated?',
    a: 'Every upcoming broadcast is fetched live from the ani.pm Partner API (with AniList GraphQL failover) and converted automatically into your device’s local timezone.',
  },
  {
    q: 'Can I embed these anime players on my own website?',
    a: 'Yes! Open the Embed Studio tab to customize player colors, starting timestamps, subtitles, and audio tracks, send live postMessage commands, and copy ready-to-paste iframe or JS SDK snippets.',
  },
];

export function DiscoverView({
  history,
  isSaved,
  onToggleWatchlist,
  onWatch,
  onFeaturedLoaded,
  onOpenStudio,
}: DiscoverViewProps) {
  const [spotlight, setSpotlight] = useState<AnimeTitle[]>([]);
  const [spotlightIndex, setSpotlightIndex] = useState(0);
  const [spotlightLoading, setSpotlightLoading] = useState(true);
  const [spotlightError, setSpotlightError] = useState<string | null>(null);

  const [phraseIndex, setPhraseIndex] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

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

  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setPhraseIndex((prev) => (prev + 1) % KINETIC_PHRASES.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, []);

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
  const nextHero = spotlight.length > 1 ? spotlight[(spotlightIndex + 1) % spotlight.length] : null;
  const prevHero =
    spotlight.length > 2
      ? spotlight[(spotlightIndex - 1 + spotlight.length) % spotlight.length]
      : null;

  const stepSpotlight = (delta: number) => {
    if (spotlight.length === 0) return;
    setSpotlightIndex((prev) => (prev + delta + spotlight.length) % spotlight.length);
  };

  const leadTrio = topItems.slice(0, 3);
  const galleryRest = topItems.slice(3);

  return (
    <div className="pb-24">
      {/* 1. Signature worksruthi Editorial Statement Hero + Tactile Polaroid Deck */}
      <section
        aria-label="Featured anime exhibit"
        className="border-b-2 border-[#1C1B1A] bg-[#F3F3E9]"
      >
        <div className="mx-auto max-w-[1440px] px-4 pt-10 pb-12 sm:px-6 lg:px-10 lg:pt-14 lg:pb-16">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
            {/* Left: Monumental Condensed Display Type + Blinking Red Caret + Featured Copy */}
            <div className="lg:col-span-7">
              <div className="inline-flex flex-col">
                <span className="font-hand text-2xl leading-none text-[#E33529]">
                  meet miru — an anime exhibit with chutzpah
                </span>
                <svg
                  viewBox="0 0 240 12"
                  fill="none"
                  aria-hidden="true"
                  className="mt-1 h-2.5 w-52 text-[#E33529]"
                >
                  <path
                    d="M2 8.5C58 2.5 142 2 238 7.5"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>

              <h1 className="mt-4 font-display text-5xl uppercase leading-[0.94] tracking-tight text-[#1C1B1A] sm:text-7xl xl:text-[5.25rem]">
                ANIME THAT
                <br />
                <span className="inline-flex items-baseline text-[#E33529]">
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={KINETIC_PHRASES[phraseIndex]}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -14 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                      className="inline-block"
                    >
                      {KINETIC_PHRASES[phraseIndex]}
                    </motion.span>
                  </AnimatePresence>
                  <span className="hero-caret" aria-hidden="true" />
                </span>
              </h1>

              {/* Active Featured Title Editorial Callout */}
              {spotlightLoading ? (
                <div className="mt-8 space-y-3 max-w-xl">
                  <div className="h-5 w-44 rounded-sm bg-[#1C1B1A]/10 animate-pulse" />
                  <div className="h-9 w-4/5 rounded-sm bg-[#1C1B1A]/12 animate-pulse" />
                  <div className="h-16 w-full rounded-sm bg-[#1C1B1A]/8 animate-pulse" />
                </div>
              ) : spotlightError || !hero ? (
                <div className="mt-8 max-w-lg rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-6">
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
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="mt-8 max-w-xl border-t-[1.5px] border-[#1C1B1A]/20 pt-6"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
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
                    </div>

                    <h2 className="mt-2 font-display text-3xl uppercase leading-[1.02] text-[#1C1B1A] text-balance sm:text-4xl">
                      {hero.title}
                    </h2>

                    {hero.synopsis && (
                      <p className="mt-3 text-[15px] leading-[1.68] text-[#45433E] line-clamp-3">
                        {hero.synopsis}
                      </p>
                    )}

                    {hero.genres.length > 0 && (
                      <p className="mt-2.5 font-mono text-xs text-[#6B6862]">
                        {hero.genres.slice(0, 5).join(' · ')}
                        {hero.views != null ? ` · ${formatCompactNumber(hero.views)} weekly plays` : ''}
                      </p>
                    )}

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onWatch(hero.anilistId, 1, 'sub')}
                        className="poster-card-lift inline-flex h-12 items-center gap-2.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#E33529] px-6 font-mono text-xs font-semibold uppercase tracking-wide text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        Watch Episode 01
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(hero)}
                        className="inline-flex h-12 items-center gap-2 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {heroSaved ? (
                          <>
                            <BookmarkCheck className="h-4 w-4 text-[#E33529]" />
                            Saved
                          </>
                        ) : (
                          <>
                            <Bookmark className="h-4 w-4" />
                            Save to List
                          </>
                        )}
                      </button>
                    </div>
                  </motion.div>
                </AnimatePresence>
              )}
            </div>

            {/* Right: Tactile Interactive Scrapbook Polaroid Stack */}
            <div className="flex flex-col items-center lg:col-span-5 lg:items-end">
              {spotlightLoading ? (
                <div className="h-[430px] w-72 rounded-sm border-[1.5px] border-[#1C1B1A]/20 bg-[#FAF9F3] p-3 animate-pulse sm:w-80" />
              ) : hero ? (
                <div className="relative flex flex-col items-center">
                  {/* Handwritten pointer note above the stack */}
                  <div className="mb-3 flex items-center gap-2 self-start sm:-ml-4">
                    <span className="font-hand text-xl text-[#1C1B1A] -rotate-2">
                      flip the deck or click to screen!
                    </span>
                    <svg
                      viewBox="0 0 36 22"
                      fill="none"
                      aria-hidden="true"
                      className="h-5 w-8 text-[#E33529]"
                    >
                      <path
                        d="M2 4C14 3 24 8 28 19M28 19L20 15M28 19L32 11"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>

                  {/* Layered Polaroid Cards */}
                  <div className="relative h-[430px] w-[280px] sm:h-[460px] sm:w-[310px]">
                    {/* Back card 2 */}
                    {prevHero && (
                      <button
                        type="button"
                        onClick={() => stepSpotlight(-1)}
                        aria-label={`Preview ${prevHero.title}`}
                        className="absolute inset-0 -rotate-6 translate-x-[-18px] translate-y-2 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F4CED3] p-3 text-left shadow-sm transition-transform duration-200 hover:-rotate-8 cursor-pointer"
                      >
                        <div className="aspect-[2/3] w-full overflow-hidden border border-[#1C1B1A]/20">
                          <AnimePoster
                            src={prevHero.poster}
                            title={prevHero.title}
                            className="h-full w-full opacity-85"
                          />
                        </div>
                      </button>
                    )}

                    {/* Back card 1 */}
                    {nextHero && (
                      <button
                        type="button"
                        onClick={() => stepSpotlight(1)}
                        aria-label={`Preview ${nextHero.title}`}
                        className="absolute inset-0 rotate-4 translate-x-[16px] translate-y-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#AFD8FB] p-3 text-left shadow-sm transition-transform duration-200 hover:rotate-6 cursor-pointer"
                      >
                        <div className="aspect-[2/3] w-full overflow-hidden border border-[#1C1B1A]/20">
                          <AnimePoster
                            src={nextHero.poster}
                            title={nextHero.title}
                            className="h-full w-full opacity-90"
                          />
                        </div>
                      </button>
                    )}

                    {/* Active Front Polaroid Plate */}
                    <AnimatePresence mode="wait">
                      <motion.button
                        key={hero.anilistId}
                        type="button"
                        onClick={() => onWatch(hero.anilistId, 1, 'sub')}
                        initial={{ opacity: 0, rotate: -3, scale: 0.96 }}
                        animate={{ opacity: 1, rotate: -1, scale: 1 }}
                        exit={{ opacity: 0, rotate: 3, scale: 0.96 }}
                        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                        aria-label={`Watch ${hero.title}`}
                        className="group absolute inset-0 flex flex-col rounded-sm border-2 border-[#1C1B1A] bg-[#FAF9F3] p-3 text-left shadow-[8px_8px_0_0_#1C1B1A] transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
                      >
                        <div className="relative flex-1 overflow-hidden border border-[#1C1B1A]/20">
                          <AnimePoster
                            src={hero.poster}
                            title={hero.title}
                            priority
                            className="h-full w-full"
                            imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          <div className="absolute inset-0 flex items-end justify-between bg-gradient-to-t from-[#1C1B1A]/85 via-transparent to-transparent p-3.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[#F3F3E9]">
                              <Play className="h-3.5 w-3.5 fill-current text-[#E33529]" />
                              Start Screening
                            </span>
                            <span className="font-mono text-[11px] text-[#F3F3E9]/80 tabular-nums">
                              #{hero.anilistId}
                            </span>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center justify-between gap-2 px-0.5">
                          <span className="truncate font-hand text-xl text-[#1C1B1A]">
                            {hero.title}
                          </span>
                          <span className="shrink-0 font-mono text-xs font-semibold text-[#E33529] tabular-nums">
                            #{String(spotlightIndex + 1).padStart(2, '0')}
                          </span>
                        </div>
                      </motion.button>
                    </AnimatePresence>
                  </div>

                  {/* Deck Switcher Controls */}
                  <div className="mt-7 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => stepSpotlight(-1)}
                      aria-label="Previous featured title"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>

                    <div
                      role="tablist"
                      aria-label="Featured spotlight titles"
                      className="flex items-center gap-1.5"
                    >
                      {spotlight.map((item, idx) => {
                        const active = idx === spotlightIndex;
                        return (
                          <button
                            key={item.anilistId}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            aria-label={`Spotlight ${idx + 1}: ${item.title}`}
                            onClick={() => setSpotlightIndex(idx)}
                            className={`h-8 min-w-8 rounded-sm border-[1.5px] px-2 font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1C1B1A] bg-[#E33529] text-[#F3F3E9]'
                                : 'border-[#1C1B1A]/25 bg-[#FAF9F3] text-[#1C1B1A] hover:border-[#1C1B1A]'
                            }`}
                          >
                            {String(idx + 1).padStart(2, '0')}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => stepSpotlight(1)}
                      aria-label="Next featured title"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* 4-Column Full-Width Editorial Highlights Row Below Hero Split */}
          <div className="mt-12 grid grid-cols-2 gap-6 border-t-[1.5px] border-[#1C1B1A]/20 pt-7 lg:grid-cols-4">
            <div>
              <p className="font-mono text-xs text-[#E33529] tabular-nums">01.</p>
              <p className="mt-1 font-display text-xl uppercase text-[#1C1B1A]">
                5-Server Failover
              </p>
              <p className="mt-0.5 text-xs text-[#6B6862]">
                Auto-switches across VidNest, VidLink, VidSrc &amp; ani.pm
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#E33529] tabular-nums">02.</p>
              <p className="mt-1 font-display text-xl uppercase text-[#1C1B1A]">
                Sub, Dub &amp; VOSTFR
              </p>
              <p className="mt-0.5 text-xs text-[#6B6862]">
                Instant track toggling with optional hardsub preference
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#E33529] tabular-nums">03.</p>
              <p className="mt-1 font-display text-xl uppercase text-[#1C1B1A]">
                Local Timetable
              </p>
              <p className="mt-0.5 text-xs text-[#6B6862]">
                Weekly simulcast drops synced to your timezone
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-[#E33529] tabular-nums">04.</p>
              <p className="mt-1 font-display text-xl uppercase text-[#1C1B1A]">
                Open Embed Studio
              </p>
              <p className="mt-0.5 text-xs text-[#6B6862]">
                Live two-way postMessage playground &amp; snippet export
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1440px] px-4 pt-14 sm:px-6 lg:px-10">
        {/* 2. Continue Watching Shelf (Scrapbook Stubs) */}
        {history.length > 0 && (
          <section aria-labelledby="continue-heading" className="mb-16">
            <div className="mb-5 flex items-baseline justify-between gap-4">
              <div>
                <p className="font-hand text-xl text-[#E33529]">pick up where you left off</p>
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
                    <AnimePoster
                      src={item.poster}
                      title={item.title}
                      className="h-20 w-14 shrink-0 border border-[#1C1B1A]/20"
                    />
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

        {/* 3. Section 01: B-Roll & Top Charts */}
        <section aria-labelledby="charts-heading" className="mb-20">
          <div className="mb-8 flex flex-col gap-5 border-b-2 border-[#1C1B1A] pb-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="font-hand text-xl text-[#E33529]">
                01. what everyone&apos;s obsessed with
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
                    onClick={() => setRange(r.id)}
                    className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      range === r.id
                        ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                        : 'text-[#6B6862] hover:text-[#1C1B1A]'
                    }`}
                  >
                    {r.label}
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
                    onClick={() => onWatch(anime.anilistId, 1, 'sub')}
                    className="poster-card-lift group flex gap-4 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4 text-left cursor-pointer"
                  >
                    <AnimePoster
                      src={anime.poster}
                      title={anime.title}
                      className="h-40 w-28 shrink-0 border border-[#1C1B1A]/20"
                      imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                    />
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
                        onClick={() => onWatch(anime.anilistId, 1, 'sub')}
                        className="text-left focus-visible:outline-none cursor-pointer"
                      >
                        <div className="poster-card-lift relative aspect-[2/3] overflow-hidden rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1.5">
                          <div className="relative h-full w-full overflow-hidden">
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

        {/* 4. Section 02: Fresh Releases Ledger */}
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
                LATEST RELEASES
              </h2>
            </div>
            <p className="font-mono text-xs text-[#6B6862]">
              Ready to stream across all 5 failover servers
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
            <>
              <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-2">
                {recentItems.map((ep) => {
                  const audioLabel =
                    ep.sub && ep.dub ? 'Sub / Dub' : ep.dub ? 'Dub' : 'Sub';
                  return (
                    <button
                      key={`${ep.anilistId}-${ep.episode}-${ep.addedAt}`}
                      type="button"
                      onClick={() =>
                        onWatch(ep.anilistId, ep.episode, ep.sub ? 'sub' : 'dub')
                      }
                      className="group flex items-center gap-4 border-b border-[#1C1B1A]/15 py-4 px-2 -mx-2 text-left transition-colors duration-150 hover:bg-[#FAF9F3] cursor-pointer"
                    >
                      <AnimePoster
                        src={ep.poster}
                        title={ep.title}
                        className="h-16 w-11 shrink-0 border border-[#1C1B1A]/25"
                      />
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
            </>
          )}
        </section>

        {/* 5. Signature worksruthi "FAQs | before you ask" Editorial Accordion */}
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
                Everything you need to know about our multi-server failover streams, local watchlist persistence, and open embed API.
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
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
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
                    {isOpen && (
                      <div className="pb-5 pl-7 pr-8 text-sm leading-[1.7] text-[#45433E]">
                        {item.a}
                      </div>
                    )}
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
