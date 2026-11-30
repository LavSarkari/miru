import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellRing,
  CheckCircle2,
  Code2,
  ExternalLink,
  Eye,
  EyeOff,
  FastForward,
  FolderPlus,
  Maximize2,
  Pause,
  Play,
  RectangleHorizontal,
  RefreshCw,
  Rewind,
  Server,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  Subtitles,
} from 'lucide-react';
import {
  formatClock,
  formatRuntime,
  getSeriesDetail,
} from '../services/anipmApi';
import { classifyEpisode } from '../utils/episodeIntelligence';
import { playDialTick, playStampThump } from '../utils/soundFx';
import {
  STREAM_SERVERS,
  getDefaultServerId,
  getNextFailoverServer,
  getServerById,
  isSandboxedFrame,
  type StreamServerId,
} from '../services/streamServers';
import { useAnipmPlayer } from '../hooks/useAnipmPlayer';
import type {
  AnimeCollection,
  AnimeSeries,
  AnimeTitle,
  AudioLang,
  CollectionItemRef,
  EpisodeSkipRange,
  SavedTitle,
  SubtitleStyle,
  ViewerPreferences,
  WatchProgress,
  WatchStatus,
} from '../types/anipm';
import { AnimePoster } from './AnimePoster';

interface WatchViewProps {
  anilistId: number;
  initialEpisode: number;
  initialLang: AudioLang;
  initialStart?: number;
  savedProgress: WatchProgress | null;
  trackedEntry: SavedTitle | null;
  isFollowed: boolean;
  collections: AnimeCollection[];
  preferences: ViewerPreferences;
  getSkipRange: (anilistId: number, episode: number) => EpisodeSkipRange;
  onSetSkipRange: (anilistId: number, episode: number, range: EpisodeSkipRange) => void;
  onSetAnimeStatus: (anime: AnimeTitle, status: WatchStatus) => void;
  onSetAnimeRating: (anilistId: number, rating: number | null) => void;
  onRemoveFromWatchlist: (anime: AnimeTitle) => void;
  onToggleFollow: (item: {
    anilistId: number;
    title: string;
    poster: string | null;
    nextEpisode?: number;
  }) => void;
  onAddToCollection: (collectionId: string, item: CollectionItemRef) => void;
  onUpdatePreferences: (patch: Partial<ViewerPreferences>) => void;
  onUpdateSubtitleStyle: (patch: Partial<SubtitleStyle>) => void;
  onRecordProgress: (entry: {
    anilistId: number;
    title: string;
    poster: string | null;
    episode: number;
    totalEpisodes: number;
    lang: AudioLang;
    currentTime: number;
    duration: number;
  }) => void;
  onSyncRoute: (anilistId: number, episode: number, lang: AudioLang) => void;
  onOpenStudio: (anilistId: number, episode: number, lang: AudioLang) => void;
  onBack: () => void;
}

type RecoveryPhase = 'idle' | 'detecting' | 'recovered' | 'exhausted';
type EpisodeFilter = 'all' | 'canon' | 'non-canon';

const ACCENT_SWATCHES = [
  { hex: '#E33529', name: 'Cinnabar' },
  { hex: '#F2A900', name: 'Marigold' },
  { hex: '#2B52D9', name: 'Cobalt' },
  { hex: '#10B981', name: 'Emerald' },
  { hex: '#1C1B1A', name: 'Ink' },
];

const SUBTITLE_COLORS = ['#FFFFFF', '#FDE047', '#67E8F9', '#FCA5A5'];

const BUCKET_SIZE = 50;

export function WatchView({
  anilistId,
  initialEpisode,
  initialLang,
  initialStart,
  savedProgress,
  trackedEntry,
  isFollowed,
  collections,
  preferences,
  getSkipRange,
  onSetSkipRange,
  onSetAnimeStatus,
  onSetAnimeRating,
  onRemoveFromWatchlist,
  onToggleFollow,
  onAddToCollection,
  onUpdatePreferences,
  onUpdateSubtitleStyle,
  onRecordProgress,
  onSyncRoute,
  onOpenStudio,
  onBack,
}: WatchViewProps) {
  const inSandbox = useMemo(() => isSandboxedFrame(), []);

  const [series, setSeries] = useState<AnimeSeries | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [episode, setEpisode] = useState(initialEpisode);
  const [lang, setLang] = useState<AudioLang>(initialLang);
  const [hardsub, setHardsub] = useState(false);
  const [accentColor, setAccentColor] = useState('#E33529');
  const [theaterMode, setTheaterMode] = useState(false);
  const [bucketIndex, setBucketIndex] = useState(0);
  const [jumpInput, setJumpInput] = useState('');
  const [epFilter, setEpFilter] = useState<EpisodeFilter>('all');

  // Panels
  const [subtitlePanelOpen, setSubtitlePanelOpen] = useState(false);
  const [skipEditorOpen, setSkipEditorOpen] = useState(false);
  const [collectionFeedback, setCollectionFeedback] = useState<string | null>(null);

  // Smart Source Recovery state
  const [serverId, setServerId] = useState<StreamServerId>(() =>
    getDefaultServerId(null, initialLang)
  );
  const [failedServers, setFailedServers] = useState<StreamServerId[]>([]);
  const [recoveryPhase, setRecoveryPhase] = useState<RecoveryPhase>(() =>
    inSandbox ? 'recovered' : 'idle'
  );
  const [failoverNotice, setFailoverNotice] = useState<string | null>(() => {
    if (initialLang === 'hindi') {
      return 'Hindi audio routed to VidNest automatically. Episode & language track carried.';
    }
    if (inSandbox) {
      return 'Sandboxed preview detected — Miru smart-routed playback to VidNest. You can switch sources anytime.';
    }
    return null;
  });

  const [iframeConfig, setIframeConfig] = useState(() => ({
    anilistId,
    episode: initialEpisode,
    lang: initialLang,
    start:
      initialStart ??
      (savedProgress && savedProgress.episode === initialEpisode
        ? Math.floor(savedProgress.currentTime)
        : 0),
    nonce: 0,
  }));

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastSavedAtRef = useRef(0);

  const activeServer = useMemo(() => getServerById(serverId), [serverId]);
  const skipRange = useMemo(
    () => getSkipRange(anilistId, episode),
    [getSkipRange, anilistId, episode]
  );

  // Skip editor local draft
  const [draftSkip, setDraftSkip] = useState<EpisodeSkipRange>(skipRange);
  useEffect(() => {
    setDraftSkip(skipRange);
  }, [skipRange]);

  useEffect(() => {
    setEpisode(initialEpisode);
    setLang(initialLang);
    setBucketIndex(Math.floor(Math.max(0, initialEpisode - 1) / BUCKET_SIZE));
    setFailedServers([]);
    setServerId(getDefaultServerId(null, initialLang));
    setIframeConfig((prev) => ({
      anilistId,
      episode: initialEpisode,
      lang: initialLang,
      start: initialStart ?? 0,
      nonce: prev.nonce + 1,
    }));
  }, [anilistId, initialEpisode, initialLang, initialStart]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    getSeriesDetail(anilistId, controller.signal)
      .then((data) => {
        setSeries(data);
        if (data.episodeList.length > 0) {
          const match = data.episodeList.find((e) => e.number === initialEpisode);
          if (!match) {
            setEpisode(data.episodeList[0].number);
          }
        }
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err.message || 'Unable to load series details.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [anilistId, initialEpisode]);

  const embedUrl = useMemo(() => {
    const built = activeServer.buildUrl({
      anilistId: iframeConfig.anilistId,
      malId: series?.malId ?? null,
      episode: iframeConfig.episode,
      lang: iframeConfig.lang,
      start: iframeConfig.start,
      accentColor,
      hardsub,
      autoplay: false,
    });
    if (built) return built;
    const fallback = getServerById('vidnest');
    return (
      fallback.buildUrl({
        anilistId: iframeConfig.anilistId,
        malId: series?.malId ?? null,
        episode: iframeConfig.episode,
        lang: iframeConfig.lang,
        start: iframeConfig.start,
        accentColor,
        hardsub,
        autoplay: false,
      }) ?? `https://vidnest.fun/anime/${iframeConfig.anilistId}/${iframeConfig.episode}/sub`
    );
  }, [activeServer, iframeConfig, series?.malId, accentColor, hardsub]);

  const handleTimeUpdate = useCallback(
    (time: number, duration: number) => {
      if (!series || time < 3) return;
      const now = Date.now();
      if (now - lastSavedAtRef.current < 4000) return;
      lastSavedAtRef.current = now;
      onRecordProgress({
        anilistId: series.anilistId,
        title: series.title,
        poster: series.poster,
        episode,
        totalEpisodes: series.episodes.total || series.episodeList.length,
        lang,
        currentTime: time,
        duration,
      });
    },
    [series, episode, lang, onRecordProgress]
  );

  // Record episode open even for third-party embeds that don't emit timeupdate
  useEffect(() => {
    if (!series) return;
    if (activeServer.supportsTwoWaySdk) return;
    const timer = setTimeout(() => {
      onRecordProgress({
        anilistId: series.anilistId,
        title: series.title,
        poster: series.poster,
        episode,
        totalEpisodes: series.episodes.total || series.episodeList.length,
        lang,
        currentTime: savedProgress && savedProgress.episode === episode ? savedProgress.currentTime : 0,
        duration: savedProgress?.duration || (series.durationMinutes ? series.durationMinutes * 60 : 1440),
      });
    }, 3500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series?.anilistId, episode, lang, activeServer.supportsTwoWaySdk]);

  const handlePlayerEpisodeChange = useCallback(
    (nextEp: number, nextLang?: 'sub' | 'dub') => {
      setEpisode(nextEp);
      setBucketIndex(Math.floor(Math.max(0, nextEp - 1) / BUCKET_SIZE));
      if (nextLang) {
        setLang(nextLang);
      }
      onSyncRoute(anilistId, nextEp, nextLang ?? lang);
    },
    [anilistId, lang, onSyncRoute]
  );

  const triggerSmartRecovery = useCallback(
    (reason: string, code?: string) => {
      setRecoveryPhase('detecting');
      setFailedServers((prev) => {
        const nextFailed = prev.includes(serverId) ? prev : [...prev, serverId];
        const skipList: StreamServerId[] =
          code === 'sandboxed'
            ? [...nextFailed, 'anipm-pk', 'anipm']
            : nextFailed;

        const nextServer = getNextFailoverServer(
          serverId,
          series?.malId ?? null,
          skipList
        );
        if (nextServer) {
          setServerId(nextServer.id);
          setRecoveryPhase('recovered');
          const continuityNote = nextServer.preservesTimestamp
            ? 'Playback position & subtitle preferences carried.'
            : 'Episode & audio track carried (provider iframe starts from 0:00).';
          setFailoverNotice(
            `${activeServer.label} failed (${reason}) → Switched to ${nextServer.label}. ${continuityNote}`
          );
          setIframeConfig((cfg) => ({
            ...cfg,
            episode,
            lang: lang === 'hindi' && !nextServer.supportsHindi ? 'sub' : lang,
            start: nextServer.preservesTimestamp ? Math.floor(playerState.currentTime || 0) : 0,
            nonce: cfg.nonce + 1,
          }));
        } else {
          setRecoveryPhase('exhausted');
          setFailoverNotice(
            `All available servers reported issues (${reason}). Reset failed list or open in a fresh browser tab.`
          );
        }
        return nextFailed;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeServer.label, episode, lang, series?.malId, serverId]
  );

  const handleFatalPlayerError = useCallback(
    (code: string, message: string) => {
      triggerSmartRecovery(
        code === 'sandboxed' ? 'sandboxed frame' : message,
        code
      );
    },
    [triggerSmartRecovery]
  );

  const { connected, playerState, lastError, controls } = useAnipmPlayer({
    iframeRef,
    embedKey: `${serverId}-${iframeConfig.anilistId}-${iframeConfig.nonce}`,
    enabled: activeServer.supportsTwoWaySdk,
    onTimeUpdate: handleTimeUpdate,
    onEpisodeChange: handlePlayerEpisodeChange,
    onFatalError: handleFatalPlayerError,
  });

  useEffect(() => {
    if (typeof playerState.theater === 'boolean') {
      setTheaterMode(playerState.theater);
    }
  }, [playerState.theater]);

  const currentEpisodeMeta = useMemo(
    () => series?.episodeList.find((e) => e.number === episode) ?? null,
    [series, episode]
  );

  const selectServer = (nextId: StreamServerId) => {
    playDialTick(560);
    const nextSrv = getServerById(nextId);
    setServerId(nextId);
    setRecoveryPhase('idle');
    const carryMsg = nextSrv.preservesTimestamp
      ? `Switched to ${nextSrv.label} — exact timestamp preserved.`
      : `Switched to ${nextSrv.label} — episode & audio track carried (provider controls seek & captions).`;
    setFailoverNotice(carryMsg);
    setIframeConfig((prev) => ({
      ...prev,
      episode,
      lang: lang === 'hindi' && !nextSrv.supportsHindi ? 'sub' : lang,
      start: nextSrv.preservesTimestamp ? Math.floor(playerState.currentTime || 0) : 0,
      nonce: prev.nonce + 1,
    }));
  };

  const selectEpisode = (epNum: number) => {
    playDialTick(500);
    setEpisode(epNum);
    setBucketIndex(Math.floor(Math.max(0, epNum - 1) / BUCKET_SIZE));
    onSyncRoute(anilistId, epNum, lang);

    if (activeServer.supportsTwoWaySdk && connected && lang !== 'hindi') {
      controls.loadEpisode(epNum, {
        lang: lang === 'dub' ? 'dub' : 'sub',
        start: 0,
      });
    } else {
      setIframeConfig((prev) => ({
        ...prev,
        episode: epNum,
        lang,
        start: 0,
        nonce: prev.nonce + 1,
      }));
    }
  };

  const selectLanguage = (nextLang: AudioLang) => {
    playDialTick(540);
    setLang(nextLang);
    onSyncRoute(anilistId, episode, nextLang);

    // If viewer selects Hindi and current server doesn't support Hindi, route to VidNest cleanly
    if (nextLang === 'hindi' && !activeServer.supportsHindi) {
      setServerId('vidnest');
      setRecoveryPhase('recovered');
      setFailoverNotice(
        'Hindi audio selected — switched automatically to VidNest (Hindi-capable host).'
      );
      setIframeConfig((prev) => ({
        ...prev,
        episode,
        lang: 'hindi',
        start: 0,
        nonce: prev.nonce + 1,
      }));
      return;
    }

    if (
      activeServer.supportsTwoWaySdk &&
      connected &&
      nextLang !== 'vostfr' &&
      nextLang !== 'hindi'
    ) {
      controls.setLanguage(nextLang);
    } else {
      setIframeConfig((prev) => ({
        ...prev,
        episode,
        lang: nextLang,
        start: activeServer.preservesTimestamp ? Math.floor(playerState.currentTime || 0) : 0,
        nonce: prev.nonce + 1,
      }));
    }
  };

  const handleToggleHardsub = () => {
    const next = !hardsub;
    setHardsub(next);
    if (activeServer.supportsTwoWaySdk && connected) {
      controls.setHardsub(next);
    } else if (activeServer.supportsTwoWaySdk) {
      setIframeConfig((prev) => ({ ...prev, nonce: prev.nonce + 1 }));
    }
  };

  const handleToggleTheater = () => {
    const next = !theaterMode;
    setTheaterMode(next);
    if (activeServer.supportsTwoWaySdk && connected) {
      controls.setTheater(next);
    }
  };

  const handleAccentChange = (hex: string) => {
    setAccentColor(hex);
    if (activeServer.supportsTwoWaySdk && connected) {
      controls.setAccent(hex);
    }
  };

  const handleSkipIntro = () => {
    playDialTick(640);
    if (activeServer.supportsTwoWaySdk && connected) {
      controls.seek(skipRange.introEnd);
    } else {
      setFailoverNotice(
        `Intro ends around ${formatClock(skipRange.introEnd)}. Scrub to ${formatClock(skipRange.introEnd)} inside ${activeServer.label} (third-party iframes block external seek).`
      );
    }
  };

  const handleSkipOutro = () => {
    playDialTick(640);
    if (nextEp) {
      selectEpisode(nextEp.number);
    } else if (activeServer.supportsTwoWaySdk && connected) {
      controls.seek(skipRange.outroStart);
    }
  };

  const handleSaveSkipRange = (e: React.FormEvent) => {
    e.preventDefault();
    playStampThump();
    onSetSkipRange(anilistId, episode, {
      introStart: Math.max(0, Math.floor(draftSkip.introStart)),
      introEnd: Math.max(10, Math.floor(draftSkip.introEnd)),
      outroStart: Math.max(60, Math.floor(draftSkip.outroStart)),
    });
    setSkipEditorOpen(false);
    setFailoverNotice(
      `Saved community OP/ED timestamps for Ep ${episode} (${formatClock(draftSkip.introStart)}–${formatClock(draftSkip.introEnd)}).`
    );
  };

  const episodeList = series?.episodeList ?? [];

  // Highest watched episode for Spoiler Protection
  const highestWatched = Math.max(
    episode,
    trackedEntry?.episodesWatched ?? 0,
    savedProgress?.episode ?? 0
  );

  // Enrich episodes with Episode Intelligence
  const enrichedEpisodes = useMemo(
    () =>
      episodeList.map((ep, idx) => ({
        ep,
        intel: classifyEpisode(ep, idx, episodeList.length),
      })),
    [episodeList]
  );

  const filteredEpisodes = useMemo(() => {
    if (epFilter === 'all') return enrichedEpisodes;
    if (epFilter === 'canon') {
      return enrichedEpisodes.filter(
        ({ intel }) => intel.kind === 'canon' || intel.kind === 'finale'
      );
    }
    return enrichedEpisodes.filter(
      ({ intel }) =>
        intel.kind === 'recap' || intel.kind === 'filler' || intel.kind === 'special'
    );
  }, [enrichedEpisodes, epFilter]);

  const totalBuckets = Math.max(1, Math.ceil(filteredEpisodes.length / BUCKET_SIZE));
  const safeBucket = Math.min(bucketIndex, totalBuckets - 1);
  const visibleEpisodes = filteredEpisodes.slice(
    safeBucket * BUCKET_SIZE,
    (safeBucket + 1) * BUCKET_SIZE
  );

  const currentIdx = episodeList.findIndex((e) => e.number === episode);
  const prevEp = currentIdx > 0 ? episodeList[currentIdx - 1] : null;
  const nextEp =
    currentIdx >= 0 && currentIdx < episodeList.length - 1
      ? episodeList[currentIdx + 1]
      : null;

  const canDub = currentEpisodeMeta ? currentEpisodeMeta.available.dub : true;
  const canSub = currentEpisodeMeta ? currentEpisodeMeta.available.sub : true;
  const hasHardsubOption =
    activeServer.supportsTwoWaySdk &&
    (currentEpisodeMeta
      ? lang === 'dub'
        ? currentEpisodeMeta.available.dubHard
        : currentEpisodeMeta.available.subHard
      : false);

  const duration = playerState.duration || currentEpisodeMeta?.runtimeSeconds || 0;
  const currentTime = playerState.currentTime || 0;

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(jumpInput.trim());
    if (!Number.isFinite(parsed) || parsed < 1) return;
    const target = episodeList.find((item) => item.number === parsed);
    if (target) {
      selectEpisode(target.number);
      setJumpInput('');
    }
  };

  const langLabel =
    lang === 'hindi'
      ? 'Hindi Audio'
      : lang === 'vostfr'
        ? 'VOSTFR'
        : lang === 'dub'
          ? 'English Dub'
          : 'Japanese Sub';

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-8 sm:px-6 lg:px-10">
      {/* Editorial Screening Room Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b-2 border-[#1C1B1A] pb-5">
        <div className="flex min-w-0 items-center gap-3.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 items-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3.5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl uppercase leading-none text-[#1C1B1A] sm:text-3xl">
              {series?.title ?? `Anime #${anilistId}`}
            </h1>
            <p className="mt-1 font-mono text-xs text-[#6B6862] tabular-nums truncate">
              Ep {String(episode).padStart(2, '0')}
              {currentEpisodeMeta?.title ? ` — ${currentEpisodeMeta.title}` : ''}
              {' · '}
              {langLabel}
              {' · '}
              {activeServer.label}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {series && (
            <>
              {/* Universal Watchlist Status Selector */}
              <select
                aria-label="Universal watchlist status"
                value={trackedEntry?.status ?? 'none'}
                onChange={(e) => {
                  const val = e.target.value;
                  playStampThump();
                  if (val === 'none') {
                    onRemoveFromWatchlist(series);
                  } else {
                    onSetAnimeStatus(series, val as WatchStatus);
                  }
                }}
                className={`h-10 rounded-sm border-[1.5px] border-[#1C1B1A] px-3 font-mono text-xs font-semibold uppercase cursor-pointer ${
                  trackedEntry
                    ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                    : 'bg-[#FAF9F3] text-[#1C1B1A]'
                }`}
              >
                <option value="none">+ Track Status</option>
                <option value="watching">Watching</option>
                <option value="completed">Completed</option>
                <option value="planned">Planned</option>
                <option value="dropped">Dropped</option>
              </select>

              {trackedEntry && (
                <select
                  aria-label="Personal score"
                  value={trackedEntry.userRating ?? ''}
                  onChange={(e) =>
                    onSetAnimeRating(
                      series.anilistId,
                      e.target.value ? Number(e.target.value) : null
                    )
                  }
                  className="h-10 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-2.5 font-mono text-xs font-semibold text-[#1C1B1A] cursor-pointer"
                >
                  <option value="">Rate —/10</option>
                  {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      ★ {n}/10
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => {
                  playStampThump();
                  onToggleFollow({
                    anilistId: series.anilistId,
                    title: series.title,
                    poster: series.poster,
                    nextEpisode: episode + 1,
                  });
                }}
                className={`inline-flex h-10 items-center gap-1.5 rounded-sm border-[1.5px] px-3 font-mono text-xs font-semibold uppercase whitespace-nowrap shrink-0 cursor-pointer ${
                  isFollowed
                    ? 'border-[#E33529] bg-[#E33529] text-[#F3F3E9]'
                    : 'border-[#1C1B1A] bg-[#FAF9F3] text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9]'
                }`}
              >
                {isFollowed ? (
                  <>
                    <BellRing className="h-3.5 w-3.5" />
                    Following
                  </>
                ) : (
                  <>
                    <Bell className="h-3.5 w-3.5" />
                    Follow
                  </>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onOpenStudio(anilistId, episode, lang)}
            className="inline-flex h-10 items-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:border-[#E33529] hover:bg-[#E33529] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Code2 className="h-3.5 w-3.5" />
            Embed
          </button>
        </div>
      </div>

      {/* Main Screening Stage + Episode Reel */}
      <div
        className={`grid grid-cols-1 gap-7 ${
          theaterMode ? '' : 'lg:grid-cols-12 lg:items-start'
        }`}
      >
        {/* Left: Bold Ink-Framed 16:9 Viewport + Tactile Control Deck */}
        <div className={theaterMode ? 'w-full' : 'lg:col-span-8 xl:col-span-9'}>
          <div className="overflow-hidden rounded-sm border-2 border-[#1C1B1A] bg-[#1C1B1A] shadow-[7px_7px_0_0_#1C1B1A]">
            <iframe
              key={`${serverId}-${iframeConfig.anilistId}-${iframeConfig.nonce}`}
              ref={iframeRef}
              src={embedUrl}
              title={`${series?.title ?? `Anime ${anilistId}`}, Episode ${episode} (${activeServer.label})`}
              onLoad={() => controls.handshake()}
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media; screen-wake-lock"
              allowFullScreen
              referrerPolicy="origin"
              className="block aspect-video w-full border-0"
            />
          </div>

          {/* Unified Editorial Control Deck */}
          <div className="mt-5 divide-y divide-[#1C1B1A]/15 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3]">
            {/* Tier 1: Smart Source Recovery & 5-Server Switcher */}
            <div className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[#6B6862]">
                    <Server className="h-3.5 w-3.5 text-[#E33529]" />
                    Source
                  </span>

                  <div
                    role="group"
                    aria-label="Streaming server selection"
                    className="inline-flex flex-wrap items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] p-1"
                  >
                    {STREAM_SERVERS.map((srv) => {
                      const unavailable = srv.requiresMalId && !series?.malId;
                      const active = srv.id === serverId;
                      const hadError = failedServers.includes(srv.id);
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          disabled={unavailable}
                          onClick={() => selectServer(srv.id)}
                          title={
                            unavailable
                              ? 'Waiting for MyAnimeList ID'
                              : !srv.sandboxSafe && inSandbox
                                ? `${srv.label} requires an unsandboxed tab`
                                : `Stream via ${srv.hostLabel}`
                          }
                          className={`h-8 rounded-sm px-2.5 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-35 ${
                            active
                              ? 'bg-[#E33529] text-[#F3F3E9]'
                              : hadError
                                ? 'text-[#A09C92] line-through hover:text-[#1C1B1A]'
                                : 'text-[#1C1B1A] hover:bg-[#1C1B1A]/8'
                          }`}
                        >
                          {srv.label}
                          {srv.supportsHindi ? ' · HI' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      playDialTick(620);
                      triggerSmartRecovery('viewer reported dead/buffering stream');
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-[#1C1B1A] px-3 font-mono text-xs font-semibold uppercase text-[#F3F3E9] transition-colors hover:bg-[#E33529] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Smart Recover
                  </button>

                  {failedServers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setFailedServers([]);
                        setRecoveryPhase('idle');
                        setFailoverNotice('Reset failed source list.');
                      }}
                      className="inline-flex h-9 items-center rounded-sm border border-[#1C1B1A]/30 px-2.5 font-mono text-[11px] uppercase text-[#6B6862] hover:border-[#1C1B1A] hover:text-[#1C1B1A] cursor-pointer"
                    >
                      Reset
                    </button>
                  )}

                  {inSandbox && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A]/35 px-3 font-mono text-xs font-semibold uppercase text-[#6B6862] transition-colors hover:border-[#1C1B1A] hover:text-[#1C1B1A] whitespace-nowrap shrink-0"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Tab
                    </a>
                  )}
                </div>
              </div>

              {/* Honest Source Recovery & Continuity Readout */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1C1B1A]/10 pt-3 text-xs">
                <div className="flex items-center gap-2 font-mono text-[11px] text-[#45433E]">
                  {recoveryPhase === 'exhausted' ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#E33529]" />
                  ) : recoveryPhase === 'recovered' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#1C1B1A]" />
                  )}
                  <span>
                    {failoverNotice ??
                      (activeServer.preservesTimestamp
                        ? `Two-way SDK ready on ${activeServer.label}: exact timestamp & subtitle sync preserved.`
                        : `Active on ${activeServer.label}: episode & audio track synced; seek & captions stay inside provider iframe.`)}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[#6B6862] tabular-nums shrink-0">
                  {activeServer.preservesTimestamp
                    ? 'Exact Timestamp Sync'
                    : 'Episode + Track Sync'}
                </span>
              </div>
            </div>

            {/* Tier 2: Transport, Skip Intro/Outro & Audio Track Controls */}
            <div className="p-4">
              {activeServer.supportsTwoWaySdk && (
                <div className="mb-4 flex items-center gap-3">
                  <span className="w-12 shrink-0 font-mono text-xs font-medium text-[#1C1B1A] tabular-nums">
                    {formatClock(currentTime)}
                  </span>
                  <input
                    type="range"
                    aria-label="Seek playback position"
                    min={0}
                    max={Math.max(1, Math.floor(duration))}
                    value={Math.min(
                      Math.floor(currentTime),
                      Math.max(1, Math.floor(duration))
                    )}
                    disabled={!connected || duration <= 0}
                    onChange={(e) => controls.seek(Number(e.target.value))}
                    className="h-1.5 flex-1 cursor-pointer accent-[#E33529] disabled:cursor-not-allowed disabled:opacity-40"
                  />
                  <span className="w-12 shrink-0 text-right font-mono text-xs text-[#6B6862] tabular-nums">
                    {formatClock(duration)}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeServer.supportsTwoWaySdk && (
                    <>
                      <button
                        type="button"
                        onClick={() => controls.togglePlay()}
                        disabled={!connected}
                        className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-[#E33529] px-3.5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] transition-colors hover:bg-[#1C1B1A] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {playerState.paused ? (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            Play
                          </>
                        ) : (
                          <>
                            <Pause className="h-3.5 w-3.5 fill-current" />
                            Pause
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => controls.seekBy(-10)}
                        disabled={!connected}
                        aria-label="Rewind 10 seconds"
                        className="inline-flex h-9 items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A]/30 bg-[#F3F3E9] px-2.5 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
                      >
                        <Rewind className="h-3.5 w-3.5" />
                        -10s
                      </button>

                      <button
                        type="button"
                        onClick={() => controls.seekBy(30)}
                        disabled={!connected}
                        aria-label="Skip forward 30 seconds"
                        className="inline-flex h-9 items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A]/30 bg-[#F3F3E9] px-2.5 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
                      >
                        <FastForward className="h-3.5 w-3.5" />
                        +30s
                      </button>

                      <div className="mx-1 h-5 w-px bg-[#1C1B1A]/15" aria-hidden="true" />
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => prevEp && selectEpisode(prevEp.number)}
                    disabled={!prevEp}
                    aria-label="Previous episode"
                    className="inline-flex h-9 items-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] disabled:opacity-35 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                    Prev Ep
                  </button>

                  <button
                    type="button"
                    onClick={() => nextEp && selectEpisode(nextEp.number)}
                    disabled={!nextEp}
                    aria-label="Next episode"
                    className="inline-flex h-9 items-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] disabled:opacity-35 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Next Ep
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleSkipIntro}
                    title={`Intro: ${formatClock(skipRange.introStart)} – ${formatClock(skipRange.introEnd)}`}
                    className="inline-flex h-9 items-center gap-1 rounded-sm border-[1.5px] border-[#E33529]/50 bg-[#E33529]/8 px-2.5 font-mono text-xs font-semibold uppercase text-[#E33529] transition-colors hover:bg-[#E33529] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Skip OP ({formatClock(skipRange.introEnd)})
                  </button>

                  <button
                    type="button"
                    onClick={() => setSkipEditorOpen((v) => !v)}
                    className="inline-flex h-9 items-center rounded-sm border border-[#1C1B1A]/25 px-2.5 font-mono text-[11px] uppercase text-[#6B6862] hover:border-[#1C1B1A] hover:text-[#1C1B1A] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {skipEditorOpen ? 'Close Timestamps' : 'Edit OP/ED'}
                  </button>
                </div>

                {/* Configurable India-First Audio Track + Subtitle / Theater Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Audio track"
                    className="inline-flex items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] p-1"
                  >
                    {(
                      [
                        { id: 'sub' as const, label: 'Sub', enabled: canSub },
                        { id: 'dub' as const, label: 'Dub', enabled: canDub },
                        { id: 'hindi' as const, label: 'Hindi', enabled: true },
                        ...(activeServer.supportsTwoWaySdk
                          ? [{ id: 'vostfr' as const, label: 'VOSTFR', enabled: canSub }]
                          : []),
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={!item.enabled}
                        onClick={() => selectLanguage(item.id)}
                        className={`h-7 rounded-sm px-2.5 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-35 ${
                          lang === item.id
                            ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                            : 'text-[#6B6862] hover:text-[#1C1B1A]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playDialTick(500);
                      setSubtitlePanelOpen((v) => !v);
                    }}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-sm border-[1.5px] px-3 font-mono text-xs font-semibold uppercase transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      subtitlePanelOpen
                        ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]'
                        : 'border-[#1C1B1A]/35 text-[#1C1B1A] hover:border-[#1C1B1A]'
                    }`}
                  >
                    <Subtitles className="h-3.5 w-3.5" />
                    Subtitles
                  </button>

                  {hasHardsubOption && (
                    <button
                      type="button"
                      onClick={handleToggleHardsub}
                      className={`inline-flex h-9 items-center rounded-sm border-[1.5px] px-3 font-mono text-xs font-semibold uppercase transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        hardsub
                          ? 'border-[#E33529] bg-[#E33529] text-[#F3F3E9]'
                          : 'border-[#1C1B1A]/35 text-[#1C1B1A] hover:border-[#1C1B1A]'
                      }`}
                    >
                      Hardsub
                    </button>
                  )}

                  {activeServer.supportsTwoWaySdk && (
                    <button
                      type="button"
                      onClick={() => controls.setAutoSkip(!playerState.autoSkip)}
                      disabled={!connected}
                      className={`inline-flex h-9 items-center rounded-sm border-[1.5px] px-3 font-mono text-xs font-semibold uppercase transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                        playerState.autoSkip
                          ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]'
                          : 'border-[#1C1B1A]/35 text-[#1C1B1A] hover:border-[#1C1B1A]'
                      }`}
                    >
                      Auto-Skip
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleTheater}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-sm border-[1.5px] px-3 font-mono text-xs font-semibold uppercase transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      theaterMode
                        ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]'
                        : 'border-[#1C1B1A]/35 text-[#1C1B1A] hover:border-[#1C1B1A]'
                    }`}
                  >
                    <RectangleHorizontal className="h-3.5 w-3.5" />
                    Theater
                  </button>

                  {activeServer.supportsTwoWaySdk && (
                    <button
                      type="button"
                      onClick={() => controls.setAmbient(!playerState.ambient)}
                      disabled={!connected}
                      aria-label="Toggle ambient glow"
                      className={`inline-flex h-9 items-center gap-1.5 rounded-sm border-[1.5px] px-3 font-mono text-xs font-semibold uppercase transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                        playerState.ambient
                          ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]'
                          : 'border-[#1C1B1A]/35 text-[#1C1B1A] hover:border-[#1C1B1A]'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Ambient
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => controls.requestFullscreen()}
                    aria-label="Fullscreen player"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-sm border-[1.5px] border-[#1C1B1A]/35 text-[#1C1B1A] transition-colors hover:border-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Collapsible Community Skip Intro / Outro Timestamp Editor */}
            <AnimatePresence>
              {skipEditorOpen && (
                <motion.form
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  onSubmit={handleSaveSkipRange}
                  className="overflow-hidden bg-[#F3F3E9]"
                >
                  <div className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-mono text-xs font-semibold uppercase text-[#1C1B1A]">
                          Community OP / ED Timestamps · Episode {episode}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#6B6862]">
                          Saved locally per episode so Skip OP/ED hits the exact second on return.
                        </p>
                      </div>
                      {nextEp && (
                        <button
                          type="button"
                          onClick={handleSkipOutro}
                          className="h-8 rounded-sm border border-[#1C1B1A] px-2.5 font-mono text-[11px] font-semibold uppercase text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                        >
                          Skip Outro → Ep {nextEp.number}
                        </button>
                      )}
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <label className="block font-mono text-[11px] uppercase text-[#6B6862]">
                        Intro Start (sec)
                        <input
                          type="number"
                          min={0}
                          max={600}
                          value={draftSkip.introStart}
                          onChange={(e) =>
                            setDraftSkip((d) => ({
                              ...d,
                              introStart: Number(e.target.value),
                            }))
                          }
                          className="mt-1 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#FAF9F3] px-2.5 font-mono text-xs text-[#1C1B1A]"
                        />
                      </label>
                      <label className="block font-mono text-[11px] uppercase text-[#6B6862]">
                        Intro End (sec)
                        <input
                          type="number"
                          min={10}
                          max={600}
                          value={draftSkip.introEnd}
                          onChange={(e) =>
                            setDraftSkip((d) => ({
                              ...d,
                              introEnd: Number(e.target.value),
                            }))
                          }
                          className="mt-1 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#FAF9F3] px-2.5 font-mono text-xs text-[#1C1B1A]"
                        />
                      </label>
                      <label className="block font-mono text-[11px] uppercase text-[#6B6862]">
                        Outro Start (sec)
                        <input
                          type="number"
                          min={60}
                          max={3600}
                          value={draftSkip.outroStart}
                          onChange={(e) =>
                            setDraftSkip((d) => ({
                              ...d,
                              outroStart: Number(e.target.value),
                            }))
                          }
                          className="mt-1 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#FAF9F3] px-2.5 font-mono text-xs text-[#1C1B1A]"
                        />
                      </label>
                      <div className="flex items-end">
                        <button
                          type="submit"
                          className="h-9 w-full rounded-sm bg-[#E33529] font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
                        >
                          Save Timestamps
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Collapsible Subtitle Studio Drawer */}
            <AnimatePresence>
              {subtitlePanelOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden bg-[#F3F3E9]"
                >
                  <div className="p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-mono text-xs font-semibold uppercase text-[#1C1B1A]">
                          Subtitle Studio · Saved Across Sessions
                        </h3>
                        <p className="mt-0.5 text-xs text-[#6B6862]">
                          {activeServer.supportsTwoWaySdk
                            ? 'Synced where caption tracks are exposed by ani.pm.'
                            : `Saved to your Miru profile. Note: ${activeServer.label} renders captions inside its own iframe.`}
                        </p>
                      </div>

                      {activeServer.supportsTwoWaySdk &&
                        playerState.subtitleTracks &&
                        playerState.subtitleTracks.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => controls.setSubtitles(false)}
                              className="h-7 rounded-sm border border-[#1C1B1A]/30 px-2 font-mono text-[11px] text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                            >
                              Off
                            </button>
                            {playerState.subtitleTracks.map((tr) => (
                              <button
                                key={tr.label}
                                type="button"
                                onClick={() => controls.setSubtitles(true, tr.label)}
                                className={`h-7 rounded-sm border px-2 font-mono text-[11px] cursor-pointer ${
                                  tr.showing
                                    ? 'border-[#E33529] bg-[#E33529] text-[#F3F3E9]'
                                    : 'border-[#1C1B1A]/30 text-[#1C1B1A]'
                                }`}
                              >
                                {tr.label}
                              </button>
                            ))}
                          </div>
                        )}
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                      <div>
                        <span className="font-mono text-[11px] uppercase text-[#6B6862]">
                          Font
                        </span>
                        <div className="mt-1.5 flex gap-1">
                          {(['sans', 'serif', 'mono'] as const).map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => onUpdateSubtitleStyle({ font: f })}
                              className={`h-8 flex-1 rounded-sm border font-mono text-[11px] uppercase cursor-pointer ${
                                preferences.subtitleStyle.font === f
                                  ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]'
                                  : 'border-[#1C1B1A]/25 bg-[#FAF9F3] text-[#1C1B1A]'
                              }`}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="font-mono text-[11px] uppercase text-[#6B6862]">
                          Size
                        </span>
                        <div className="mt-1.5 flex gap-1">
                          {(['sm', 'md', 'lg'] as const).map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => onUpdateSubtitleStyle({ size: sz })}
                              className={`h-8 flex-1 rounded-sm border font-mono text-[11px] uppercase cursor-pointer ${
                                preferences.subtitleStyle.size === sz
                                  ? 'border-[#1C1B1A] bg-[#1C1B1A] text-[#F3F3E9]'
                                  : 'border-[#1C1B1A]/25 bg-[#FAF9F3] text-[#1C1B1A]'
                              }`}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="font-mono text-[11px] uppercase text-[#6B6862]">
                          Text Color
                        </span>
                        <div className="mt-2 flex items-center gap-2">
                          {SUBTITLE_COLORS.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              onClick={() => onUpdateSubtitleStyle({ color: hex })}
                              aria-label={`Subtitle color ${hex}`}
                              className={`h-6 w-6 rounded-full border border-[#1C1B1A] cursor-pointer ${
                                preferences.subtitleStyle.color === hex
                                  ? 'ring-2 ring-[#E33529] ring-offset-2 ring-offset-[#F3F3E9]'
                                  : ''
                              }`}
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block font-mono text-[11px] uppercase text-[#6B6862] tabular-nums">
                          Backdrop {preferences.subtitleStyle.bgOpacity}%
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={preferences.subtitleStyle.bgOpacity}
                            onChange={(e) =>
                              onUpdateSubtitleStyle({ bgOpacity: Number(e.target.value) })
                            }
                            className="mt-2 w-full accent-[#E33529]"
                          />
                        </label>
                      </div>

                      <div>
                        <span className="font-mono text-[11px] uppercase text-[#6B6862] tabular-nums">
                          Sync Offset ({preferences.subtitleStyle.syncOffsetSec > 0 ? '+' : ''}
                          {preferences.subtitleStyle.syncOffsetSec.toFixed(1)}s)
                        </span>
                        <div className="mt-1.5 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSubtitleStyle({
                                syncOffsetSec:
                                  Math.round((preferences.subtitleStyle.syncOffsetSec - 0.5) * 10) /
                                  10,
                              })
                            }
                            className="h-8 flex-1 rounded-sm border border-[#1C1B1A]/30 bg-[#FAF9F3] font-mono text-xs font-semibold text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                          >
                            -0.5s
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateSubtitleStyle({ syncOffsetSec: 0 })}
                            className="h-8 rounded-sm border border-[#1C1B1A]/30 bg-[#FAF9F3] px-2 font-mono text-[11px] text-[#6B6862] hover:text-[#1C1B1A] cursor-pointer"
                          >
                            0
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSubtitleStyle({
                                syncOffsetSec:
                                  Math.round((preferences.subtitleStyle.syncOffsetSec + 0.5) * 10) /
                                  10,
                              })
                            }
                            className="h-8 flex-1 rounded-sm border border-[#1C1B1A]/30 bg-[#FAF9F3] font-mono text-xs font-semibold text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                          >
                            +0.5s
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Live Subtitle Preview Strip */}
                    <div className="mt-4 flex min-h-14 items-center justify-center rounded-sm bg-[#1C1B1A] px-4 py-3 text-center">
                      <span
                        className={`rounded-sm px-3 py-1 leading-snug ${
                          preferences.subtitleStyle.font === 'mono'
                            ? 'font-mono'
                            : preferences.subtitleStyle.font === 'serif'
                              ? 'font-serif'
                              : 'font-sans'
                        } ${
                          preferences.subtitleStyle.size === 'sm'
                            ? 'text-xs'
                            : preferences.subtitleStyle.size === 'lg'
                              ? 'text-lg'
                              : 'text-sm'
                        }`}
                        style={{
                          color: preferences.subtitleStyle.color,
                          backgroundColor: `rgba(0, 0, 0, ${preferences.subtitleStyle.bgOpacity / 100})`,
                        }}
                      >
                        “Even a brief journey is worth remembering.”
                      </span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Tier 3: Player Tint, Collection Quick-Add & Source Status */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-[#6B6862]">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] uppercase">Tint</span>
                  <div className="flex items-center gap-1.5">
                    {ACCENT_SWATCHES.map((swatch) => (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => handleAccentChange(swatch.hex)}
                        aria-label={`Set player accent to ${swatch.name}`}
                        className={`h-4 w-4 rounded-full border border-[#1C1B1A]/40 transition-transform cursor-pointer ${
                          accentColor === swatch.hex
                            ? 'scale-120 ring-2 ring-[#1C1B1A] ring-offset-2 ring-offset-[#FAF9F3]'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    ))}
                  </div>
                </div>

                {series && collections.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <FolderPlus className="h-3.5 w-3.5 text-[#1C1B1A]" />
                    <select
                      aria-label="Add anime to collection"
                      defaultValue=""
                      onChange={(e) => {
                        const colId = e.target.value;
                        if (!colId) return;
                        playStampThump();
                        onAddToCollection(colId, {
                          anilistId: series.anilistId,
                          title: series.title,
                          poster: series.poster,
                        });
                        const colName =
                          collections.find((c) => c.id === colId)?.name ?? 'Collection';
                        setCollectionFeedback(`Added to "${colName}"`);
                        setTimeout(() => setCollectionFeedback(null), 2600);
                        e.target.value = '';
                      }}
                      className="h-7 rounded-sm border border-[#1C1B1A]/30 bg-[#F3F3E9] px-2 font-mono text-[11px] text-[#1C1B1A] cursor-pointer"
                    >
                      <option value="">Add to Collection…</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    {collectionFeedback && (
                      <span className="font-mono text-[11px] font-semibold text-[#E33529]">
                        {collectionFeedback}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="font-mono text-[11px] tabular-nums">
                {lastError ? (
                  <span className="font-semibold text-[#E33529]">{lastError}</span>
                ) : activeServer.supportsTwoWaySdk ? (
                  connected ? (
                    <span className="text-[#1C1B1A]">
                      Synced · {activeServer.hostLabel}
                      {playerState.quality?.height ? ` · ${playerState.quality.height}p` : ''}
                    </span>
                  ) : (
                    <span>Awaiting handshake · {activeServer.hostLabel}</span>
                  )
                ) : (
                  <span className="text-[#1C1B1A]">
                    Active source · {activeServer.hostLabel}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Episode Reel with Spoiler Protection & Episode Intelligence */}
        <aside
          aria-label="Episodes"
          className={`rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4 ${
            theaterMode ? 'w-full' : 'lg:col-span-4 xl:col-span-3'
          }`}
        >
          <div className="flex items-start justify-between gap-2 border-b-[1.5px] border-[#1C1B1A] pb-3.5">
            <div>
              <h2 className="font-display text-2xl uppercase leading-none text-[#1C1B1A]">
                EPISODE REEL
              </h2>
              <p className="mt-1 font-mono text-[11px] text-[#6B6862] tabular-nums">
                {episodeList.length} chapters indexed
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                playDialTick(520);
                onUpdatePreferences({
                  spoilerProtection: !preferences.spoilerProtection,
                });
              }}
              title="Hide episode titles for unwatched episodes ahead of your progress"
              className={`inline-flex h-8 items-center gap-1 rounded-sm border px-2 font-mono text-[11px] font-semibold uppercase whitespace-nowrap shrink-0 cursor-pointer ${
                preferences.spoilerProtection
                  ? 'border-[#E33529] bg-[#E33529] text-[#F3F3E9]'
                  : 'border-[#1C1B1A]/30 bg-[#F3F3E9] text-[#1C1B1A] hover:border-[#1C1B1A]'
              }`}
            >
              {preferences.spoilerProtection ? (
                <>
                  <EyeOff className="h-3 w-3" />
                  Spoilers Off
                </>
              ) : (
                <>
                  <Eye className="h-3 w-3" />
                  Spoilers On
                </>
              )}
            </button>
          </div>

          {/* Episode Intelligence Filter + Jump Input */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-sm border border-[#1C1B1A]/25 bg-[#F3F3E9] p-0.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'canon', label: 'Canon' },
                  { id: 'non-canon', label: 'Sp / Recap' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setEpFilter(f.id);
                    setBucketIndex(0);
                  }}
                  className={`h-6 rounded-sm px-2 font-mono text-[11px] font-semibold cursor-pointer ${
                    epFilter === f.id
                      ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                      : 'text-[#6B6862] hover:text-[#1C1B1A]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {episodeList.length > 20 && (
              <form onSubmit={handleJumpSubmit} className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={episodeList[episodeList.length - 1]?.number ?? 9999}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder="Ep #"
                  aria-label="Jump to episode number"
                  className="h-7 w-14 rounded-sm border border-[#1C1B1A]/35 bg-[#F3F3E9] px-2 font-mono text-[11px] text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529]"
                />
                <button
                  type="submit"
                  className="h-7 rounded-sm bg-[#1C1B1A] px-2 font-mono text-[11px] font-semibold uppercase text-[#F3F3E9] hover:bg-[#E33529] cursor-pointer"
                >
                  Go
                </button>
              </form>
            )}
          </div>

          {totalBuckets > 1 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {Array.from({ length: totalBuckets }).map((_, idx) => {
                const startEp =
                  filteredEpisodes[idx * BUCKET_SIZE]?.ep.number ?? idx * BUCKET_SIZE + 1;
                const endEp =
                  filteredEpisodes[
                    Math.min((idx + 1) * BUCKET_SIZE - 1, filteredEpisodes.length - 1)
                  ]?.ep.number ?? (idx + 1) * BUCKET_SIZE;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setBucketIndex(idx)}
                    className={`h-7 rounded-sm border px-2 font-mono text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                      safeBucket === idx
                        ? 'border-[#1C1B1A] bg-[#E33529] text-[#F3F3E9]'
                        : 'border-[#1C1B1A]/20 bg-[#F3F3E9] text-[#1C1B1A] hover:border-[#1C1B1A]'
                    }`}
                  >
                    {startEp}–{endEp}
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div className="mt-4 space-y-2">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-11 rounded-sm bg-[#1C1B1A]/8 animate-pulse"
                />
              ))}
            </div>
          ) : error ? (
            <p className="mt-4 text-xs text-[#E33529]">{error}</p>
          ) : visibleEpisodes.length === 0 ? (
            <p className="mt-4 text-xs text-[#6B6862]">
              No episodes match this filter.
            </p>
          ) : (
            <div
              className={`miru-scroll mt-3 ${
                theaterMode
                  ? 'grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 max-h-72 overflow-y-auto pr-1'
                  : 'max-h-[590px] divide-y divide-[#1C1B1A]/12 overflow-y-auto pr-1'
              }`}
            >
              {visibleEpisodes.map(({ ep, intel }) => {
                const active = ep.number === episode;
                const spoilerMasked =
                  preferences.spoilerProtection && ep.number > highestWatched;
                const langs: string[] = [];
                if (ep.available.sub) langs.push('Sub');
                if (ep.available.dub) langs.push('Dub');

                const showIntelLabel =
                  intel.kind !== 'canon' ? intel.label : null;

                return (
                  <button
                    key={ep.number}
                    type="button"
                    onClick={() => selectEpisode(ep.number)}
                    aria-current={active ? 'true' : undefined}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors cursor-pointer rounded-sm ${
                      active
                        ? 'bg-[#E33529] text-[#F3F3E9]'
                        : 'text-[#1C1B1A] hover:bg-[#1C1B1A]/7'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold tabular-nums truncate">
                        {String(ep.number).padStart(2, '0')}
                        {spoilerMasked
                          ? ' · [Title hidden — Spoiler Shield]'
                          : ep.title
                            ? ` · ${ep.title}`
                            : ''}
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-[11px] tabular-nums truncate ${
                          active ? 'text-[#F3F3E9]/85' : 'text-[#6B6862]'
                        }`}
                      >
                        {[
                          `#${String(intel.chronologicalIndex).padStart(2, '0')}`,
                          showIntelLabel,
                          langs.join(' / '),
                          formatRuntime(ep.runtimeSeconds),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    {active && <Play className="h-3.5 w-3.5 shrink-0 fill-current" />}
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {/* Editorial Series Dossier */}
      {series && (
        <section
          aria-label="Series dossier"
          className="mt-14 grid grid-cols-1 gap-10 border-t-2 border-[#1C1B1A] pt-10 md:grid-cols-12"
        >
          <div className="md:col-span-3 lg:col-span-2">
            <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-2 shadow-[5px_5px_0_0_#1C1B1A]">
              <AnimePoster
                src={series.poster}
                title={series.title}
                className="aspect-[2/3] w-44 md:w-full"
              />
              <p className="mt-2 text-center font-hand text-base text-[#1C1B1A]">
                AniList #{series.anilistId}
              </p>
            </div>
          </div>

          <div className="md:col-span-9 lg:col-span-10">
            <p className="font-hand text-xl text-[#E33529]">
              series notes &amp; archival credits
            </p>

            <h2 className="mt-1 font-display text-4xl uppercase leading-none text-[#1C1B1A] sm:text-5xl">
              {series.title}
            </h2>

            {series.nativeTitle && series.nativeTitle !== series.title && (
              <p className="mt-1.5 font-mono text-sm text-[#6B6862]">
                {series.nativeTitle}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs font-medium text-[#1C1B1A] tabular-nums">
              {series.format && <span>{series.format}</span>}
              {series.status && (
                <>
                  <span className="text-[#1C1B1A]/30" aria-hidden="true">/</span>
                  <span>{series.status}</span>
                </>
              )}
              {series.year && (
                <>
                  <span className="text-[#1C1B1A]/30" aria-hidden="true">/</span>
                  <span className="capitalize">
                    {series.season ? `${series.season} ${series.year}` : series.year}
                  </span>
                </>
              )}
              {series.score && (
                <>
                  <span className="text-[#1C1B1A]/30" aria-hidden="true">/</span>
                  <span className="text-[#E33529] font-semibold">
                    Score {series.score.toFixed(2)}
                  </span>
                </>
              )}
              {series.rating && (
                <>
                  <span className="text-[#1C1B1A]/30" aria-hidden="true">/</span>
                  <span>{series.rating}</span>
                </>
              )}
              {series.durationMinutes && (
                <>
                  <span className="text-[#1C1B1A]/30" aria-hidden="true">/</span>
                  <span>{series.durationMinutes} min</span>
                </>
              )}
            </div>

            {series.synopsis && (
              <p className="mt-6 max-w-2xl whitespace-pre-line text-[15px] leading-[1.75] text-[#45433E]">
                {series.synopsis}
              </p>
            )}

            <dl className="mt-8 grid grid-cols-2 gap-6 border-t-[1.5px] border-[#1C1B1A]/20 pt-6 text-xs sm:grid-cols-4">
              <div>
                <dt className="font-mono text-[11px] uppercase text-[#6B6862]">Studio</dt>
                <dd className="mt-1.5 font-medium text-[#1C1B1A]">
                  {series.studios.length > 0 ? series.studios.join(', ') : '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase text-[#6B6862]">Genres</dt>
                <dd className="mt-1.5 font-medium text-[#1C1B1A]">
                  {series.genres.length > 0 ? series.genres.join(' · ') : '—'}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase text-[#6B6862]">Audio &amp; Subs</dt>
                <dd className="mt-1.5 font-mono font-semibold text-[#1C1B1A] tabular-nums">
                  {series.episodes.sub} Sub / {series.episodes.dub} Dub · Hindi via VidNest
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase text-[#6B6862]">Failover Sources</dt>
                <dd className="mt-1.5 font-mono font-semibold text-[#E33529] tabular-nums">
                  {STREAM_SERVERS.length} Hosts Armed
                </dd>
              </div>
            </dl>
          </div>
        </section>
      )}
    </div>
  );
}
