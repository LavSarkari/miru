import { useEffect, useState } from 'react';
import { ArrowRight, Play, Search, X } from 'lucide-react';
import { lookupByIds, searchTitles } from '../services/anipmApi';
import type { AnimeTitle, AudioLang, LookupItem } from '../types/anipm';
import { AnimePoster } from './AnimePoster';

interface SearchViewProps {
  onWatch: (anilistId: number, episode?: number, lang?: AudioLang) => void;
}

const SUGGESTED_QUERIES = [
  'Frieren',
  'One Piece',
  'Chainsaw Man',
  'Jujutsu Kaisen',
  'Vinland Saga',
  'Cowboy Bebop',
  'Monster',
  'Mushishi',
];

export function SearchView({ onWatch }: SearchViewProps) {
  const [mode, setMode] = useState<'title' | 'lookup'>('title');

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AnimeTitle[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [idSource, setIdSource] = useState<'anilist' | 'mal'>('anilist');
  const [idInput, setIdInput] = useState('154587, 21, 16498');
  const [lookupResults, setLookupResults] = useState<LookupItem[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'title') return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setTotal(0);
      setHasMore(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      searchTitles(trimmed, { page: 1, limit: 24, adult: false }, controller.signal)
        .then((res) => {
          setResults(res.data);
          setPage(1);
          setTotal(res.total);
          setHasMore(res.hasMore);
        })
        .catch((err) => {
          if (err.name !== 'AbortError') {
            setError(err.message || 'Search failed.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, mode]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await searchTitles(query, {
        page: nextPage,
        limit: 24,
        adult: false,
      });
      setResults((prev) => [...prev, ...res.data]);
      setPage(nextPage);
      setHasMore(res.hasMore);
    } catch {
      // keep existing results
    } finally {
      setLoadingMore(false);
    }
  };

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedIds = idInput
      .split(/[\s,]+/)
      .map((token) => Number(token.replace(/[^0-9]/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0);

    if (parsedIds.length === 0) {
      setLookupError('Enter one or more numeric AniList or MyAnimeList IDs.');
      return;
    }

    setLookupLoading(true);
    setLookupError(null);
    try {
      const items = await lookupByIds(
        idSource === 'anilist' ? { anilist: parsedIds } : { mal: parsedIds }
      );
      setLookupResults(items);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setLookupLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-10 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-5 border-b-2 border-[#1C1B1A] pb-7 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-hand text-2xl text-[#E33529]">
            dig through romaji, english &amp; native titles
          </p>
          <h1 className="mt-1 font-display text-5xl uppercase leading-none text-[#1C1B1A] sm:text-6xl">
            CATALOGUE SEARCH
          </h1>
        </div>

        <div
          role="group"
          aria-label="Search mode"
          className="inline-flex items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1 self-start md:self-auto"
        >
          <button
            type="button"
            onClick={() => setMode('title')}
            className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'title'
                ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                : 'text-[#6B6862] hover:text-[#1C1B1A]'
            }`}
          >
            Title Search
          </button>
          <button
            type="button"
            onClick={() => setMode('lookup')}
            className={`h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'lookup'
                ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                : 'text-[#6B6862] hover:text-[#1C1B1A]'
            }`}
          >
            ID Lookup
          </button>
        </div>
      </div>

      {mode === 'title' ? (
        <div className="mt-8">
          {/* Oversized Monumental Editorial Search Bar */}
          <div className="relative max-w-3xl">
            <Search
              className="pointer-events-none absolute left-0 top-1/2 h-6 w-6 -translate-y-1/2 text-[#E33529]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="TYPE A TITLE TO SEARCH…"
              autoFocus
              aria-label="Search anime catalogue"
              className="h-16 w-full border-b-2 border-[#1C1B1A] bg-transparent pl-10 pr-10 font-display text-3xl uppercase text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529] focus:outline-none sm:text-4xl"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search query"
                className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-sm text-[#6B6862] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {query.trim().length < 2 && (
            <div className="mt-7">
              <p className="font-hand text-xl text-[#6B6862]">
                or try one of these crowd pleasers ↓
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTED_QUERIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setQuery(q)}
                    className="h-10 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-4 font-mono text-xs font-semibold text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div className="mt-10 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {Array.from({ length: 12 }).map((_, idx) => (
                <div key={idx} className="space-y-2.5">
                  <div className="aspect-[2/3] rounded-sm bg-[#E5E4D7] animate-pulse" />
                  <div className="h-4 w-4/5 bg-[#1C1B1A]/10 animate-pulse" />
                  <div className="h-3 w-3/5 bg-[#1C1B1A]/8 animate-pulse" />
                </div>
              ))}
            </div>
          ) : error ? (
            <p className="mt-8 font-mono text-sm font-semibold text-[#E33529]">{error}</p>
          ) : query.trim().length >= 2 && results.length === 0 ? (
            <div className="mt-10 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-12 text-center">
              <p className="font-hand text-2xl text-[#E33529]">uh oh, empty shelf</p>
              <p className="mt-1 font-display text-3xl uppercase text-[#1C1B1A]">
                No titles found matching “{query.trim()}”
              </p>
            </div>
          ) : results.length > 0 ? (
            <div className="mt-10">
              <p className="mb-6 font-mono text-xs font-semibold text-[#6B6862] tabular-nums">
                Showing {results.length} of {total} indexed works
              </p>

              <div className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {results.map((anime) => (
                  <article key={anime.anilistId} className="group flex flex-col">
                    <button
                      type="button"
                      onClick={() => onWatch(anime.anilistId, 1, 'sub')}
                      className="text-left cursor-pointer"
                    >
                      <div className="poster-card-lift relative aspect-[2/3] overflow-hidden rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1.5">
                        <div className="h-full w-full overflow-hidden">
                          <AnimePoster
                            src={anime.poster}
                            title={anime.title}
                            className="h-full w-full"
                            imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                          />
                        </div>
                      </div>
                      <h2 className="mt-3 text-sm font-semibold text-[#1C1B1A] line-clamp-1 group-hover:text-[#E33529] transition-colors">
                        {anime.title}
                      </h2>
                      <p className="mt-0.5 font-mono text-[11px] text-[#6B6862] tabular-nums truncate">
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

              {hasMore && (
                <div className="mt-10 flex justify-center">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="poster-card-lift inline-flex h-11 items-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-7 font-mono text-xs font-semibold uppercase text-[#1C1B1A] hover:bg-[#1C1B1A] hover:text-[#F3F3E9] disabled:opacity-50 cursor-pointer"
                  >
                    {loadingMore ? 'Loading more…' : 'Load more results'}
                  </button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-8 max-w-4xl">
          <form
            onSubmit={handleLookupSubmit}
            className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-6 shadow-[6px_6px_0_0_#1C1B1A]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="lookup-ids" className="text-sm font-semibold text-[#1C1B1A]">
                Batch map up to 50 IDs via{' '}
                <code className="font-mono text-xs text-[#E33529]">
                  /api/partner/v1/lookup
                </code>
              </label>

              <div
                role="group"
                aria-label="ID database"
                className="inline-flex items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] p-1"
              >
                <button
                  type="button"
                  onClick={() => {
                    setIdSource('anilist');
                    setIdInput('154587, 21, 16498');
                  }}
                  className={`h-7 rounded-sm px-2.5 font-mono text-xs font-semibold cursor-pointer ${
                    idSource === 'anilist'
                      ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                      : 'text-[#6B6862] hover:text-[#1C1B1A]'
                  }`}
                >
                  AniList IDs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIdSource('mal');
                    setIdInput('52991, 21, 16498');
                  }}
                  className={`h-7 rounded-sm px-2.5 font-mono text-xs font-semibold cursor-pointer ${
                    idSource === 'mal'
                      ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                      : 'text-[#6B6862] hover:text-[#1C1B1A]'
                  }`}
                >
                  MyAnimeList IDs
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
              <input
                id="lookup-ids"
                type="text"
                value={idInput}
                onChange={(e) => setIdInput(e.target.value)}
                placeholder="e.g. 154587, 21, 16498"
                className="h-11 flex-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3.5 font-mono text-sm text-[#1C1B1A] placeholder:text-[#A09C92] focus:border-[#E33529] focus:outline-none"
              />
              <button
                type="submit"
                disabled={lookupLoading}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-sm bg-[#E33529] px-5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {lookupLoading ? 'Resolving…' : 'Resolve IDs'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            {lookupError && (
              <p className="mt-3 font-mono text-xs font-semibold text-[#E33529]">
                {lookupError}
              </p>
            )}
          </form>

          {lookupResults.length > 0 && (
            <div className="mt-7 overflow-x-auto rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3]">
              <table className="w-full text-left text-sm">
                <thead className="border-b-[1.5px] border-[#1C1B1A] bg-[#1C1B1A] font-mono text-xs uppercase text-[#F3F3E9]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Title</th>
                    <th className="px-4 py-3 font-semibold">AniList</th>
                    <th className="px-4 py-3 font-semibold">MAL</th>
                    <th className="px-4 py-3 font-semibold">Sub / Dub</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C1B1A]/15">
                  {lookupResults.map((row, i) => {
                    const available = Boolean(row.anilistId && row.embed);
                    return (
                      <tr
                        key={`${row.anilistId ?? row.malId ?? i}`}
                        className="hover:bg-[#F3F3E9]"
                      >
                        <td className="px-4 py-3.5 font-display text-lg uppercase text-[#1C1B1A]">
                          {row.title ||
                            (available ? `Anime #${row.anilistId}` : 'Not indexed')}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[#6B6862] tabular-nums">
                          {row.anilistId ?? '—'}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[#6B6862] tabular-nums">
                          {row.malId ?? '—'}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[#1C1B1A] tabular-nums">
                          {row.episodes
                            ? `${row.episodes.sub} / ${row.episodes.dub}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {available && row.anilistId ? (
                            <button
                              type="button"
                              onClick={() => onWatch(row.anilistId!, 1, 'sub')}
                              className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#E33529] px-3 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              Watch
                            </button>
                          ) : (
                            <span className="font-mono text-xs text-[#A09C92]">
                              Unavailable
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
