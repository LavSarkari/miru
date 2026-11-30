import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring } from 'motion/react';
import { Play, RotateCcw } from 'lucide-react';
import { formatRelativeTime, getWeeklySchedule } from '../services/anipmApi';
import type { AudioLang, ScheduleItem } from '../types/anipm';
import { playDialTick } from '../utils/soundFx';
import { AnimePoster } from './AnimePoster';

interface ScheduleViewProps {
  onWatch: (anilistId: number, episode: number, lang: AudioLang) => void;
}

type KindFilter = 'all' | 'sub' | 'dub' | 'playable';

interface DayGroup {
  key: string;
  weekday: string;
  dayNumber: string;
  monthLabel: string;
  isToday: boolean;
  items: ScheduleItem[];
}

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ScheduleView({ onWatch }: ScheduleViewProps) {
  const [items, setItems] = useState<ScheduleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string>('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [retryToken, setRetryToken] = useState(0);

  // Floating Spring-Tracked Polaroid Preview on schedule ledger rows
  const [hoveredItem, setHoveredItem] = useState<ScheduleItem | null>(null);
  const previewRawX = useMotionValue(0);
  const previewRawY = useMotionValue(0);
  const previewX = useSpring(previewRawX, { stiffness: 320, damping: 28 });
  const previewY = useSpring(previewRawY, { stiffness: 320, damping: 28 });

  const localTimezone = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time',
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    getWeeklySchedule({ adult: false }, controller.signal)
      .then((res) => {
        setItems(res.data);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err.message || 'Unable to load weekly schedule.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [retryToken]);

  const dayGroups = useMemo<DayGroup[]>(() => {
    const todayKey = getLocalDayKey(new Date());
    const map = new Map<string, ScheduleItem[]>();

    const sorted = [...items].sort(
      (a, b) => new Date(a.airingAt).getTime() - new Date(b.airingAt).getTime()
    );

    for (const item of sorted) {
      const dt = new Date(item.airingAt);
      if (Number.isNaN(dt.getTime())) continue;
      const key = getLocalDayKey(dt);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }

    return Array.from(map.entries()).map(([key, groupItems]) => {
      const dt = new Date(`${key}T12:00:00`);
      const weekday = dt.toLocaleDateString(undefined, { weekday: 'short' });
      const dayNumber = String(dt.getDate()).padStart(2, '0');
      const monthLabel = dt.toLocaleDateString(undefined, { month: 'short' });
      return {
        key,
        weekday,
        dayNumber,
        monthLabel,
        isToday: key === todayKey,
        items: groupItems,
      };
    });
  }, [items]);

  useEffect(() => {
    if (dayGroups.length === 0) return;
    if (selectedDay && dayGroups.some((g) => g.key === selectedDay)) return;
    const today = dayGroups.find((g) => g.isToday);
    setSelectedDay(today ? today.key : dayGroups[0].key);
  }, [dayGroups, selectedDay]);

  const activeGroup = dayGroups.find((g) => g.key === selectedDay) ?? dayGroups[0] ?? null;

  const filteredItems = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.items.filter((item) => {
      if (kindFilter === 'sub') return item.kind === 'sub';
      if (kindFilter === 'dub') return item.kind === 'dub';
      if (kindFilter === 'playable') return item.onAniPm;
      return true;
    });
  }, [activeGroup, kindFilter]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    previewRawX.set(e.clientX - rect.left + 26);
    previewRawY.set(e.clientY - rect.top - 105);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-24 pt-10 sm:px-6 lg:px-10">
      <div className="flex flex-col gap-5 border-b-2 border-[#1C1B1A] pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-hand text-2xl text-[#E33529]">
            broadcast timetable in {localTimezone}
          </p>
          <h1 className="mt-1 font-display text-5xl uppercase leading-none text-[#1C1B1A] sm:text-6xl">
            RELEASE SCHEDULE
          </h1>
        </div>

        <div
          role="group"
          aria-label="Filter schedule items"
          className="inline-flex items-center gap-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-1 self-start lg:self-auto"
        >
          {(
            [
              { id: 'all', label: 'All Drops' },
              { id: 'playable', label: 'Playable Now' },
              { id: 'sub', label: 'Sub' },
              { id: 'dub', label: 'Dub' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                playDialTick(560);
                setKindFilter(tab.id);
              }}
              className={`relative h-8 rounded-sm px-3 font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                kindFilter === tab.id
                  ? 'text-[#F3F3E9]'
                  : 'text-[#6B6862] hover:text-[#1C1B1A]'
              }`}
            >
              {kindFilter === tab.id && (
                <motion.span
                  layoutId="miru-schedule-filter"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-0 rounded-sm bg-[#1C1B1A]"
                  aria-hidden="true"
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Editorial Day Calendar Strip */}
      {!loading && dayGroups.length > 0 && (
        <div
          role="tablist"
          aria-label="Schedule days"
          className="miru-scroll mt-7 grid grid-flow-col auto-cols-[minmax(124px,1fr)] gap-2 overflow-x-auto pb-1"
        >
          {dayGroups.map((group) => {
            const active = group.key === activeGroup?.key;
            return (
              <motion.button
                key={group.key}
                type="button"
                role="tab"
                aria-selected={active}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  playDialTick(520);
                  setSelectedDay(group.key);
                }}
                className={`relative flex flex-col justify-between rounded-sm border-[1.5px] border-[#1C1B1A] px-4 py-3.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1C1B1A] text-[#F3F3E9] shadow-[4px_4px_0_0_#E33529]'
                    : 'bg-[#FAF9F3] text-[#1C1B1A] hover:bg-[#ECECE0]'
                }`}
              >
                <span
                  className={`font-mono text-[11px] uppercase ${
                    active ? 'text-[#E33529]' : 'text-[#6B6862]'
                  }`}
                >
                  {group.isToday ? 'Today' : group.weekday} · {group.monthLabel}
                </span>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="font-display text-3xl leading-none tabular-nums">
                    {group.dayNumber}
                  </span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      active ? 'text-[#F3F3E9]/70' : 'text-[#6B6862]'
                    }`}
                  >
                    {group.items.length} eps
                  </span>
                </div>
              </motion.button>
            );
          })}
        </div>
      )}

      {/* Screening Timetable Ledger with Floating Polaroid Preview */}
      <div className="mt-8">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 rounded-sm border border-[#1C1B1A]/15 bg-[#FAF9F3] animate-pulse"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-10 text-center">
            <p className="text-sm text-[#45433E]">{error}</p>
            <button
              type="button"
              onClick={() => setRetryToken((t) => t + 1)}
              className="mt-4 inline-flex h-10 items-center gap-2 rounded-sm bg-[#E33529] px-5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#1C1B1A] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] p-12 text-center">
            <p className="font-display text-2xl uppercase text-[#1C1B1A]">
              No scheduled episodes match this filter for {activeGroup?.monthLabel} {activeGroup?.dayNumber}
            </p>
            {kindFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setKindFilter('all')}
                className="mt-4 inline-flex h-10 items-center rounded-sm bg-[#1C1B1A] px-5 font-mono text-xs font-semibold uppercase text-[#F3F3E9] hover:bg-[#E33529] cursor-pointer"
              >
                Show all drops
              </button>
            )}
          </div>
        ) : (
          <div
            className="relative"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoveredItem(null)}
          >
            <AnimatePresence>
              {hoveredItem && hoveredItem.poster && (
                <motion.div
                  aria-hidden="true"
                  style={{ x: previewX, y: previewY }}
                  initial={{ opacity: 0, scale: 0.85, rotate: 4 }}
                  animate={{ opacity: 1, scale: 1, rotate: 2 }}
                  exit={{ opacity: 0, scale: 0.85, rotate: -4 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  className="pointer-events-none absolute left-0 top-0 z-30 hidden w-44 rounded-sm border-2 border-[#1C1B1A] bg-[#FAF9F3] p-2 shadow-[6px_6px_0_0_#1C1B1A] lg:block"
                >
                  <div className="aspect-[2/3] w-full overflow-hidden border border-[#1C1B1A]/20">
                    <img
                      src={hoveredItem.poster}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <p className="mt-1.5 truncate text-center font-hand text-base text-[#1C1B1A]">
                    Ep {hoveredItem.episode} · {hoveredItem.kind.toUpperCase()}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="divide-y divide-[#1C1B1A]/15 border-y-[1.5px] border-[#1C1B1A]">
              {filteredItems.map((item) => {
                const dt = new Date(item.airingAt);
                const timeStr = dt.toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div
                    key={`${item.anilistId}-${item.episode}-${item.kind}-${item.airingAt}`}
                    onMouseEnter={() => setHoveredItem(item)}
                    className="flex flex-col gap-4 py-4 px-2 transition-colors hover:bg-[#FAF9F3] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-5">
                      <span className="w-18 shrink-0 font-mono text-xs font-semibold text-[#E33529] tabular-nums">
                        {timeStr}
                      </span>

                      <AnimePoster
                        src={item.poster}
                        title={item.title}
                        className="h-16 w-11 shrink-0 border border-[#1C1B1A]/25"
                      />

                      <div className="min-w-0">
                        <h2 className="truncate font-display text-2xl uppercase leading-tight text-[#1C1B1A]">
                          {item.title}
                        </h2>
                        <p className="mt-0.5 font-mono text-xs text-[#6B6862] tabular-nums">
                          Episode {item.episode} · {item.kind === 'dub' ? 'English Dub' : 'Subtitled'}
                          {item.final ? ' · Season Finale' : ''}
                          {item.delayed ? ' · Delayed' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-5 sm:justify-end shrink-0">
                      <span className="font-mono text-xs text-[#6B6862] tabular-nums">
                        {item.onAniPm
                          ? 'Playable now'
                          : `Airs ${formatRelativeTime(item.airingAt)}`}
                      </span>

                      {item.onAniPm ? (
                        <button
                          type="button"
                          data-cursor="WATCH ↗"
                          onClick={() => onWatch(item.anilistId, item.episode, item.kind)}
                          className="inline-flex h-10 items-center gap-1.5 rounded-sm bg-[#E33529] px-4 font-mono text-xs font-semibold uppercase text-[#F3F3E9] transition-colors hover:bg-[#1C1B1A] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          Watch
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-cursor="SERIES ↗"
                          data-cursor-tone="ink"
                          onClick={() =>
                            onWatch(item.anilistId, Math.max(1, item.episode - 1), item.kind)
                          }
                          className="inline-flex h-10 items-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3.5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Series
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
