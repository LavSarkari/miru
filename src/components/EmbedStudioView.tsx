import { useMemo, useRef, useState } from 'react';
import { Check, Copy, Search, Trash2 } from 'lucide-react';
import { buildEmbedUrl, searchTitles } from '../services/anipmApi';
import {
  STREAM_SERVERS,
  getDefaultServerId,
  getServerById,
  isSandboxedFrame,
  type StreamServerId,
} from '../services/streamServers';
import { useAnipmPlayer } from '../hooks/useAnipmPlayer';
import type { AnimeTitle, AudioLang, EmbedOptions } from '../types/anipm';

interface EmbedStudioViewProps {
  initialId?: number;
  initialEpisode?: number;
  initialLang?: AudioLang;
}

type CodeTab = 'iframe' | 'sdk' | 'markup' | 'postmessage';

export function EmbedStudioView({
  initialId = 154587,
  initialEpisode = 1,
  initialLang = 'sub',
}: EmbedStudioViewProps) {
  const inSandbox = useMemo(() => isSandboxedFrame(), []);

  const [serverId, setServerId] = useState<StreamServerId>(() =>
    getDefaultServerId(52991)
  );
  const [malId, setMalId] = useState<string>('52991');

  const [options, setOptions] = useState<EmbedOptions>({
    idType: 'ani',
    id: String(initialId),
    episode: initialEpisode,
    lang: initialLang,
    hardsub: false,
    autoplay: false,
    muted: false,
    poster: true,
    autonext: true,
    autoskip: false,
    theater: false,
    episodes: true,
    color: '#E33529',
    subtitles: '',
    start: 0,
    adult: false,
  });

  const [codeTab, setCodeTab] = useState<CodeTab>('iframe');
  const [copied, setCopied] = useState(false);

  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState<AnimeTitle[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const activeServer = useMemo(() => getServerById(serverId), [serverId]);

  const anipmOrigin = serverId === 'anipm' ? 'https://ani.pm' : 'https://anipm.pk';

  const embedUrl = useMemo(() => {
    if (activeServer.supportsTwoWaySdk) {
      return buildEmbedUrl({ ...options, origin: anipmOrigin });
    }
    const numericId = Number(options.id.replace(/[^0-9]/g, '')) || 154587;
    const numericMal = Number(malId.replace(/[^0-9]/g, '')) || null;
    return (
      activeServer.buildUrl({
        anilistId: numericId,
        malId: numericMal,
        episode: options.episode,
        lang: options.lang,
        start: options.start,
        accentColor: options.color,
        hardsub: options.hardsub,
        autoplay: options.autoplay,
      }) ?? buildEmbedUrl({ ...options, origin: anipmOrigin })
    );
  }, [activeServer, anipmOrigin, malId, options]);

  const { connected, playerState, lastError, logs, clearLogs, controls } =
    useAnipmPlayer({
      iframeRef,
      embedKey: embedUrl,
      enabled: activeServer.supportsTwoWaySdk,
      captureLogs: true,
      maxLogs: 30,
    });

  const handleQuickSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pickerQuery.trim().length < 2) return;
    setPickerLoading(true);
    try {
      const res = await searchTitles(pickerQuery, { limit: 6, adult: false });
      setPickerResults(res.data);
    } catch {
      setPickerResults([]);
    } finally {
      setPickerLoading(false);
    }
  };

  const applyTitle = (anime: AnimeTitle) => {
    setOptions((prev) => ({
      ...prev,
      idType: 'ani',
      id: String(anime.anilistId),
      episode: 1,
    }));
    if (anime.malId) {
      setMalId(String(anime.malId));
    }
    setPickerResults([]);
    setPickerQuery(anime.title);
  };

  const generatedCode = useMemo(() => {
    const cleanHex = options.color.replace('#', '').toLowerCase();
    const animeRef =
      options.idType === 'mal' ? `'mal-${options.id}'` : Number(options.id) || 154587;

    if (codeTab === 'iframe') {
      return `<iframe
  src="${embedUrl}"
  title="${activeServer.label} embedded anime player"
  style="width:100%;aspect-ratio:16/9;border:0"
  allow="autoplay; fullscreen; picture-in-picture; encrypted-media; screen-wake-lock"
  allowfullscreen
></iframe>`;
    }

    if (codeTab === 'sdk') {
      const sdkLines = [
        `  anime: ${animeRef},`,
        `  episode: ${options.episode},`,
        `  lang: '${options.lang}',`,
        options.hardsub ? `  hardsub: true,` : null,
        !options.autoplay ? `  autoplay: false,` : null,
        options.muted ? `  muted: true,` : null,
        !options.autonext ? `  autoNext: false,` : null,
        options.autoskip ? `  autoSkip: true,` : null,
        options.theater ? `  theater: true,` : null,
        !options.episodes ? `  episodes: false,` : null,
        options.start > 0 ? `  start: ${options.start},` : null,
        cleanHex ? `  color: '${cleanHex}',` : null,
        options.subtitles ? `  subtitles: '${options.subtitles}',` : null,
        !options.adult ? `  adult: false,` : null,
      ]
        .filter(Boolean)
        .join('\n');

      return `<div id="player"></div>
<script src="${anipmOrigin}/embed/sdk/v1.js"></script>
<script>
  const player = new AniPM.Player('#player', {
${sdkLines}
  });

  player.on('ready', (state) => {
    console.log('Playing', state.title, 'Ep', state.episode);
  });
  player.on('error', (err) => {
    if (err.code === 'sandboxed' || err.code === 'media-unavailable') {
      document.querySelector('#player').innerHTML =
        '<iframe src="https://vidnest.fun/anime/${options.id}/${options.episode}/${options.lang === 'dub' ? 'dub' : 'sub'}" style="width:100%;aspect-ratio:16/9;border:0" allowfullscreen></iframe>';
    }
  });
</script>`;
    }

    if (codeTab === 'markup') {
      const attrs = [
        `data-anipm-player`,
        `data-anime="${options.idType === 'mal' ? `mal-${options.id}` : options.id}"`,
        `data-episode="${options.episode}"`,
        `data-lang="${options.lang}"`,
        options.hardsub ? `data-hardsub="1"` : null,
        !options.autoplay ? `data-autoplay="0"` : null,
        options.autoskip ? `data-autoskip="1"` : null,
        cleanHex ? `data-color="${cleanHex}"` : null,
        !options.adult ? `data-adult="0"` : null,
      ]
        .filter(Boolean)
        .join(' ');

      return `<div ${attrs}></div>
<script src="${anipmOrigin}/embed/sdk/v1.js" defer></script>`;
    }

    return `const frame = document.querySelector('iframe');
const ORIGIN = '${anipmOrigin}';
let reqId = 0;

function send(cmd, args = {}) {
  frame.contentWindow.postMessage(
    { ns: 'anipm.player', v: 1, id: ++reqId, cmd, args },
    ORIGIN
  );
}

window.addEventListener('message', (event) => {
  if (event.origin !== ORIGIN || event.source !== frame.contentWindow) return;
  const msg = event.data;
  if (!msg || msg.ns !== 'anipm.player' || msg.v !== 1) return;
  if (msg.event) console.log(msg.event, msg.data);
});

frame.addEventListener('load', () => send('hello'));`;
  }, [activeServer.label, anipmOrigin, codeTab, embedUrl, options]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-10 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-5 border-b-2 border-[#1C1B1A] pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-hand text-2xl text-[#E33529]">
            playground · two-way player API &amp; failover hosts
          </p>
          <h1 className="mt-1 font-display text-5xl uppercase leading-none text-[#1C1B1A] sm:text-6xl">
            EMBED STUDIO
          </h1>
        </div>

        <div
          role="group"
          aria-label="Preview embed provider"
          className="inline-flex flex-wrap items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1 self-start lg:self-auto"
        >
          {STREAM_SERVERS.map((srv) => (
            <button
              key={srv.id}
              type="button"
              onClick={() => setServerId(srv.id)}
              className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                serverId === srv.id
                  ? 'bg-[#E33529] text-[#F3F3E9]'
                  : 'text-[#1C1B1A] hover:bg-[#1C1B1A]/8'
              }`}
            >
              {srv.label}
            </button>
          ))}
        </div>
      </div>

      {inSandbox && !activeServer.sandboxSafe && (
        <div className="mt-5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F4CED3] px-4 py-3 text-xs font-medium text-[#1C1B1A]">
          This preview runs inside a sandboxed frame, which {activeServer.label} blocks by design. Select VidNest, VidLink, or VidSrc above to preview playback here, or open the app in its own tab to test {activeServer.label} live commands.
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left: Preview Screen + Command Deck + Event Stream */}
        <div className="space-y-6 lg:col-span-7">
          <div className="overflow-hidden rounded-sm border-2 border-[#1C1B1A] bg-[#1C1B1A] shadow-[7px_7px_0_0_#1C1B1A]">
            <iframe
              key={embedUrl}
              ref={iframeRef}
              src={embedUrl}
              title="Embed Studio live preview"
              onLoad={() => controls.handshake()}
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media; screen-wake-lock"
              allowFullScreen
              referrerPolicy="origin"
              className="block aspect-video w-full border-0"
            />
          </div>

          <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1C1B1A]/15 pb-4">
              <h2 className="font-display text-2xl uppercase leading-none text-[#1C1B1A]">
                COMMAND DECK
              </h2>
              <span className="font-mono text-xs text-[#6B6862] tabular-nums">
                {!activeServer.supportsTwoWaySdk
                  ? `Failover host · ${activeServer.hostLabel}`
                  : connected
                    ? `Connected · ${playerState.status}`
                    : 'Awaiting handshake'}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => controls.togglePlay()}
                disabled={!connected}
                className="h-9 rounded-sm bg-[#E33529] px-3.5 font-mono text-xs font-semibold text-[#F3F3E9] hover:bg-[#1C1B1A] disabled:opacity-40 cursor-pointer"
              >
                togglePlay()
              </button>
              <button
                type="button"
                onClick={() => controls.seekBy(30)}
                disabled={!connected}
                className="h-9 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
              >
                seekBy(+30)
              </button>
              <button
                type="button"
                onClick={() =>
                  controls.setLanguage(playerState.lang === 'dub' ? 'sub' : 'dub')
                }
                disabled={!connected}
                className="h-9 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
              >
                setLanguage()
              </button>
              <button
                type="button"
                onClick={() => controls.next()}
                disabled={!connected}
                className="h-9 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
              >
                next()
              </button>
              <button
                type="button"
                onClick={() => controls.toggleTheater()}
                disabled={!connected}
                className="h-9 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
              >
                toggleTheater()
              </button>
              <button
                type="button"
                onClick={() => controls.setAmbient(!playerState.ambient)}
                disabled={!connected}
                className="h-9 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
              >
                setAmbient()
              </button>
              <button
                type="button"
                onClick={() => controls.setAccent('#2B52D9')}
                disabled={!connected}
                className="h-9 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
              >
                setAccent(#2B52D9)
              </button>
              <button
                type="button"
                onClick={() => controls.getState()}
                disabled={!connected}
                className="h-9 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-3 font-mono text-xs font-semibold text-[#1C1B1A] hover:border-[#1C1B1A] disabled:opacity-40 cursor-pointer"
              >
                getState()
              </button>
            </div>

            {lastError && (
              <p className="mt-3 font-mono text-xs font-semibold text-[#E33529]">
                {lastError}
              </p>
            )}
          </div>

          {/* Ink-on-Dark Specimen Event Console */}
          <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#1C1B1A] p-5 text-[#F3F3E9]">
            <div className="flex items-center justify-between gap-2 border-b border-[#F3F3E9]/15 pb-3.5">
              <div>
                <h2 className="font-display text-2xl uppercase leading-none text-[#F3F3E9]">
                  POSTMESSAGE EVENT STREAM
                </h2>
                <p className="mt-1 font-mono text-[11px] text-[#A09C92]">
                  Live events emitted by the embedded player
                </p>
              </div>
              <button
                type="button"
                onClick={clearLogs}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#F3F3E9]/25 px-2.5 font-mono text-xs text-[#F3F3E9] hover:border-[#E33529] hover:bg-[#E33529] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            </div>

            <div className="miru-scroll-dark mt-3 max-h-64 space-y-1.5 overflow-y-auto font-mono text-xs">
              {logs.length === 0 ? (
                <p className="py-6 text-center text-[#A09C92]">
                  Interact with the player or trigger a command to observe incoming messages.
                </p>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start gap-3 rounded-sm bg-[#272624] px-3 py-2"
                  >
                    <span className="shrink-0 text-[#A09C92] tabular-nums">
                      {entry.timestamp}
                    </span>
                    <span className="shrink-0 font-semibold text-[#E33529]">
                      {entry.event}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[#F3F3E9]">
                      {JSON.stringify(entry.data)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Parameters + Code Export */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-5">
            <h2 className="font-display text-2xl uppercase leading-none text-[#1C1B1A]">
              EMBED PARAMETERS
            </h2>

            <form onSubmit={handleQuickSearch} className="mt-4">
              <label
                htmlFor="studio-search"
                className="block font-mono text-[11px] uppercase text-[#6B6862]"
              >
                Find title by name
              </label>
              <div className="mt-1.5 flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6862]" />
                  <input
                    id="studio-search"
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Search to auto-fill AniList & MAL IDs…"
                    className="h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] pl-9 pr-3 text-xs text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={pickerLoading}
                  className="h-9 rounded-sm bg-[#1C1B1A] px-3.5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#E33529] cursor-pointer"
                >
                  {pickerLoading ? '…' : 'Find'}
                </button>
              </div>
              {pickerResults.length > 0 && (
                <div className="mt-2 divide-y divide-[#1C1B1A]/12 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9]">
                  {pickerResults.map((anime) => (
                    <button
                      key={anime.anilistId}
                      type="button"
                      onClick={() => applyTitle(anime)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-[#1C1B1A] hover:bg-[#FAF9F3] hover:text-[#E33529] cursor-pointer"
                    >
                      <span className="truncate">{anime.title}</span>
                      <span className="font-mono text-[11px] text-[#6B6862] tabular-nums shrink-0">
                        #{anime.anilistId}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </form>

            <div className="mt-4 grid grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="studio-id"
                  className="block font-mono text-[11px] uppercase text-[#6B6862]"
                >
                  AniList ID
                </label>
                <input
                  id="studio-id"
                  type="text"
                  value={options.id}
                  onChange={(e) =>
                    setOptions((p) => ({ ...p, id: e.target.value }))
                  }
                  className="mt-1.5 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2.5 font-mono text-xs text-[#1C1B1A] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="studio-mal"
                  className="block font-mono text-[11px] uppercase text-[#6B6862]"
                >
                  MAL ID
                </label>
                <input
                  id="studio-mal"
                  type="text"
                  value={malId}
                  onChange={(e) => setMalId(e.target.value)}
                  className="mt-1.5 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2.5 font-mono text-xs text-[#1C1B1A] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="studio-ep"
                  className="block font-mono text-[11px] uppercase text-[#6B6862]"
                >
                  Episode
                </label>
                <input
                  id="studio-ep"
                  type="number"
                  min={1}
                  value={options.episode}
                  onChange={(e) =>
                    setOptions((p) => ({
                      ...p,
                      episode: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="mt-1.5 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2.5 font-mono text-xs text-[#1C1B1A] tabular-nums"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="studio-lang"
                  className="block font-mono text-[11px] uppercase text-[#6B6862]"
                >
                  Audio / Language
                </label>
                <select
                  id="studio-lang"
                  value={options.lang}
                  onChange={(e) =>
                    setOptions((p) => ({
                      ...p,
                      lang: e.target.value as AudioLang,
                    }))
                  }
                  className="mt-1.5 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2.5 text-xs font-medium text-[#1C1B1A]"
                >
                  <option value="sub">sub (Japanese)</option>
                  <option value="dub">dub (English)</option>
                  <option value="vostfr">vostfr (French subs)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="studio-start"
                  className="block font-mono text-[11px] uppercase text-[#6B6862]"
                >
                  Start Time (sec)
                </label>
                <input
                  id="studio-start"
                  type="number"
                  min={0}
                  value={options.start}
                  onChange={(e) =>
                    setOptions((p) => ({
                      ...p,
                      start: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="mt-1.5 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2.5 font-mono text-xs text-[#1C1B1A] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="studio-color"
                  className="block font-mono text-[11px] uppercase text-[#6B6862]"
                >
                  Accent Color
                </label>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    id="studio-color"
                    type="color"
                    value={options.color}
                    onChange={(e) =>
                      setOptions((p) => ({ ...p, color: e.target.value }))
                    }
                    className="h-9 w-11 cursor-pointer rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] p-1"
                  />
                  <input
                    type="text"
                    value={options.color}
                    aria-label="Accent hex value"
                    onChange={(e) =>
                      setOptions((p) => ({ ...p, color: e.target.value }))
                    }
                    className="h-9 flex-1 rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2.5 font-mono text-xs text-[#1C1B1A]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="studio-subs"
                  className="block font-mono text-[11px] uppercase text-[#6B6862]"
                >
                  Initial Subtitles
                </label>
                <input
                  id="studio-subs"
                  type="text"
                  value={options.subtitles}
                  onChange={(e) =>
                    setOptions((p) => ({ ...p, subtitles: e.target.value }))
                  }
                  placeholder="e.g. en, fr, es, off"
                  className="mt-1.5 h-9 w-full rounded-sm border-[1.5px] border-[#1C1B1A]/35 bg-[#F3F3E9] px-2.5 text-xs text-[#1C1B1A] placeholder:text-[#A09C92]"
                />
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2 border-t border-[#1C1B1A]/15 pt-4 text-xs font-medium text-[#1C1B1A]">
              {(
                [
                  { key: 'autoplay', label: 'Autoplay' },
                  { key: 'muted', label: 'Start muted' },
                  { key: 'autonext', label: 'Auto-next' },
                  { key: 'autoskip', label: 'Auto-skip intro' },
                  { key: 'hardsub', label: 'Prefer hardsub' },
                  { key: 'theater', label: 'Start in theater' },
                  { key: 'episodes', label: 'Episode drawer' },
                  { key: 'adult', label: 'Allow 18+ titles' },
                ] as const
              ).map((flag) => (
                <label
                  key={flag.key}
                  className="flex items-center gap-2.5 rounded-sm border border-[#1C1B1A]/15 bg-[#F3F3E9] px-3 py-2 cursor-pointer hover:border-[#1C1B1A]"
                >
                  <input
                    type="checkbox"
                    checked={options[flag.key]}
                    onChange={(e) =>
                      setOptions((p) => ({
                        ...p,
                        [flag.key]: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 accent-[#E33529]"
                  />
                  <span>{flag.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#1C1B1A] p-5 text-[#F3F3E9]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Code snippet format"
                className="inline-flex items-center gap-1 rounded-sm border border-[#F3F3E9]/20 bg-[#272624] p-1"
              >
                {(
                  [
                    { id: 'iframe', label: 'iframe' },
                    { id: 'sdk', label: 'JS SDK' },
                    { id: 'markup', label: 'Markup' },
                    { id: 'postmessage', label: 'postMessage' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={codeTab === t.id}
                    onClick={() => setCodeTab(t.id)}
                    className={`h-7 rounded-sm px-2.5 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      codeTab === t.id
                        ? 'bg-[#E33529] text-[#F3F3E9]'
                        : 'text-[#A09C92] hover:text-[#F3F3E9]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[#F3F3E9]/25 bg-[#272624] px-3 font-mono text-xs font-semibold text-[#F3F3E9] hover:border-[#E33529] hover:bg-[#E33529] cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>

            <pre className="miru-scroll-dark mt-4 overflow-x-auto rounded-sm border border-[#F3F3E9]/12 bg-[#141312] p-4 font-mono text-xs leading-relaxed text-[#F3F3E9]">
              <code>{generatedCode}</code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
