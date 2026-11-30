import { useState } from 'react';
import { Bookmark, Play, Trash2 } from 'lucide-react';
import { formatClock } from '../services/anipmApi';
import type { AudioLang, SavedTitle, WatchProgress } from '../types/anipm';
import { AnimePoster } from './AnimePoster';

interface WatchlistViewProps {
  watchlist: SavedTitle[];
  history: WatchProgress[];
  onWatch: (anilistId: number, episode?: number, lang?: AudioLang, start?: number) => void;
  onRemoveSaved: (anime: SavedTitle) => void;
  onRemoveHistory: (anilistId: number) => void;
  onClearHistory: () => void;
  onExplore: () => void;
}

export function WatchlistView({
  watchlist,
  history,
  onWatch,
  onRemoveSaved,
  onRemoveHistory,
  onClearHistory,
  onExplore,
}: WatchlistViewProps) {
  const [tab, setTab] = useState<'saved' | 'history'>(
    watchlist.length > 0 ? 'saved' : history.length > 0 ? 'history' : 'saved'
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-10 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-5 border-b-2 border-[#1C1B1A] pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-hand text-2xl text-[#E33529]">
            your personal scrapbook · saved locally
          </p>
          <h1 className="mt-1 font-display text-5xl uppercase leading-none text-[#1C1B1A] sm:text-6xl">
            YOUR WATCHLIST
          </h1>
        </div>

        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-label="Library tabs"
            className="inline-flex items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1"
          >
            <button
              type="button"
              onClick={() => setTab('saved')}
              className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'saved'
                  ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                  : 'text-[#6B6862] hover:text-[#1C1B1A]'
              }`}
            >
              Saved ({watchlist.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'history'
                  ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                  : 'text-[#6B6862] hover:text-[#1C1B1A]'
              }`}
            >
              History ({history.length})
            </button>
          </div>

          {tab === 'history' && history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex h-10 items-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3.5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] hover:border-[#E33529] hover:bg-[#E33529] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear history
            </button>
          )}
        </div>
      </div>

      {tab === 'saved' ? (
        watchlist.length === 0 ? (
          <div className="mt-12 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-14 text-center shadow-[6px_6px_0_0_#1C1B1A]">
            <Bookmark className="mx-auto h-6 w-6 text-[#E33529]" aria-hidden="true" />
            <p className="mt-3 font-hand text-2xl text-[#E33529]">nothing pinned yet!</p>
            <h2 className="mt-1 font-display text-3xl uppercase text-[#1C1B1A]">
              YOUR ARCHIVE IS EMPTY
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#6B6862]">
              Save any anime from Discover or the Screening Room to pin it to your personal watchlist.
            </p>
            <button
              type="button"
              onClick={onExplore}
              className="mt-7 inline-flex h-11 items-center rounded-sm bg-[#E33529] px-6 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
            >
              Browse Discover
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {watchlist.map((anime) => (
              <article key={anime.anilistId} className="group flex flex-col">
                <div className="poster-card-lift relative aspect-[2/3] overflow-hidden rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1.5">
                  <button
                    type="button"
                    onClick={() => onWatch(anime.anilistId, 1, 'sub')}
                    className="block h-full w-full overflow-hidden cursor-pointer"
                    aria-label={`Watch ${anime.title}`}
                  >
                    <AnimePoster
                      src={anime.poster}
                      title={anime.title}
                      className="h-full w-full"
                      imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveSaved(anime)}
                    aria-label={`Remove ${anime.title} from watchlist`}
                    className="absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#1C1B1A] bg-[#F3F3E9] text-[#1C1B1A] transition-colors hover:border-[#E33529] hover:bg-[#E33529] hover:text-[#F3F3E9] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onWatch(anime.anilistId, 1, 'sub')}
                  className="mt-3 text-left cursor-pointer"
                >
                  <h2 className="text-sm font-semibold text-[#1C1B1A] line-clamp-1 group-hover:text-[#E33529] transition-colors">
                    {anime.title}
                  </h2>
                  <p className="mt-0.5 font-mono text-[11px] text-[#6B6862] tabular-nums">
                    {[
                      anime.format,
                      anime.year,
                      anime.score ? anime.score.toFixed(1) : null,
                      anime.episodes.sub > 0 ? `${anime.episodes.sub} ep` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </button>
              </article>
            ))}
          </div>
        )
      ) : history.length === 0 ? (
        <div className="mt-12 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-14 text-center shadow-[6px_6px_0_0_#1C1B1A]">
          <Play className="mx-auto h-6 w-6 text-[#E33529]" aria-hidden="true" />
          <p className="mt-3 font-hand text-2xl text-[#E33529]">fresh tape</p>
          <h2 className="mt-1 font-display text-3xl uppercase text-[#1C1B1A]">
            NO WATCH HISTORY YET
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[#6B6862]">
            Playback timestamps sync automatically as you watch so you can jump right back into any episode.
          </p>
          <button
            type="button"
            onClick={onExplore}
            className="mt-7 inline-flex h-11 items-center rounded-sm bg-[#E33529] px-6 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
          >
            Start Watching
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {history.map((item) => {
            const pct =
              item.duration > 0
                ? Math.min(100, Math.round((item.currentTime / item.duration) * 100))
                : 0;
            return (
              <div
                key={item.anilistId}
                className="poster-card-lift flex items-center gap-4 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-4"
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
                  aria-label={`Resume ${item.title}`}
                >
                  <AnimePoster
                    src={item.poster}
                    title={item.title}
                    className="h-24 w-16 border border-[#1C1B1A]/25"
                  />
                </button>

                <div className="min-w-0 flex-1">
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
                    className="block w-full text-left cursor-pointer"
                  >
                    <h2 className="truncate font-display text-xl uppercase leading-tight text-[#1C1B1A] hover:text-[#E33529]">
                      {item.title}
                    </h2>
                  </button>
                  <p className="mt-1 font-mono text-xs text-[#6B6862] tabular-nums">
                    Ep {item.episode}
                    {item.totalEpisodes > 0 ? ` / ${item.totalEpisodes}` : ''} ·{' '}
                    {item.lang.toUpperCase()}
                  </p>

                  <div className="mt-3 flex items-center gap-2.5">
                    <div className="h-1.5 flex-1 overflow-hidden bg-[#1C1B1A]/12">
                      <div
                        className="h-full bg-[#E33529]"
                        style={{ width: `${Math.max(5, pct)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] text-[#6B6862] tabular-nums">
                      {formatClock(item.currentTime)} / {formatClock(item.duration)}
                    </span>
                  </div>

                  <div className="mt-3.5 flex items-center gap-2">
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
                      aria-label={`Remove ${item.title} from history`}
                      className="inline-flex h-8 items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A]/35 px-2.5 font-mono text-xs text-[#6B6862] hover:border-[#1C1B1A] hover:text-[#1C1B1A] cursor-pointer"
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
    </div>
  );
}
