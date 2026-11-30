export type AudioLang = 'sub' | 'dub' | 'vostfr';

export interface EpisodeCounts {
  total: number;
  sub: number;
  dub: number;
}

export interface AnimeTitle {
  anilistId: number;
  malId: number | null;
  title: string;
  nativeTitle: string | null;
  format: string | null;
  status: string | null;
  year: number | null;
  season: string | null;
  score: number | null;
  rating: string | null;
  durationMinutes: number | null;
  episodes: EpisodeCounts;
  genres: string[];
  studios: string[];
  adult: boolean;
  synopsis: string | null;
  poster: string | null;
  banner: string | null;
  url: string | null;
  embed: string;
  views?: number;
}

export interface EpisodeAvailability {
  sub: boolean;
  dub: boolean;
  subHard: boolean;
  dubHard: boolean;
}

export interface SeriesEpisode {
  number: number;
  title: string | null;
  runtimeSeconds: number | null;
  aired: string | null;
  thumbnail: string | null;
  available: EpisodeAvailability;
  embed: {
    sub?: string;
    dub?: string;
  };
}

export interface AnimeSeries extends AnimeTitle {
  episodeList: SeriesEpisode[];
}

export interface RecentEpisodeItem {
  anilistId: number;
  title: string;
  poster: string | null;
  episode: number;
  episodeTitle: string | null;
  sub: boolean;
  dub: boolean;
  addedAt: string;
  runtimeSeconds: number | null;
  adult: boolean;
  embed: string;
}

export interface ScheduleItem {
  anilistId: number;
  title: string;
  nativeTitle: string | null;
  poster: string | null;
  episode: number;
  kind: 'sub' | 'dub';
  airingAt: string;
  final: boolean;
  delayed: boolean;
  onAniPm: boolean;
  adult: boolean;
  embed: string | null;
}

export interface LookupItem {
  query?: string | number;
  found?: boolean;
  anilistId: number | null;
  malId: number | null;
  title?: string | null;
  poster?: string | null;
  episodes?: EpisodeCounts | null;
  embed?: string | null;
  adult?: boolean;
}

export interface TopResponse {
  data: AnimeTitle[];
  range: string;
  total: number;
}

export interface RecentResponse {
  data: RecentEpisodeItem[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface SearchResponse {
  data: AnimeTitle[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface ScheduleResponse {
  data: ScheduleItem[];
}

export interface PlayerQuality {
  height: number;
  bitrate?: number;
}

export interface PlayerSubtitleTrack {
  label: string;
  language?: string;
  showing?: boolean;
}

export interface PlayerState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  awaitingPress?: boolean;
  anilistId?: number;
  malId?: number;
  title?: string;
  episode?: number;
  lang?: 'sub' | 'dub';
  hardsub?: boolean;
  currentTime: number;
  duration: number;
  paused: boolean;
  ended: boolean;
  buffering: boolean;
  volume?: number;
  muted?: boolean;
  playbackRate?: number;
  quality?: { height: number } | null;
  qualities?: PlayerQuality[];
  subtitles?: { enabled: boolean; label?: string | null } | null;
  subtitleTracks?: PlayerSubtitleTrack[];
  availability?: EpisodeAvailability;
  hasPrevious?: boolean;
  hasNext?: boolean;
  fullscreen?: boolean;
  autoNext?: boolean;
  autoSkip?: boolean;
  theater?: boolean;
  ambient?: boolean | null;
}

export interface PlayerEventLog {
  id: string;
  timestamp: string;
  event: string;
  data: unknown;
}

export interface WatchProgress {
  anilistId: number;
  title: string;
  poster: string | null;
  episode: number;
  totalEpisodes: number;
  lang: AudioLang;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface SavedTitle {
  anilistId: number;
  malId: number | null;
  title: string;
  nativeTitle: string | null;
  poster: string | null;
  format: string | null;
  year: number | null;
  score: number | null;
  episodes: EpisodeCounts;
  savedAt: number;
}

export interface EmbedOptions {
  idType: 'ani' | 'mal';
  id: string;
  episode: number;
  lang: AudioLang;
  hardsub: boolean;
  autoplay: boolean;
  muted: boolean;
  poster: boolean;
  autonext: boolean;
  autoskip: boolean;
  theater: boolean;
  episodes: boolean;
  color: string;
  subtitles: string;
  start: number;
  adult: boolean;
}
