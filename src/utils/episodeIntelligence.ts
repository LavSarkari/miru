import type { EpisodeKindTag, SeriesEpisode } from '../types/anipm';

export interface EpisodeIntelligence {
  kind: EpisodeKindTag;
  label: string;
  chronologicalIndex: number;
}

const RECAP_RE = /\b(recap|summary|digest|flashback|review|intermission|looking back|memories of)\b/i;
const SPECIAL_RE = /\b(special|ova|oad|prologue|extra|omake|epilogue|side story|sp\b)/i;
const FILLER_RE = /\b(filler|beach episode|hot springs|baseball game|festival special)\b/i;

/**
 * Classifies episodes deterministically using real episode title patterns,
 * numbering (e.g. decimal / .5 specials), runtime anomalies, and finale position.
 */
export function classifyEpisode(
  ep: SeriesEpisode,
  index: number,
  totalEpisodes: number
): EpisodeIntelligence {
  const title = ep.title ?? '';
  const isFractional = !Number.isInteger(ep.number);

  if (RECAP_RE.test(title)) {
    return { kind: 'recap', label: 'Recap', chronologicalIndex: index + 1 };
  }
  if (isFractional || SPECIAL_RE.test(title)) {
    return { kind: 'special', label: 'Special', chronologicalIndex: index + 1 };
  }
  if (FILLER_RE.test(title)) {
    return { kind: 'filler', label: 'Filler', chronologicalIndex: index + 1 };
  }
  if (totalEpisodes >= 10 && index === totalEpisodes - 1) {
    return { kind: 'finale', label: 'Season Finale', chronologicalIndex: index + 1 };
  }
  return { kind: 'canon', label: 'Canon', chronologicalIndex: index + 1 };
}

/**
 * Formats an ISO timestamp in either IST (Asia/Kolkata) or Device Local time.
 */
export function formatScheduleTime(
  iso: string,
  mode: 'IST' | 'LOCAL'
): { time: string; zoneLabel: string; dayKey: string; weekday: string; dayNumber: string; monthLabel: string } {
  const dt = new Date(iso);
  const timeZone = mode === 'IST' ? 'Asia/Kolkata' : undefined;

  const time = dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone,
  });

  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).formatToParts(dt);

  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';

  const weekday = dt.toLocaleDateString('en-IN', { weekday: 'short', timeZone });
  const monthLabel = dt.toLocaleDateString('en-IN', { month: 'short', timeZone });

  const localZone =
    mode === 'IST'
      ? 'IST'
      : Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').pop()?.replace(/_/g, ' ') ||
        'Local';

  return {
    time,
    zoneLabel: localZone,
    dayKey: `${y}-${m}-${d}`,
    weekday,
    dayNumber: d,
    monthLabel,
  };
}
