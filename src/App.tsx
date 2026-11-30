import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { TopBar, type AppRoute } from './components/TopBar';
import { DiscoverView } from './components/DiscoverView';
import { WatchView } from './components/WatchView';
import { ScheduleView } from './components/ScheduleView';
import { SearchView } from './components/SearchView';
import { WatchlistView } from './components/WatchlistView';
import { EmbedStudioView } from './components/EmbedStudioView';
import { EditorialCursor } from './components/EditorialCursor';
import { PlushEnvelope } from './components/PlushEnvelope';
import { decodeCollectionShare, useLibrary } from './hooks/useLibrary';
import type { AnimeCollection, AnimeTitle, AudioLang } from './types/anipm';

interface WatchTarget {
  anilistId: number;
  episode: number;
  lang: AudioLang;
  start?: number;
}

interface ParsedLocation {
  route: AppRoute;
  watch: WatchTarget | null;
  shareToken: string | null;
}

function parseHash(): ParsedLocation {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = raw.split('?');
  const clean = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const parts = clean.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart || '');
  const shareToken = params.get('share');

  if (parts[0] === 'watch' && parts[1]) {
    const id = Number(parts[1]);
    const ep = Math.max(1, Number(parts[2] || 1));
    const langCandidate = parts[3];
    const lang: AudioLang =
      langCandidate === 'dub' ||
      langCandidate === 'hindi' ||
      langCandidate === 'vostfr'
        ? langCandidate
        : 'sub';
    if (Number.isFinite(id) && id > 0) {
      return {
        route: 'watch',
        watch: { anilistId: id, episode: ep, lang },
        shareToken: null,
      };
    }
  }

  if (parts[0] === 'schedule') {
    return { route: 'schedule', watch: null, shareToken: null };
  }
  if (parts[0] === 'explore' || parts[0] === 'search') {
    return { route: 'explore', watch: null, shareToken: null };
  }
  if (parts[0] === 'my-anime' || parts[0] === 'watchlist') {
    return { route: 'my-anime', watch: null, shareToken };
  }
  if (parts[0] === 'studio') {
    return { route: 'studio', watch: null, shareToken: null };
  }

  return { route: 'discover', watch: null, shareToken: null };
}

export default function App() {
  const [locationState, setLocationState] = useState<ParsedLocation>(() => parseHash());
  const [featuredAnime, setFeaturedAnime] = useState<AnimeTitle | null>(null);
  const [sharedCollection, setSharedCollection] = useState<Omit<
    AnimeCollection,
    'id' | 'createdAt'
  > | null>(() => {
    const initial = parseHash();
    return initial.shareToken ? decodeCollectionShare(initial.shareToken) : null;
  });
  const [studioPreset, setStudioPreset] = useState<{
    id: number;
    episode: number;
    lang: AudioLang;
  }>({ id: 154587, episode: 1, lang: 'sub' });
  const [previousTab, setPreviousTab] = useState<Exclude<AppRoute, 'watch'>>('discover');

  const {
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
  } = useLibrary();

  useEffect(() => {
    const onHashChange = () => {
      const next = parseHash();
      setLocationState(next);
      if (next.shareToken) {
        setSharedCollection(decodeCollectionShare(next.shareToken));
      }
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
      window.location.hash = '#/explore';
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
    (anilistId: number, episode = 1, lang?: AudioLang, start?: number) => {
      const resolvedLang = lang ?? preferences.preferredLang;
      if (locationState.route !== 'watch') {
        setPreviousTab(locationState.route);
      }
      setLocationState({
        route: 'watch',
        watch: { anilistId, episode, lang: resolvedLang, start },
        shareToken: null,
      });
      window.location.hash = `#/watch/${anilistId}/${episode}/${resolvedLang}`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [locationState.route, preferences.preferredLang]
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

  const handleDismissShared = () => {
    setSharedCollection(null);
    if (window.location.hash.includes('?share=')) {
      window.history.replaceState(null, '', '#/my-anime');
    }
  };

  const handleImportShared = (col: Omit<AnimeCollection, 'id' | 'createdAt'>) => {
    createCollection(col.name, col.description, col.items);
    handleDismissShared();
  };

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
      openWatch(featuredAnime.anilistId, 1, preferences.preferredLang);
      return;
    }
    openWatch(154587, 1, preferences.preferredLang);
  };

  const viewKey =
    locationState.route === 'watch' && locationState.watch
      ? `watch-${locationState.watch.anilistId}`
      : locationState.route;

  return (
    <div className="relative flex min-h-screen flex-col bg-[#F3F3E9] text-[#1C1B1A]">
      {/* Desktop Spring-Tracked Editorial Cursor Stamp (disabled in Low-Data Mode) */}
      {!preferences.lowDataMode && <EditorialCursor />}

      <TopBar
        activeRoute={locationState.route}
        onNavigate={navigate}
        primaryActionLabel={lastWatched ? 'Resume Ep' : 'Watch Now'}
        onPrimaryAction={handlePrimaryAction}
        featuredPoster={featuredAnime?.poster ?? null}
        lowDataMode={preferences.lowDataMode}
        onToggleLowData={() =>
          updatePreferences({ lowDataMode: !preferences.lowDataMode })
        }
      />

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={viewKey}
            initial={preferences.lowDataMode ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={preferences.lowDataMode ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: preferences.lowDataMode ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            {locationState.route === 'discover' && (
              <DiscoverView
                watchlist={watchlist}
                history={history}
                journeyStats={journeyStats}
                lowDataMode={preferences.lowDataMode}
                preferredLang={preferences.preferredLang}
                isSaved={isSaved}
                onToggleWatchlist={toggleWatchlist}
                onToggleLowData={() =>
                  updatePreferences({ lowDataMode: !preferences.lowDataMode })
                }
                onWatch={openWatch}
                onFeaturedLoaded={setFeaturedAnime}
                onOpenMyAnime={() => navigate('my-anime')}
                onOpenSchedule={() => navigate('schedule')}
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
                trackedEntry={getTrackedEntry(locationState.watch.anilistId)}
                isFollowed={isFollowed(locationState.watch.anilistId)}
                collections={collections}
                preferences={preferences}
                getSkipRange={getSkipRange}
                onSetSkipRange={setSkipRange}
                onSetAnimeStatus={setAnimeStatus}
                onSetAnimeRating={setAnimeRating}
                onRemoveFromWatchlist={toggleWatchlist}
                onToggleFollow={toggleFollow}
                onAddToCollection={addToCollection}
                onUpdatePreferences={updatePreferences}
                onUpdateSubtitleStyle={updateSubtitleStyle}
                onRecordProgress={recordProgress}
                onSyncRoute={syncWatchRoute}
                onOpenStudio={openStudioFor}
                onBack={() => navigate(previousTab)}
              />
            )}

            {locationState.route === 'schedule' && (
              <ScheduleView
                timezoneMode={preferences.scheduleTimezone}
                preferredLang={preferences.preferredLang}
                lowDataMode={preferences.lowDataMode}
                followed={followed}
                isFollowed={isFollowed}
                onToggleFollow={toggleFollow}
                onChangeTimezone={(mode) =>
                  updatePreferences({ scheduleTimezone: mode })
                }
                onChangePreferredLang={(lang) =>
                  updatePreferences({ preferredLang: lang })
                }
                onWatch={openWatch}
              />
            )}

            {locationState.route === 'explore' && (
              <SearchView
                preferredLang={preferences.preferredLang}
                timezoneMode={preferences.scheduleTimezone}
                lowDataMode={preferences.lowDataMode}
                topGenres={journeyStats.topGenres}
                isSaved={isSaved}
                isFollowed={isFollowed}
                onToggleWatchlist={toggleWatchlist}
                onToggleFollow={toggleFollow}
                onWatch={openWatch}
              />
            )}

            {locationState.route === 'my-anime' && (
              <WatchlistView
                watchlist={watchlist}
                history={history}
                followed={followed}
                collections={collections}
                preferences={preferences}
                journeyStats={journeyStats}
                sharedCollection={sharedCollection}
                onDismissSharedCollection={handleDismissShared}
                onImportSharedCollection={handleImportShared}
                onWatch={openWatch}
                onSetAnimeStatus={setAnimeStatus}
                onSetAnimeRating={setAnimeRating}
                onIncrementEpisode={incrementWatchedEpisode}
                onRemoveSaved={toggleWatchlist}
                onRemoveHistory={removeHistoryItem}
                onClearHistory={clearHistory}
                onToggleFollow={toggleFollow}
                onCreateCollection={createCollection}
                onAddToCollection={addToCollection}
                onRemoveFromCollection={removeFromCollection}
                onDeleteCollection={deleteCollection}
                onUpdatePreferences={updatePreferences}
                onExplore={() => navigate('explore')}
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
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Signature worksruthi Editorial Ink Footer with Interactive 3D Origami Plush Envelope */}
      <footer className="border-t-2 border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]">
        <div className="mx-auto max-w-[1440px] px-4 py-14 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
            {/* Left: Giant Editorial Statement & Links */}
            <div className="lg:col-span-7">
              <p className="font-hand text-xl text-[#E33529]">
                less searching · less buffering · more anime
              </p>
              <h2 className="mt-2 font-display text-5xl uppercase leading-[0.94] text-[#F3F3E9] sm:text-7xl">
                MIRU<span className="text-[#E33529]">.</span>
              </h2>
              <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#A09C92]">
                A streamlined anime discovery and viewing experience designed around the
                viewer rather than the streaming source — powered by{' '}
                <a
                  href="https://anipm.pk/developers"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#F3F3E9] underline decoration-[#E33529] decoration-2 underline-offset-4 hover:text-[#E33529]"
                >
                  ani.pm
                </a>
                , AniList metadata, and transparent multi-source recovery.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3 text-sm font-medium">
                {(
                  [
                    { id: 'discover', label: 'Home' },
                    { id: 'explore', label: 'Explore' },
                    { id: 'schedule', label: 'Schedule (IST)' },
                    { id: 'my-anime', label: 'My Anime' },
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

            {/* Right: Tactile 3D Origami Plush Envelope */}
            {!preferences.lowDataMode && (
              <div className="lg:col-span-5 lg:flex lg:justify-end">
                <PlushEnvelope
                  onWatch={(id) => openWatch(id, 1, preferences.preferredLang)}
                />
              </div>
            )}
          </div>

          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-[#F3F3E9]/15 pt-6 font-mono text-xs text-[#A09C92]">
            <span>© {new Date().getFullYear()} Miru · Built for anime continuity</span>
            <span>Press / anywhere to jump to Explore</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
