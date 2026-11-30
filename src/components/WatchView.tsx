import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Code2,
  ExternalLink,
  FastForward,
  Maximize2,
  Pause,
  Play,
  RectangleHorizontal,
  RefreshCw,
  Rewind,
  Server,
  SkipBack,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import {
  formatClock,
  formatRuntime,
  getSeriesDetail,
} from '../services/anipmApi';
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
  AnimeSeries,
  AnimeTitle,
  AudioLang,
  WatchProgress,
} from '../types/anipm';
import { AnimePoster } from './AnimePoster';

interface WatchViewProps {
  anilistId: number;
  initialEpisode: number;
  initialLang: AudioLang;
  initialStart?: number;
  savedProgress: WatchProgress | null;
  isSaved: boolean;
  onToggleWatchlist: (anime: AnimeTitle) => void;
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

const ACCENT_SWATCHES = [
  { hex: '#E33529', name: 'Cinnabar' },
  { hex: '#F2A900', name: 'Marigold' },
  { hex: '#2B52D9', name: 'Cobalt' },
  { hex: '#10B981', name: 'Emerald' },
  { hex: '#1C1B1A', name: 'Ink' },
];

const BUCKET_SIZE = 50;

export function WatchView({
  anilistId,
  initialEpisode,
  initialLang,
  initialStart,
  savedProgress,
  isSaved,
  onToggleWatchlist,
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
  const [stampBurst, setStampBurst] = useState(0);

  const [serverId, setServerId] = useState<StreamServerId>(() =>
    getDefaultServerId(null)
  );
  const [failedServers, setFailedServers] = useState<StreamServerId[]>([]);
  const [failoverNotice, setFailoverNotice] = useState<string | null>(() =>
    inSandbox
      ? 'Preview frame is sandboxed, so Miru automatically routed playback to VidNest. Switch servers below anytime.'
      : null
  );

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

  useEffect(() => {
    setEpisode(initialEpisode);
    setLang(initialLang);
    setBucketIndex(Math.floor(Math.max(0, initialEpisode - 1) / BUCKET_SIZE));
    setFailedServers([]);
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

  const handleFatalPlayerError = useCallback(
    (code: string, message: string) => {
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
          setFailoverNotice(
            code === 'sandboxed'
              ? `${activeServer.label} cannot run in a sandboxed frame — switched to ${nextServer.label}.`
              : `${activeServer.label} failed (${message}) — switched to ${nextServer.label}.`
          );
          setIframeConfig((cfg) => ({ ...cfg, nonce: cfg.nonce + 1 }));
        } else {
          setFailoverNotice(`Playback error on ${activeServer.label}: ${message}`);
        }
        return nextFailed;
      });
    },
    [activeServer.label, series?.malId, serverId]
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
    setServerId(nextId);
    setFailoverNotice(null);
    setIframeConfig((prev) => ({
      ...prev,
      episode,
      lang,
      start: Math.floor(playerState.currentTime || 0),
      nonce: prev.nonce + 1,
    }));
  };

  const handleTryNextServer = () => {
    const next = getNextFailoverServer(serverId, series?.malId ?? null);
    if (!next) return;
    playDialTick(620);
    setServerId(next.id);
    setFailoverNotice(`Switched stream source to ${next.label} (${next.hostLabel}).`);
    setIframeConfig((prev) => ({
      ...prev,
      episode,
      lang,
      start: Math.floor(playerState.currentTime || 0),
      nonce: prev.nonce + 1,
    }));
  };

  const selectEpisode = (epNum: number) => {
    playDialTick(500);
    setEpisode(epNum);
    setBucketIndex(Math.floor(Math.max(0, epNum - 1) / BUCKET_SIZE));
    onSyncRoute(anilistId, epNum, lang);

    if (activeServer.supportsTwoWaySdk && connected) {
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
    setLang(nextLang);
    onSyncRoute(anilistId, episode, nextLang);

    if (activeServer.supportsTwoWaySdk && connected && nextLang !== 'vostfr') {
      controls.setLanguage(nextLang);
    } else {
      setIframeConfig((prev) => ({
        ...prev,
        episode,
        lang: nextLang,
        start: Math.floor(playerState.currentTime || 0),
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

  const episodeList = series?.episodeList ?? [];
  const totalBuckets = Math.max(1, Math.ceil(episodeList.length / BUCKET_SIZE));
  const safeBucket = Math.min(bucketIndex, totalBuckets - 1);
  const visibleEpisodes = episodeList.slice(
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
              {lang === 'vostfr' ? 'VOSTFR' : lang === 'dub' ? 'English Dub' : 'Japanese Sub'}
              {' · '}
              {activeServer.label}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {series && (
            <div className="relative">
              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={() => {
                  playStampThump();
                  if (!isSaved) setStampBurst((n) => n + 1);
                  onToggleWatchlist(series);
                }}
                className="inline-flex h-10 items-center gap-2 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3.5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="h-3.5 w-3.5 text-[#E33529]" />
                    Saved
                  </>
                ) : (
                  <>
                    <Bookmark className="h-3.5 w-3.5" />
                    Watchlist
                  </>
                )}
              </motion.button>
              <AnimatePresence>
                {stampBurst > 0 && isSaved && (
                  <motion.span
                    key={stampBurst}
                    initial={{ opacity: 0, scale: 1.7, y: 0, rotate: -12 }}
                    animate={{ opacity: [0, 1, 1, 0], scale: [1.6, 0.95, 1, 1.05], y: -24 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-2 -top-3 rounded-sm border-2 border-[#E33529] bg-[#FAF9F3] px-1.5 py-0.5 font-display text-[11px] uppercase text-[#E33529] shadow-[2px_2px_0_0_#1C1B1A]"
                  >
                    PINNED!
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          )}
          <button
            type="button"
            onClick={() => onOpenStudio(anilistId, episode, lang)}
            className="inline-flex h-10 items-center gap-2 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3.5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:border-[#E33529] hover:bg-[#E33529] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Code2 className="h-3.5 w-3.5" />
            Embed Studio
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
            {/* Tier 1: 5-Server Failover Switcher */}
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
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleTryNextServer}
                    className="inline-flex h-9 items-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Next Server
                  </button>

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

              {failoverNotice && (
                <p className="mt-3 font-hand text-base text-[#1C1B1A]">
                  note: {failoverNotice}
                </p>
              )}
            </div>

            {/* Tier 2: Transport & Audio Track Controls */}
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
                    value={Math.min(Math.floor(currentTime), Math.max(1, Math.floor(duration)))}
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
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeServer.supportsLang && (
                    <div
                      role="group"
                      aria-label="Audio track"
                      className="inline-flex items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] p-1"
                    >
                      {(
                        [
                          { id: 'sub', label: 'Sub', enabled: canSub },
                          { id: 'dub', label: 'Dub', enabled: canDub },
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
                  )}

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

            {/* Tier 3: Player Tint & Source Note */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-[#6B6862]">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] uppercase">Player tint</span>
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

        {/* Right: Tactile Cream Paper Episode Reel */}
        <aside
          aria-label="Episodes"
          className={`rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4 ${
            theaterMode ? 'w-full' : 'lg:col-span-4 xl:col-span-3'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b-[1.5px] border-[#1C1B1A] pb-3.5">
            <div>
              <h2 className="font-display text-2xl uppercase leading-none text-[#1C1B1A]">
                EPISODE REEL
              </h2>
              <p className="mt-1 font-mono text-[11px] text-[#6B6862] tabular-nums">
                {episodeList.length} chapters indexed
              </p>
            </div>

            {episodeList.length > 20 && (
              <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={episodeList[episodeList.length - 1]?.number ?? 9999}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  placeholder="Ep #"
                  aria-label="Jump to episode number"
                  className="h-8 w-16 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2 font-mono text-xs text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529]"
                />
                <button
                  type="submit"
                  className="h-8 rounded-sm bg-[#1C1B1A] px-2.5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#E33529] cursor-pointer"
                >
                  Go
                </button>
              </form>
            )}
          </div>

          {totalBuckets > 1 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {Array.from({ length: totalBuckets }).map((_, idx) => {
                const startEp = episodeList[idx * BUCKET_SIZE]?.number ?? idx * BUCKET_SIZE + 1;
                const endEp =
                  episodeList[Math.min((idx + 1) * BUCKET_SIZE - 1, episodeList.length - 1)]
                    ?.number ?? (idx + 1) * BUCKET_SIZE;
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
          ) : episodeList.length === 0 ? (
            <p className="mt-4 text-xs text-[#6B6862]">
              No episode list was returned for this title.
            </p>
          ) : (
            <div
              className={`miru-scroll mt-3 ${
                theaterMode
                  ? 'grid grid-cols-2 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 max-h-72 overflow-y-auto pr-1'
                  : 'max-h-[590px] divide-y divide-[#1C1B1A]/12 overflow-y-auto pr-1'
              }`}
            >
              {visibleEpisodes.map((ep) => {
                const active = ep.number === episode;
                const langs: string[] = [];
                if (ep.available.sub) langs.push('Sub');
                if (ep.available.dub) langs.push('Dub');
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
                        {ep.title ? ` · ${ep.title}` : ''}
                      </p>
                      <p
                        className={`mt-0.5 font-mono text-[11px] tabular-nums ${
                          active ? 'text-[#F3F3E9]/85' : 'text-[#6B6862]'
                        }`}
                      >
                        {[langs.join(' / '), formatRuntime(ep.runtimeSeconds)]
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
                <dt className="font-mono text-[11px] uppercase text-[#6B6862]">Catalogue</dt>
                <dd className="mt-1.5 font-mono font-semibold text-[#1C1B1A] tabular-nums">
                  {series.episodes.sub} Sub / {series.episodes.dub} Dub
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase text-[#6B6862]">Failover Servers</dt>
                <dd className="mt-1.5 font-mono font-semibold text-[#E33529] tabular-nums">
                  5 live sources ready
                </dd>
              </div>
            </dl>
          </div>
        </section>
      )}
    </div>
  );
}
