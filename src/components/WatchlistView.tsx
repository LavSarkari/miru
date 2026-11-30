import { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Bookmark,
  Check,
  Download,
  FolderPlus,
  Play,
  Plus,
  Share2,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatClock } from '../services/anipmApi';
import { encodeCollectionShare } from '../hooks/useLibrary';
import { formatScheduleTime } from '../utils/episodeIntelligence';
import {
  isSfxMuted,
  playDialTick,
  playStampThump,
  subscribeSfxMute,
  toggleSfxMuted,
} from '../utils/soundFx';
import type {
  AnimeCollection,
  AudioLang,
  CollectionItemRef,
  FollowedRelease,
  JourneyStats,
  SavedTitle,
  ViewerPreferences,
  WatchProgress,
  WatchStatus,
} from '../types/anipm';
import { AnimePoster } from './AnimePoster';

interface WatchlistViewProps {
  watchlist: SavedTitle[];
  history: WatchProgress[];
  followed: FollowedRelease[];
  collections: AnimeCollection[];
  preferences: ViewerPreferences;
  journeyStats: JourneyStats;
  sharedCollection: Omit<AnimeCollection, 'id' | 'createdAt'> | null;
  onDismissSharedCollection: () => void;
  onImportSharedCollection: (col: Omit<AnimeCollection, 'id' | 'createdAt'>) => void;
  onWatch: (anilistId: number, episode?: number, lang?: AudioLang, start?: number) => void;
  onSetAnimeStatus: (anime: SavedTitle, status: WatchStatus) => void;
  onSetAnimeRating: (anilistId: number, rating: number | null) => void;
  onIncrementEpisode: (anilistId: number) => void;
  onRemoveSaved: (anime: SavedTitle) => void;
  onRemoveHistory: (anilistId: number) => void;
  onClearHistory: () => void;
  onToggleFollow: (item: {
    anilistId: number;
    title: string;
    poster: string | null;
    nextEpisode?: number;
    airingAt?: string;
  }) => void;
  onCreateCollection: (name: string, description: string, items?: CollectionItemRef[]) => void;
  onAddToCollection: (collectionId: string, item: CollectionItemRef) => void;
  onRemoveFromCollection: (collectionId: string, anilistId: number) => void;
  onDeleteCollection: (collectionId: string) => void;
  onUpdatePreferences: (patch: Partial<ViewerPreferences>) => void;
  onExplore: () => void;
}

type HubTab = 'list' | 'followed' | 'collections' | 'history';
type StatusFilter = 'all' | WatchStatus;

const STATUS_LABELS: Record<WatchStatus, string> = {
  watching: 'Watching',
  completed: 'Completed',
  planned: 'Planned',
  dropped: 'Dropped',
};

export function WatchlistView({
  watchlist,
  history,
  followed,
  collections,
  preferences,
  journeyStats,
  sharedCollection,
  onDismissSharedCollection,
  onImportSharedCollection,
  onWatch,
  onSetAnimeStatus,
  onSetAnimeRating,
  onIncrementEpisode,
  onRemoveSaved,
  onRemoveHistory,
  onClearHistory,
  onToggleFollow,
  onCreateCollection,
  onAddToCollection,
  onRemoveFromCollection,
  onDeleteCollection,
  onUpdatePreferences,
  onExplore,
}: WatchlistViewProps) {
  const [tab, setTab] = useState<HubTab>(() =>
    sharedCollection ? 'collections' : 'list'
  );
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // New collection form state
  const [newColName, setNewColName] = useState('');
  const [newColDesc, setNewColDesc] = useState('');
  const [copiedColId, setCopiedColId] = useState<string | null>(null);
  const [sfxMuted, setSfxMuted] = useState(() => isSfxMuted());

  useEffect(() => {
    return subscribeSfxMute(setSfxMuted);
  }, []);

  useEffect(() => {
    if (sharedCollection) {
      setTab('collections');
    }
  }, [sharedCollection]);

  const filteredList = useMemo(() => {
    if (statusFilter === 'all') return watchlist;
    return watchlist.filter((item) => item.status === statusFilter);
  }, [watchlist, statusFilter]);

  const handleCreateCol = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    playStampThump();
    onCreateCollection(newColName, newColDesc);
    setNewColName('');
    setNewColDesc('');
  };

  const handleCopyShareLink = async (col: AnimeCollection) => {
    const token = encodeCollectionShare(col);
    const base = `${window.location.origin}${window.location.pathname}`;
    const url = `${base}#/my-anime?share=${token}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback copy via textarea if clipboard permission is restricted
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    playStampThump();
    setCopiedColId(col.id);
    setTimeout(() => setCopiedColId(null), 2400);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-10 sm:px-6 lg:px-10">
      {/* Header */}
      <div className="flex flex-col gap-5 border-b-2 border-[#1C1B1A] pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-hand text-2xl text-[#E33529]">
            your anime journey, universal watchlist &amp; shareable lists
          </p>
          <h1 className="mt-1 font-display text-5xl uppercase leading-none text-[#1C1B1A] sm:text-6xl">
            MY ANIME
          </h1>
        </div>

        <div
          role="group"
          aria-label="My Anime sections"
          className="inline-flex flex-wrap items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1 self-start lg:self-auto"
        >
          {(
            [
              { id: 'list', label: `List (${watchlist.length})` },
              { id: 'followed', label: `Followed (${followed.length})` },
              { id: 'collections', label: `Collections (${collections.length})` },
              { id: 'history', label: `History & Prefs` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                playDialTick(520);
                setTab(item.id);
              }}
              className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id
                  ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                  : 'text-[#6B6862] hover:text-[#1C1B1A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Anime Intelligence Journey Dashboard */}
      <section
        aria-label="Anime journey statistics"
        className="mt-8 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-5 shadow-[6px_6px_0_0_#1C1B1A]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1C1B1A]/15 pb-3.5">
          <h2 className="font-mono text-xs font-semibold uppercase text-[#1C1B1A]">
            Anime Intelligence · Journey Snapshot
          </h2>
          {journeyStats.topGenres.length > 0 ? (
            <p className="font-mono text-xs text-[#6B6862]">
              Top Genres:{' '}
              <span className="font-semibold text-[#E33529]">
                {journeyStats.topGenres.join(' · ')}
              </span>
            </p>
          ) : (
            <p className="font-mono text-xs text-[#6B6862]">
              Track &amp; rate anime to unlock personalized genre recommendations on Home
            </p>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
          {(
            [
              { label: 'Completed', value: journeyStats.completed, accent: true },
              { label: 'Watching', value: journeyStats.watching },
              { label: 'Planned', value: journeyStats.planned },
              { label: 'Dropped', value: journeyStats.dropped },
              { label: 'Followed', value: journeyStats.followed },
              { label: 'Episodes', value: journeyStats.episodesWatched },
              { label: 'Hours', value: `${journeyStats.hoursWatched}h` },
              {
                label: 'Avg Score',
                value:
                  journeyStats.avgRating !== null
                    ? `${journeyStats.avgRating.toFixed(1)}/10`
                    : '—',
              },
            ] as const
          ).map((stat) => (
            <div
              key={stat.label}
              className="rounded-sm border border-[#1C1B1A]/15 bg-[#F3F3E9] px-3 py-3"
            >
              <p className="font-mono text-[10px] font-semibold uppercase text-[#6B6862]">
                {stat.label}
              </p>
              <p
                className={`mt-1 font-display text-3xl leading-none tabular-nums ${
                  'accent' in stat && stat.accent ? 'text-[#E33529]' : 'text-[#1C1B1A]'
                }`}
              >
                {stat.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Incoming Shared Collection Banner (from URL ?share=...) */}
      {sharedCollection && (
        <div className="mt-7 rounded-sm border-2 border-[#E33529] bg-[#FAF9F3] p-5 shadow-[6px_6px_0_0_#E33529]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-hand text-xl text-[#E33529]">
                shared themed watchlist received!
              </p>
              <h2 className="mt-0.5 font-display text-3xl uppercase text-[#1C1B1A]">
                {sharedCollection.name}
              </h2>
              {sharedCollection.description && (
                <p className="mt-1 text-sm text-[#45433E]">
                  {sharedCollection.description}
                </p>
              )}
              <p className="mt-2 font-mono text-xs text-[#6B6862]">
                Includes {sharedCollection.items.length} anime:{' '}
                {sharedCollection.items.map((i) => i.title).join(' · ')}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playStampThump();
                  onImportSharedCollection(sharedCollection);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-sm bg-[#E33529] px-4 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Save to My Collections
              </button>
              <button
                type="button"
                onClick={onDismissSharedCollection}
                aria-label="Dismiss shared collection"
                className="inline-flex h-10 w-10 items-center justify-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: UNIVERSAL WATCHLIST */}
      {tab === 'list' && (
        <div className="mt-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filter watchlist by status"
              className="inline-flex flex-wrap items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1"
            >
              {(
                [
                  { id: 'all', label: `All (${watchlist.length})` },
                  { id: 'watching', label: `Watching (${journeyStats.watching})` },
                  { id: 'completed', label: `Completed (${journeyStats.completed})` },
                  { id: 'planned', label: `Planned (${journeyStats.planned})` },
                  { id: 'dropped', label: `Dropped (${journeyStats.dropped})` },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === st.id
                      ? 'bg-[#E33529] text-[#F3F3E9]'
                      : 'text-[#6B6862] hover:text-[#1C1B1A]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onExplore}
              className="inline-flex h-10 items-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3.5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Find Anime
            </button>
          </div>

          {filteredList.length === 0 ? (
            <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-14 text-center shadow-[6px_6px_0_0_#1C1B1A]">
              <Bookmark className="mx-auto h-6 w-6 text-[#E33529]" aria-hidden="true" />
              <p className="mt-3 font-hand text-2xl text-[#E33529]">nothing in this shelf yet!</p>
              <h2 className="mt-1 font-display text-3xl uppercase text-[#1C1B1A]">
                {statusFilter === 'all'
                  ? 'YOUR UNIVERSAL WATCHLIST IS EMPTY'
                  : `NO ${STATUS_LABELS[statusFilter].toUpperCase()} TITLES YET`}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#6B6862]">
                Track anime regardless of where you watch it — your statuses, ratings, and episode progress stay organized here.
              </p>
              <button
                type="button"
                onClick={onExplore}
                className="mt-7 inline-flex h-11 items-center rounded-sm bg-[#E33529] px-6 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
              >
                Explore Anime
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filteredList.map((anime) => {
                const maxEp = anime.episodes.total || anime.episodes.sub || 0;
                const progressPct =
                  maxEp > 0 ? Math.min(100, Math.round((anime.episodesWatched / maxEp) * 100)) : 0;

                return (
                  <article
                    key={anime.anilistId}
                    className="flex gap-4 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onWatch(
                          anime.anilistId,
                          Math.max(1, anime.episodesWatched || 1),
                          preferences.preferredLang
                        )
                      }
                      className="shrink-0 cursor-pointer"
                      aria-label={`Watch ${anime.title}`}
                    >
                      <AnimePoster
                        src={anime.poster}
                        title={anime.title}
                        className="h-32 w-22 border border-[#1C1B1A]/25"
                      />
                    </button>

                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onWatch(
                                anime.anilistId,
                                Math.max(1, anime.episodesWatched || 1),
                                preferences.preferredLang
                              )
                            }
                            className="min-w-0 text-left cursor-pointer"
                          >
                            <h3 className="truncate font-display text-xl uppercase leading-tight text-[#1C1B1A] hover:text-[#E33529]">
                              {anime.title}
                            </h3>
                          </button>

                          <button
                            type="button"
                            onClick={() => onRemoveSaved(anime)}
                            aria-label={`Remove ${anime.title}`}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-[#6B6862] hover:bg-[#E33529] hover:text-[#F3F3E9] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p className="mt-0.5 font-mono text-[11px] text-[#6B6862] tabular-nums">
                          {[
                            anime.format,
                            anime.year,
                            anime.genres.slice(0, 2).join(' · '),
                          ]
                            .filter(Boolean)
                            .join(' / ')}
                        </p>

                        {/* Progress bar */}
                        <div className="mt-2.5 flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden bg-[#1C1B1A]/12">
                            <div
                              className="h-full bg-[#E33529]"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-semibold text-[#1C1B1A] tabular-nums">
                            {anime.episodesWatched}
                            {maxEp > 0 ? ` / ${maxEp}` : ' ep'}
                          </span>
                        </div>
                      </div>

                      {/* Inline Status, Rating & +1 Ep Controls */}
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label={`Status for ${anime.title}`}
                          value={anime.status}
                          onChange={(e) => {
                            playDialTick(500);
                            onSetAnimeStatus(anime, e.target.value as WatchStatus);
                          }}
                          className="h-8 rounded-sm border border-[#1C1B1A]/35 bg-[#F3F3E9] px-2 font-mono text-[11px] font-semibold uppercase text-[#1C1B1A] cursor-pointer"
                        >
                          <option value="watching">Watching</option>
                          <option value="completed">Completed</option>
                          <option value="planned">Planned</option>
                          <option value="dropped">Dropped</option>
                        </select>

                        <select
                          aria-label={`Score for ${anime.title}`}
                          value={anime.userRating ?? ''}
                          onChange={(e) =>
                            onSetAnimeRating(
                              anime.anilistId,
                              e.target.value ? Number(e.target.value) : null
                            )
                          }
                          className="h-8 rounded-sm border border-[#1C1B1A]/35 bg-[#F3F3E9] px-2 font-mono text-[11px] font-semibold text-[#1C1B1A] cursor-pointer"
                        >
                          <option value="">—/10</option>
                          {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>
                              ★ {n}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => {
                            playStampThump();
                            onIncrementEpisode(anime.anilistId);
                          }}
                          className="h-8 rounded-sm border border-[#1C1B1A] bg-[#F3F3E9] px-2 font-mono text-[11px] font-semibold text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                        >
                          +1 Ep
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onWatch(
                              anime.anilistId,
                              Math.max(1, anime.episodesWatched || 1),
                              preferences.preferredLang
                            )
                          }
                          className="ml-auto inline-flex h-8 items-center gap-1 rounded-sm bg-[#E33529] px-2.5 font-mono text-[11px] font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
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

      {/* TAB 2: FOLLOWED SEASONAL RELEASES */}
      {tab === 'followed' && (
        <div className="mt-8">
          {followed.length === 0 ? (
            <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-14 text-center shadow-[6px_6px_0_0_#1C1B1A]">
              <BellRing className="mx-auto h-6 w-6 text-[#E33529]" aria-hidden="true" />
              <p className="mt-3 font-hand text-2xl text-[#E33529]">no release reminders yet</p>
              <h2 className="mt-1 font-display text-3xl uppercase text-[#1C1B1A]">
                FOLLOW UPCOMING SEASONAL DROPS
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#6B6862]">
                Follow shows from the IST Schedule or Watch page to track upcoming episode drops in one spot.
              </p>
              <button
                type="button"
                onClick={onExplore}
                className="mt-7 inline-flex h-11 items-center rounded-sm bg-[#E33529] px-6 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
              >
                Discover Seasonal Anime
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {followed.map((item) => {
                const timeInfo = item.airingAt
                  ? formatScheduleTime(item.airingAt, preferences.scheduleTimezone)
                  : null;
                return (
                  <article
                    key={item.anilistId}
                    className="flex items-center gap-4 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4"
                  >
                    <AnimePoster
                      src={item.poster}
                      title={item.title}
                      className="h-24 w-16 shrink-0 border border-[#1C1B1A]/25"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-display text-xl uppercase leading-tight text-[#1C1B1A]">
                        {item.title}
                      </h3>
                      <p className="mt-1 font-mono text-xs text-[#6B6862] tabular-nums">
                        {item.nextEpisode ? `Next: Ep ${item.nextEpisode}` : 'Following releases'}
                        {timeInfo
                          ? ` · ${timeInfo.weekday} ${timeInfo.time} ${timeInfo.zoneLabel}`
                          : ''}
                      </p>
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onWatch(
                              item.anilistId,
                              Math.max(1, item.nextEpisode ?? 1),
                              preferences.preferredLang
                            )
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-sm bg-[#E33529] px-3 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Watch
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleFollow(item)}
                          className="inline-flex h-8 items-center rounded-sm border border-[#1C1B1A]/35 px-2.5 font-mono text-xs text-[#6B6862] hover:border-[#1C1B1A] hover:text-[#1C1B1A] cursor-pointer"
                        >
                          Unfollow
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

      {/* TAB 3: SHAREABLE THEMED COLLECTIONS */}
      {tab === 'collections' && (
        <div className="mt-8 space-y-8">
          {/* Create Collection Form */}
          <form
            onSubmit={handleCreateCol}
            className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-5"
          >
            <div className="flex items-center gap-2">
              <FolderPlus className="h-4 w-4 text-[#E33529]" />
              <h2 className="font-mono text-xs font-semibold uppercase text-[#1C1B1A]">
                Create a Shareable Themed Collection
              </h2>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-12">
              <input
                type="text"
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="Collection name (e.g. Rainy Day Masterpieces)"
                className="h-10 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 text-sm text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529] focus:outline-none md:col-span-4"
              />
              <input
                type="text"
                value={newColDesc}
                onChange={(e) => setNewColDesc(e.target.value)}
                placeholder="Short editorial note for anyone you share this list with…"
                className="h-10 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 text-sm text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529] focus:outline-none md:col-span-6"
              />
              <button
                type="submit"
                className="h-10 rounded-sm bg-[#E33529] font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer md:col-span-2"
              >
                Create List
              </button>
            </div>
          </form>

          {/* Existing Collections */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {collections.map((col) => (
              <article
                key={col.id}
                className="flex flex-col justify-between rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-5 shadow-[5px_5px_0_0_#1C1B1A]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-3xl uppercase leading-none text-[#1C1B1A]">
                        {col.name}
                      </h3>
                      {col.description && (
                        <p className="mt-1.5 text-sm text-[#45433E]">
                          {col.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyShareLink(col)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#1C1B1A] px-3 font-mono text-[11px] font-semibold uppercase text-[#F3F3E9] hover:bg-[#E33529] cursor-pointer"
                      >
                        {copiedColId === col.id ? (
                          <>
                            <Check className="h-3 w-3" />
                            Copied URL
                          </>
                        ) : (
                          <>
                            <Share2 className="h-3 w-3" />
                            Share Link
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteCollection(col.id)}
                        aria-label={`Delete collection ${col.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#1C1B1A]/30 text-[#6B6862] hover:border-[#E33529] hover:bg-[#E33529] hover:text-[#F3F3E9] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Items inside Collection */}
                  {col.items.length === 0 ? (
                    <p className="mt-4 font-mono text-xs text-[#6B6862]">
                      No anime added yet — pick a title from your watchlist below or from any Watch page.
                    </p>
                  ) : (
                    <div className="mt-4 divide-y divide-[#1C1B1A]/12 border-t border-[#1C1B1A]/15">
                      {col.items.map((item) => (
                        <div
                          key={item.anilistId}
                          className="flex items-center justify-between gap-3 py-2.5"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onWatch(item.anilistId, 1, preferences.preferredLang)
                            }
                            className="flex min-w-0 items-center gap-3 text-left cursor-pointer group"
                          >
                            <AnimePoster
                              src={item.poster}
                              title={item.title}
                              className="h-12 w-9 shrink-0 border border-[#1C1B1A]/20"
                            />
                            <span className="truncate text-sm font-semibold text-[#1C1B1A] group-hover:text-[#E33529]">
                              {item.title}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onRemoveFromCollection(col.id, item.anilistId)}
                            aria-label={`Remove ${item.title} from ${col.name}`}
                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-[#6B6862] hover:text-[#E33529] cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Add from Watchlist quick selector */}
                {watchlist.length > 0 && (
                  <div className="mt-4 border-t border-[#1C1B1A]/15 pt-3">
                    <select
                      aria-label={`Add anime to ${col.name}`}
                      defaultValue=""
                      onChange={(e) => {
                        const id = Number(e.target.value);
                        const found = watchlist.find((w) => w.anilistId === id);
                        if (found) {
                          playStampThump();
                          onAddToCollection(col.id, {
                            anilistId: found.anilistId,
                            title: found.title,
                            poster: found.poster,
                          });
                        }
                        e.target.value = '';
                      }}
                      className="h-8 w-full rounded-sm border border-[#1C1B1A]/30 bg-[#F3F3E9] px-2.5 font-mono text-xs text-[#1C1B1A] cursor-pointer"
                    >
                      <option value="">+ Add a tracked anime to this collection…</option>
                      {watchlist.map((w) => (
                        <option key={w.anilistId} value={w.anilistId}>
                          {w.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: WATCH HISTORY & VIEWER PREFERENCES */}
      {tab === 'history' && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Viewer Preferences */}
          <section
            aria-label="Viewer preferences"
            className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-5 lg:col-span-5 self-start"
          >
            <div className="flex items-center gap-2 border-b border-[#1C1B1A]/15 pb-3">
              <SlidersHorizontal className="h-4 w-4 text-[#E33529]" />
              <h2 className="font-mono text-xs font-semibold uppercase text-[#1C1B1A]">
                Viewer &amp; Regional Preferences
              </h2>
            </div>

            <div className="mt-4 space-y-4">
              <label className="block">
                <span className="font-mono text-[11px] font-semibold uppercase text-[#6B6862]">
                  Default Audio / Subtitle Track (Configurable)
                </span>
                <select
                  value={preferences.preferredLang}
                  onChange={(e) =>
                    onUpdatePreferences({ preferredLang: e.target.value as AudioLang })
                  }
                  className="mt-1.5 h-10 w-full rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
                >
                  <option value="sub">Japanese Audio + English Subtitles (Default)</option>
                  <option value="dub">English Dub</option>
                  <option value="hindi">Hindi Audio (Routed via VidNest)</option>
                  <option value="vostfr">VOSTFR (French Subtitles)</option>
                </select>
              </label>

              <label className="block">
                <span className="font-mono text-[11px] font-semibold uppercase text-[#6B6862]">
                  Airing Schedule Clock
                </span>
                <select
                  value={preferences.scheduleTimezone}
                  onChange={(e) =>
                    onUpdatePreferences({
                      scheduleTimezone: e.target.value as 'IST' | 'LOCAL',
                    })
                  }
                  className="mt-1.5 h-10 w-full rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
                >
                  <option value="IST">India Standard Time (IST · Asia/Kolkata)</option>
                  <option value="LOCAL">Device Local Timezone</option>
                </select>
              </label>

              <div className="space-y-2.5 border-t border-[#1C1B1A]/15 pt-4">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold text-[#1C1B1A]">Low-Data Mode</p>
                    <p className="text-xs text-[#6B6862]">
                      Lightweight interface, disables hover previews &amp; heavy motion
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.lowDataMode}
                    onChange={(e) =>
                      onUpdatePreferences({ lowDataMode: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#E33529]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold text-[#1C1B1A]">Spoiler Protection</p>
                    <p className="text-xs text-[#6B6862]">
                      Hide episode titles for unwatched episodes in Watch
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.spoilerProtection}
                    onChange={(e) =>
                      onUpdatePreferences({ spoilerProtection: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#E33529]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold text-[#1C1B1A]">Auto-Skip Intro</p>
                    <p className="text-xs text-[#6B6862]">
                      Enable auto-skip where supported by the player host
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.autoSkipIntro}
                    onChange={(e) =>
                      onUpdatePreferences({ autoSkipIntro: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#E33529]"
                  />
                </label>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <div>
                    <p className="text-sm font-semibold text-[#1C1B1A]">Tactile UI Sound</p>
                    <p className="text-xs text-[#6B6862]">
                      Soft mechanical clicks and rubber-stamp audio feedback
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleSfxMuted()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#1C1B1A] bg-[#F3F3E9] px-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A] cursor-pointer"
                  >
                    {sfxMuted ? (
                      <>
                        <VolumeX className="h-3.5 w-3.5" />
                        Muted
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5 text-[#E33529]" />
                        On
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Right: Watch History */}
          <section aria-label="Watch history" className="lg:col-span-7">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-display text-3xl uppercase text-[#1C1B1A]">
                CONTINUE WATCHING HISTORY ({history.length})
              </h2>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={onClearHistory}
                  className="inline-flex h-9 items-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A] hover:border-[#E33529] hover:bg-[#E33529] hover:text-[#F3F3E9] cursor-pointer"
                >
                  Clear History
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-12 text-center">
                <Play className="mx-auto h-6 w-6 text-[#E33529]" aria-hidden="true" />
                <p className="mt-3 font-hand text-2xl text-[#E33529]">fresh reel</p>
                <p className="mt-1 font-display text-2xl uppercase text-[#1C1B1A]">
                  NO RECENT PLAYBACK YET
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {history.map((item) => {
                  const pct =
                    item.duration > 0
                      ? Math.min(100, Math.round((item.currentTime / item.duration) * 100))
                      : 0;
                  return (
                    <div
                      key={item.anilistId}
                      className="flex items-center gap-4 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onWatch(
                            item.anilistId,
                            item.episode,
                            item.lang,
                            Math.floor(item.currentTime)
                          )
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
                          Ep {item.episode}
                          {item.totalEpisodes > 0 ? ` / ${item.totalEpisodes}` : ''} ·{' '}
                          {item.lang.toUpperCase()}
                        </p>

                        <div className="mt-2.5 flex items-center gap-2.5">
                          <div className="h-1.5 flex-1 overflow-hidden bg-[#1C1B1A]/12">
                            <div
                              className="h-full bg-[#E33529]"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-[#6B6862] tabular-nums">
                            {formatClock(item.currentTime)} / {formatClock(item.duration)}
                          </span>
                        </div>

                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onWatch(
                                item.anilistId,
                                item.episode,
                                item.lang,
                                Math.floor(item.currentTime)
                              )
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#E33529] px-3 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            Resume
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveHistory(item.anilistId)}
                            className="inline-flex h-8 items-center gap-1 rounded-sm border border-[#1C1B1A]/35 px-2.5 font-mono text-xs text-[#6B6862] hover:border-[#1C1B1A] hover:text-[#1C1B1A] cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
