import { useCallback, useEffect, useRef, useState } from 'react';
import { ANIPM_ORIGIN } from '../services/anipmApi';
import type { PlayerEventLog, PlayerState } from '../types/anipm';

const SETTINGS_STORAGE_KEY = 'anipm:player-settings:v1';
const ANIPM_ORIGINS_SET = new Set(['https://ani.pm', 'https://anipm.pk']);
const FAILOVER_ORIGINS_SET = new Set([
  'https://vidlink.pro',
  'https://vidnest.fun',
  'https://vidsrc.su',
]);

const INITIAL_STATE: PlayerState = {
  status: 'idle',
  awaitingPress: false,
  currentTime: 0,
  duration: 0,
  paused: true,
  ended: false,
  buffering: false,
  autoNext: true,
  autoSkip: false,
  theater: false,
  ambient: null,
};

interface PendingCommand {
  resolve: (value: unknown) => void;
  reject: (error: Error & { code?: string }) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface UseAnipmPlayerOptions {
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  embedKey: string;
  enabled?: boolean;
  onTimeUpdate?: (time: number, duration: number, paused: boolean) => void;
  onEpisodeChange?: (episode: number, lang?: 'sub' | 'dub') => void;
  onEnded?: () => void;
  onFatalError?: (code: string, message: string) => void;
  captureLogs?: boolean;
  maxLogs?: number;
}

const FATAL_ERROR_CODES = new Set([
  'sandboxed',
  'media-unavailable',
  'source-absent',
  'title-not-found',
  'episode-not-found',
  'rate-limited',
]);

export function useAnipmPlayer({
  iframeRef,
  embedKey,
  enabled = true,
  onTimeUpdate,
  onEpisodeChange,
  onEnded,
  onFatalError,
  captureLogs = false,
  maxLogs = 40,
}: UseAnipmPlayerOptions) {
  const [connected, setConnected] = useState(false);
  const [playerState, setPlayerState] = useState<PlayerState>(INITIAL_STATE);
  const [lastError, setLastError] = useState<string | null>(null);
  const [logs, setLogs] = useState<PlayerEventLog[]>([]);

  const cmdIdRef = useRef(0);
  const pendingRef = useRef<Map<number, PendingCommand>>(new Map());
  const targetOriginRef = useRef<string>(ANIPM_ORIGIN);

  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onEpisodeChangeRef = useRef(onEpisodeChange);
  const onEndedRef = useRef(onEnded);
  const onFatalErrorRef = useRef(onFatalError);
  onTimeUpdateRef.current = onTimeUpdate;
  onEpisodeChangeRef.current = onEpisodeChange;
  onEndedRef.current = onEnded;
  onFatalErrorRef.current = onFatalError;

  const pushLog = useCallback(
    (event: string, data: unknown) => {
      if (!captureLogs) return;
      const now = new Date();
      const timestamp = now.toTimeString().slice(0, 8);
      setLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp,
          event,
          data,
        },
        ...prev.slice(0, maxLogs - 1),
      ]);
    },
    [captureLogs, maxLogs]
  );

  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  const sendCommand = useCallback(
    <T = unknown>(cmd: string, args: Record<string, unknown> = {}): Promise<T> => {
      return new Promise((resolve, reject) => {
        if (!enabled) {
          reject(Object.assign(new Error('Two-way SDK is only available on ani.pm servers.'), { code: 'unsupported' }));
          return;
        }
        const win = iframeRef.current?.contentWindow;
        if (!win) {
          reject(Object.assign(new Error('Player frame is not ready yet.'), { code: 'not-ready' }));
          return;
        }
        const id = ++cmdIdRef.current;
        const timer = setTimeout(() => {
          pendingRef.current.delete(id);
          reject(Object.assign(new Error('Player did not respond in time.'), { code: 'timeout' }));
        }, 12_000);

        pendingRef.current.set(id, {
          resolve: resolve as (v: unknown) => void,
          reject,
          timer,
        });

        try {
          win.postMessage({ ns: 'anipm.player', v: 1, id, cmd, args }, targetOriginRef.current);
        } catch (err) {
          clearTimeout(timer);
          pendingRef.current.delete(id);
          reject(
            Object.assign(new Error(err instanceof Error ? err.message : 'Failed to message player'), {
              code: 'post-failed',
            })
          );
        }
      });
    },
    [enabled, iframeRef]
  );

  const performHandshake = useCallback(() => {
    if (!enabled) return;

    // Detect origin from iframe src so postMessage targets the exact mirror (anipm.pk vs ani.pm)
    try {
      const src = iframeRef.current?.getAttribute('src');
      if (src) {
        const parsedOrigin = new URL(src).origin;
        if (ANIPM_ORIGINS_SET.has(parsedOrigin)) {
          targetOriginRef.current = parsedOrigin;
        }
      }
    } catch {
      // keep default
    }

    let savedSettings: Record<string, unknown> | undefined;
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          savedSettings = parsed;
        }
      }
    } catch {
      // ignore storage access issues
    }

    sendCommand<{ state?: Partial<PlayerState> }>('hello', savedSettings ? { settings: savedSettings } : {})
      .then((res) => {
        setConnected(true);
        setLastError(null);
        if (res && typeof res === 'object') {
          const nextState = (res as { state?: Partial<PlayerState> }).state ?? (res as Partial<PlayerState>);
          setPlayerState((prev) => ({ ...prev, ...nextState }));
          pushLog('hello:reply', nextState);
        }
      })
      .catch(() => {
        // Frame may still be initializing or sandboxed (error event triggers failover)
      });
  }, [enabled, iframeRef, pushLog, sendCommand]);

  useEffect(() => {
    setConnected(false);
    setLastError(null);
    setPlayerState(INITIAL_STATE);

    const currentPending = pendingRef.current;
    currentPending.forEach((entry) => {
      clearTimeout(entry.timer);
      entry.reject(Object.assign(new Error('Player reloaded'), { code: 'reloaded' }));
    });
    currentPending.clear();
  }, [embedKey]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const frameWin = iframeRef.current?.contentWindow;
      if (!frameWin || event.source !== frameWin) return;

      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      // 1. Handle VidLink / failover player progress messages so Continue Watching keeps working
      if (FAILOVER_ORIGINS_SET.has(event.origin)) {
        if (msg.type === 'PLAYER_EVENT' && msg.data) {
          const ct = Number(msg.data.currentTime ?? 0);
          const dur = Number(msg.data.duration ?? 0);
          if (ct > 0) {
            setPlayerState((prev) => ({
              ...prev,
              currentTime: ct,
              duration: dur > 0 ? dur : prev.duration,
              paused: msg.data.event === 'pause',
            }));
            onTimeUpdateRef.current?.(ct, dur, msg.data.event === 'pause');
          }
          if (msg.data.event === 'ended') {
            onEndedRef.current?.();
          }
          pushLog(`failover:${msg.data.event || 'event'}`, msg.data);
        }
        return;
      }

      if (!ANIPM_ORIGINS_SET.has(event.origin)) return;
      targetOriginRef.current = event.origin;

      // 2. Immediate ani.pm sandbox notice (sent before the 6s countdown!)
      if (msg.event === 'notice' && msg.data?.code === 'sandboxed') {
        const message = 'ani.pm cannot run inside a sandboxed preview frame.';
        setLastError(message);
        pushLog('notice:sandboxed', msg.data);
        onFatalErrorRef.current?.('sandboxed', message);
        return;
      }

      // 3. Official ani.pm postMessage v1 protocol
      if (msg.ns === 'anipm.player' && msg.v === 1) {
        if (typeof msg.id === 'number' && pendingRef.current.has(msg.id)) {
          const entry = pendingRef.current.get(msg.id)!;
          pendingRef.current.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.ok) {
            entry.resolve(msg.result);
          } else {
            const errMsg = msg.error?.message || 'Player command failed';
            const errCode = msg.error?.code || 'unknown';
            setLastError(`${errCode}: ${errMsg}`);
            entry.reject(Object.assign(new Error(errMsg), { code: errCode }));
          }
          return;
        }

        if (typeof msg.event === 'string') {
          const ev = msg.event as string;
          const data = msg.data ?? {};
          setConnected(true);
          pushLog(ev, data);

          if (ev === 'settings' && data.settings) {
            try {
              localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data.settings));
            } catch {
              // ignore
            }
          }

          if (ev === 'error') {
            const code = String(data.code || 'error');
            const message = String(data.message || code);
            setLastError(message);
            if (FATAL_ERROR_CODES.has(code)) {
              onFatalErrorRef.current?.(code, message);
            }
          } else if (ev === 'ready' || ev === 'loaded' || ev === 'playing') {
            setLastError(null);
          }

          if (ev === 'timeupdate') {
            const ct = Number(data.currentTime ?? 0);
            const dur = Number(data.duration ?? 0);
            const paused = Boolean(data.paused);
            setPlayerState((prev) => ({
              ...prev,
              currentTime: ct,
              duration: dur > 0 ? dur : prev.duration,
              paused,
            }));
            onTimeUpdateRef.current?.(ct, dur, paused);
            return;
          }

          if (ev === 'ended') {
            setPlayerState((prev) => ({ ...prev, ended: true, paused: true }));
            onEndedRef.current?.();
            return;
          }

          if (ev === 'episodechange' || ev === 'languagechange') {
            setPlayerState((prev) => ({ ...prev, ...data }));
            if (typeof data.episode === 'number') {
              onEpisodeChangeRef.current?.(data.episode, data.lang);
            }
            return;
          }

          if (data && typeof data === 'object') {
            setPlayerState((prev) => {
              const patch: Partial<PlayerState> = { ...data };
              if (ev === 'play' || ev === 'playing') {
                patch.paused = false;
                patch.ended = false;
                patch.buffering = false;
              } else if (ev === 'pause') {
                patch.paused = true;
              } else if (ev === 'waiting') {
                patch.buffering = true;
              } else if (ev === 'loaded') {
                patch.status = data.status ?? 'idle';
              } else if (ev === 'ready') {
                patch.status = 'ready';
              }
              return { ...prev, ...patch };
            });
          }
        }
        return;
      }

      if (msg.channel === 'megacloud' && msg.event === 'time') {
        const ct = Number(msg.time ?? 0);
        const dur = Number(msg.duration ?? 0);
        setPlayerState((prev) => ({
          ...prev,
          currentTime: ct,
          duration: dur > 0 ? dur : prev.duration,
        }));
        onTimeUpdateRef.current?.(ct, dur, false);
      } else if (msg.channel === 'megacloud' && msg.event === 'complete') {
        onEndedRef.current?.();
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [iframeRef, pushLog]);

  const safeCommand = useCallback(
    async (cmd: string, args: Record<string, unknown> = {}) => {
      try {
        setLastError(null);
        const result = await sendCommand<Partial<PlayerState>>(cmd, args);
        pushLog(`cmd:${cmd}`, args);
        if (result && typeof result === 'object' && 'status' in result) {
          setPlayerState((prev) => ({ ...prev, ...result }));
        }
        return result;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Command failed';
        setLastError(msg);
        pushLog(`cmd:${cmd}:error`, { message: msg });
        return null;
      }
    },
    [pushLog, sendCommand]
  );

  const controls = {
    handshake: performHandshake,
    play: () => safeCommand(playerState.awaitingPress ? 'start' : 'play'),
    pause: () => safeCommand('pause'),
    togglePlay: () =>
      safeCommand(playerState.awaitingPress ? 'start' : 'togglePlay'),
    seek: (time: number) => safeCommand('seek', { time: Math.max(0, time) }),
    seekBy: (delta: number) =>
      safeCommand('seek', {
        time: Math.max(0, (playerState.currentTime || 0) + delta),
      }),
    setLanguage: (lang: 'sub' | 'dub' | 'vostfr') =>
      safeCommand('setLanguage', { lang }),
    setHardsub: (on: boolean) => safeCommand('setHardsub', { on }),
    loadEpisode: (episode: number, opts?: { lang?: 'sub' | 'dub'; start?: number }) =>
      safeCommand('loadEpisode', { episode, ...opts }),
    next: () => safeCommand('next'),
    previous: () => safeCommand('previous'),
    setAutoNext: (on: boolean) => safeCommand('setAutoNext', { on }),
    setAutoSkip: (on: boolean) => safeCommand('setAutoSkip', { on }),
    setTheater: (on: boolean) => safeCommand('setTheater', { on }),
    toggleTheater: () => safeCommand('toggleTheater'),
    setAmbient: (on: boolean) => safeCommand('setAmbient', { on }),
    setAccent: (color: string) => safeCommand('setAccent', { color }),
    setQuality: (height: number) => safeCommand('setQuality', { height }),
    setSubtitles: (enabledFlag: boolean, label?: string) =>
      safeCommand('setSubtitles', label ? { enabled: enabledFlag, label } : { enabled: enabledFlag }),
    getState: () => safeCommand('getState'),
    requestFullscreen: () => {
      const el = iframeRef.current;
      if (!el) return;
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      }
    },
  };

  return {
    connected,
    playerState,
    lastError,
    logs,
    clearLogs,
    controls,
  };
}
