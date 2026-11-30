import type { AudioLang } from '../types/anipm';
import { buildEmbedUrl } from './anipmApi';

export type StreamServerId = 'anipm-pk' | 'anipm' | 'vidnest' | 'vidlink' | 'vidsrc';

export interface StreamServer {
  id: StreamServerId;
  label: string;
  hostLabel: string;
  supportsTwoWaySdk: boolean;
  sandboxSafe: boolean;
  requiresMalId: boolean;
  supportsLang: boolean;
  supportsHindi: boolean;
  preservesTimestamp: boolean;
  buildUrl: (params: {
    anilistId: number;
    malId?: number | null;
    episode: number;
    lang: AudioLang;
    start?: number;
    accentColor?: string;
    hardsub?: boolean;
    autoplay?: boolean;
  }) => string | null;
}

/**
 * Mirrors the exact sandbox check used by ani.pm embeds (`document.domain` + opaque origin)
 * so we know immediately whether nested iframes inherit a sandbox restriction.
 */
export function isSandboxedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  let framed = false;
  try {
    framed = window.top !== window.self;
  } catch {
    framed = true;
  }
  if (!framed) return false;

  try {
    if (String(window.origin) === 'null') return true;
  } catch {
    return true;
  }

  try {
    // eslint-disable-next-line no-self-assign
    document.domain = document.domain;
  } catch (err) {
    const e = err as { name?: string; message?: string };
    const msg = String(e?.message || err).toLowerCase();
    if (
      msg.includes('sandbox') ||
      (e?.name === 'SecurityError' && !msg.includes('permission') && !msg.includes('feature'))
    ) {
      return true;
    }
  }
  return false;
}

export const STREAM_SERVERS: StreamServer[] = [
  {
    id: 'anipm-pk',
    label: 'ani.pm (PK)',
    hostLabel: 'anipm.pk',
    supportsTwoWaySdk: true,
    sandboxSafe: false,
    requiresMalId: false,
    supportsLang: true,
    supportsHindi: false,
    preservesTimestamp: true,
    buildUrl: ({ anilistId, episode, lang, start, accentColor, hardsub, autoplay }) =>
      buildEmbedUrl({
        origin: 'https://anipm.pk',
        idType: 'ani',
        id: String(anilistId),
        episode,
        lang: lang === 'hindi' ? 'sub' : lang,
        start,
        hardsub,
        autoplay: autoplay ?? false,
        autonext: true,
        color: accentColor,
        adult: false,
      }),
  },
  {
    id: 'anipm',
    label: 'ani.pm',
    hostLabel: 'ani.pm',
    supportsTwoWaySdk: true,
    sandboxSafe: false,
    requiresMalId: false,
    supportsLang: true,
    supportsHindi: false,
    preservesTimestamp: true,
    buildUrl: ({ anilistId, episode, lang, start, accentColor, hardsub, autoplay }) =>
      buildEmbedUrl({
        origin: 'https://ani.pm',
        idType: 'ani',
        id: String(anilistId),
        episode,
        lang: lang === 'hindi' ? 'sub' : lang,
        start,
        hardsub,
        autoplay: autoplay ?? false,
        autonext: true,
        color: accentColor,
        adult: false,
      }),
  },
  {
    id: 'vidnest',
    label: 'VidNest',
    hostLabel: 'vidnest.fun',
    supportsTwoWaySdk: false,
    sandboxSafe: true,
    requiresMalId: false,
    supportsLang: true,
    supportsHindi: true,
    preservesTimestamp: false,
    buildUrl: ({ anilistId, episode, lang }) => {
      const track = lang === 'hindi' ? 'hindi' : lang === 'dub' ? 'dub' : 'sub';
      return `https://vidnest.fun/anime/${anilistId}/${Math.max(1, episode)}/${track}`;
    },
  },
  {
    id: 'vidlink',
    label: 'VidLink',
    hostLabel: 'vidlink.pro',
    supportsTwoWaySdk: false,
    sandboxSafe: true,
    requiresMalId: true,
    supportsLang: true,
    supportsHindi: false,
    preservesTimestamp: false,
    buildUrl: ({ malId, episode, lang, accentColor }) => {
      if (!malId) return null;
      const track = lang === 'dub' ? 'dub' : 'sub';
      const qs = new URLSearchParams({
        fallback: 'true',
        nextbutton: 'true',
        title: 'false',
      });
      if (accentColor) {
        const hex = accentColor.replace('#', '').trim();
        if (/^[0-9a-fA-F]{6}$/.test(hex)) {
          qs.set('primaryColor', hex.toLowerCase());
        }
      }
      return `https://vidlink.pro/anime/${malId}/${Math.max(1, episode)}/${track}?${qs.toString()}`;
    },
  },
  {
    id: 'vidsrc',
    label: 'VidSrc',
    hostLabel: 'vidsrc.su',
    supportsTwoWaySdk: false,
    sandboxSafe: true,
    requiresMalId: false,
    supportsLang: false,
    supportsHindi: false,
    preservesTimestamp: false,
    buildUrl: ({ anilistId, episode }) =>
      `https://vidsrc.su/embed/anime/${anilistId}/${Math.max(1, episode)}`,
  },
];

export function getServerById(id: StreamServerId): StreamServer {
  return STREAM_SERVERS.find((s) => s.id === id) ?? STREAM_SERVERS[0];
}

export function getDefaultServerId(
  malId?: number | null,
  preferredLang?: AudioLang
): StreamServerId {
  if (preferredLang === 'hindi') {
    return 'vidnest';
  }
  if (isSandboxedFrame()) {
    return malId ? 'vidlink' : 'vidnest';
  }
  return 'anipm-pk';
}

export function getNextFailoverServer(
  currentId: StreamServerId,
  malId?: number | null,
  excludeIds: StreamServerId[] = []
): StreamServer | null {
  const blocked = new Set<StreamServerId>([currentId, ...excludeIds]);
  const startIdx = STREAM_SERVERS.findIndex((s) => s.id === currentId);
  const ordered = [
    ...STREAM_SERVERS.slice(startIdx + 1),
    ...STREAM_SERVERS.slice(0, Math.max(0, startIdx)),
  ];

  for (const server of ordered) {
    if (blocked.has(server.id)) continue;
    if (server.requiresMalId && !malId) continue;
    return server;
  }
  return null;
}
