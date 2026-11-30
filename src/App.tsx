import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight, MailOpen, Shuffle } from 'lucide-react';
import { TopBar, type AppRoute } from './components/TopBar';
import { DiscoverView } from './components/DiscoverView';
import { WatchView } from './components/WatchView';
import { ScheduleView } from './components/ScheduleView';
import { SearchView } from './components/SearchView';
import { WatchlistView } from './components/WatchlistView';
import { EmbedStudioView } from './components/EmbedStudioView';
import { useLibrary } from './hooks/useLibrary';
import type { AnimeTitle, AudioLang } from './types/anipm';

interface WatchTarget {
  anilistId: number;
  episode: number;
  lang: AudioLang;
  start?: number;
}

interface ParsedLocation {
  route: AppRoute;
  watch: WatchTarget | null;
}

function parseHash(): ParsedLocation {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const clean = raw.startsWith('/') ? raw : `/${raw}`;
  const parts = clean.split('/').filter(Boolean);

  if (parts[0] === 'watch' && parts[1]) {
    const id = Number(parts[1]);
    const ep = Math.max(1, Number(parts[2] || 1));
    const langCandidate = parts[3];
    const lang: AudioLang =
      langCandidate === 'dub' || langCandidate === 'vostfr' ? langCandidate : 'sub';
    if (Number.isFinite(id) && id > 0) {
      return {
        route: 'watch',
        watch: { anilistId: id, episode: ep, lang },
      };
    }
  }

  if (parts[0] === 'schedule') return { route: 'schedule', watch: null };
  if (parts[0] === 'search') return { route: 'search', watch: null };
  if (parts[0] === 'watchlist') return { route: 'watchlist', watch: null };
  if (parts[0] === 'studio') return { route: 'studio', watch: null };

  return { route: 'discover', watch: null };
}

const SURPRISE_PICKS = [
  { anilistId: 154587, title: "Frieren: Beyond Journey's End" },
  { anilistId: 21, title: 'One Piece' },
  { anilistId: 16498, title: 'Attack on Titan' },
  { anilistId: 113415, title: 'Jujutsu Kaisen' },
  { anilistId: 127230, title: 'Chainsaw Man' },
  { anilistId: 1, title: 'Cowboy Bebop' },
];

export default function App() {
  const [locationState, setLocationState] = useState<ParsedLocation>(() => parseHash());
  const [featuredAnime, setFeaturedAnime] = useState<AnimeTitle | null>(null);
  const [studioPreset, setStudioPreset] = useState<{
    id: number;
    episode: number;
    lang: AudioLang;
  }>({ id: 154587, episode: 1, lang: 'sub' });
  const [previousTab, setPreviousTab] = useState<Exclude<AppRoute, 'watch'>>('discover');
  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [surpriseIndex, setSurpriseIndex] = useState(0);

  const {
    watchlist,
    history,
    isSaved,
    toggleWatchlist,
    recordProgress,
    removeHistoryItem,
    clearHistory,
    getProgressFor,
  } = useLibrary();

  useEffect(() => {
    const onHashChange = () => {
      setLocationState(parseHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      window.location.hash = '#/search';
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigate = useCallback((route: Exclude<AppRoute, 'watch'>) => {
    setPreviousTab(route);
    window.location.hash = route === 'discover' ? '#/' : `#/${route}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openWatch = useCallback(
    (anilistId: number, episode = 1, lang: AudioLang = 'sub', start?: number) => {
      if (locationState.route !== 'watch') {
        setPreviousTab(locationState.route);
      }
      setLocationState({
        route: 'watch',
        watch: { anilistId, episode, lang, start },
      });
      window.location.hash = `#/watch/${anilistId}/${episode}/${lang}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [locationState.route]
  );

  const syncWatchRoute = useCallback(
    (anilistId: number, episode: number, lang: AudioLang) => {
      const nextHash = `#/watch/${anilistId}/${episode}/${lang}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    },
    []
  );

  const openStudioFor = useCallback(
    (anilistId: number, episode: number, lang: AudioLang) => {
      setStudioPreset({ id: anilistId, episode, lang });
      window.location.hash = '#/studio';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const lastWatched = history[0] ?? null;

  const handlePrimaryAction = () => {
    if (lastWatched) {
      openWatch(
        lastWatched.anilistId,
        lastWatched.episode,
        lastWatched.lang,
        Math.floor(lastWatched.currentTime)
      );
      return;
    }
    if (featuredAnime) {
      openWatch(featuredAnime.anilistId, 1, 'sub');
      return;
    }
    openWatch(154587, 1, 'sub');
  };

  const currentSurprise = SURPRISE_PICKS[surpriseIndex];

  const handleShuffleEnvelope = () => {
    setEnvelopeOpen(true);
    setSurpriseIndex((prev) => (prev + 1) % SURPRISE_PICKS.length);
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-[#F3F3E9] text-[#1C1B1A]">
      <TopBar
        activeRoute={locationState.route}
        onNavigate={navigate}
        primaryActionLabel={lastWatched ? 'Resume Ep' : 'Watch Now'}
        onPrimaryAction={handlePrimaryAction}
        featuredPoster={featuredAnime?.poster ?? null}
      />

      <main className="flex-1">
        {locationState.route === 'discover' && (
          <DiscoverView
            history={history}
            isSaved={isSaved}
            onToggleWatchlist={toggleWatchlist}
            onWatch={openWatch}
            onFeaturedLoaded={setFeaturedAnime}
            onOpenStudio={() => navigate('studio')}
          />
        )}

        {locationState.route === 'watch' && locationState.watch && (
          <WatchView
            anilistId={locationState.watch.anilistId}
            initialEpisode={locationState.watch.episode}
            initialLang={locationState.watch.lang}
            initialStart={locationState.watch.start}
            savedProgress={getProgressFor(locationState.watch.anilistId)}
            isSaved={isSaved(locationState.watch.anilistId)}
            onToggleWatchlist={toggleWatchlist}
            onRecordProgress={recordProgress}
            onSyncRoute={syncWatchRoute}
            onOpenStudio={openStudioFor}
            onBack={() => navigate(previousTab)}
          />
        )}

        {locationState.route === 'schedule' && (
          <ScheduleView onWatch={openWatch} />
        )}

        {locationState.route === 'search' && (
          <SearchView onWatch={openWatch} />
        )}

        {locationState.route === 'watchlist' && (
          <WatchlistView
            watchlist={watchlist}
            history={history}
            onWatch={openWatch}
            onRemoveSaved={toggleWatchlist}
            onRemoveHistory={removeHistoryItem}
            onClearHistory={clearHistory}
            onExplore={() => navigate('discover')}
          />
        )}

        {locationState.route === 'studio' && (
          <EmbedStudioView
            key={`${studioPreset.id}-${studioPreset.episode}-${studioPreset.lang}`}
            initialId={studioPreset.id}
            initialEpisode={studioPreset.episode}
            initialLang={studioPreset.lang}
          />
        )}
      </main>

      {/* Signature worksruthi Editorial Ink Footer with Interactive Envelope Card */}
      <footer className="border-t-2 border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]">
        <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
            {/* Left: Giant Editorial Statement & Links */}
            <div className="lg:col-span-7">
              <p className="font-hand text-xl text-[#E33529]">
                that&apos;s a wrap — unless you want one more episode!
              </p>
              <h2 className="mt-2 font-display text-5xl uppercase leading-[0.94] text-[#F3F3E9] sm:text-7xl">
                MIRU<span className="text-[#E33529]">.</span> ANIME EXHIBIT
              </h2>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#A09C92]">
                Powered live by the{' '}
                <a
                  href="https://anipm.pk/developers"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#F3F3E9] underline decoration-[#E33529] decoration-2 underline-offset-4 hover:text-[#E33529]"
                >
                  ani.pm Player API
                </a>
                , AniList GraphQL metadata, and 5-server automatic streaming failover.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3 text-sm font-medium">
                {(
                  [
                    { id: 'discover', label: 'Discover' },
                    { id: 'schedule', label: 'Schedule' },
                    { id: 'search', label: 'Search' },
                    { id: 'watchlist', label: 'Watchlist' },
                    { id: 'studio', label: 'Embed Studio' },
                  ] as const
                ).map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => navigate(link.id)}
                    className="text-[#F3F3E9]/85 underline-offset-4 transition-colors hover:text-[#E33529] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    {link.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Right: Tactile Plush Envelope / Mystery Ticket Interaction */}
            <div className="lg:col-span-5 lg:flex lg:justify-end">
              <div className="relative w-full max-w-md rounded-sm border-2 border-[#F3F3E9]/25 bg-[#F3F3E9] p-5 text-[#1C1B1A] shadow-[6px_6px_0_0_#E33529]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-hand text-lg leading-none text-[#E33529]">
                      mystery ticket envelope
                    </p>
                    <h3 className="mt-1 font-display text-2xl uppercase leading-none text-[#1C1B1A]">
                      CAN&apos;T DECIDE WHAT TO WATCH?
                    </h3>
                  </div>
                  <MailOpen className="h-5 w-5 shrink-0 text-[#E33529]" aria-hidden="true" />
                </div>

                <motion.div
                  key={currentSurprise.anilistId}
                  initial={envelopeOpen ? { opacity: 0, y: 8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="mt-4 rounded-sm border-[1.5px] border-dashed border-[#1C1B1A]/35 bg-[#FAF9F3] p-3.5"
                >
                  <p className="font-mono text-[11px] uppercase text-[#6B6862]">
                    {envelopeOpen ? 'Pulled from the envelope' : 'Sealed recommendation'}
                  </p>
                  <p className="mt-1 font-display text-xl uppercase leading-tight text-[#1C1B1A]">
                    {currentSurprise.title}
                  </p>
                </motion.div>

                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openWatch(currentSurprise.anilistId, 1, 'sub')}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-sm bg-[#E33529] px-4 font-mono text-xs font-semibold uppercase text-[#F3F3E9] transition-colors hover:bg-[#1C1B1A] whitespace-nowrap cursor-pointer"
                  >
                    Watch Ep 01
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleShuffleEnvelope}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3.5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap cursor-pointer"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Draw Another
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[#F3F3E9]/15 pt-6 font-mono text-xs text-[#A09C92]">
            <span>© {new Date().getFullYear()} Miru · Built for open anime streaming</span>
            <span>Press / anywhere to jump to search</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
