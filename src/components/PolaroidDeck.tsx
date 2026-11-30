import { useRef } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useTransform,
  type PanInfo,
} from 'motion/react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import type { AnimeTitle } from '../types/anipm';
import { playPaperFlick } from '../utils/soundFx';
import { AnimePoster } from './AnimePoster';

interface PolaroidDeckProps {
  items: AnimeTitle[];
  activeIndex: number;
  onStep: (delta: number) => void;
  onSelectIndex: (idx: number) => void;
  onWatch: (anime: AnimeTitle) => void;
}

/**
 * Physics-draggable Polaroid stack:
 * - Drag left/right to flick the active Polaroid off the deck with spring momentum.
 * - Live drag displacement tilts the card, reveals a red rubber-stamp direction tag,
 *   and elevates the back cards in depth.
 * - Clean tap (without dragging) opens Episode 01 directly.
 */
export function PolaroidDeck({
  items,
  activeIndex,
  onStep,
  onSelectIndex,
  onWatch,
}: PolaroidDeckProps) {
  const hero = items[activeIndex];
  const nextHero = items.length > 1 ? items[(activeIndex + 1) % items.length] : null;
  const prevHero =
    items.length > 2 ? items[(activeIndex - 1 + items.length) % items.length] : null;

  const dragX = useMotionValue(0);
  const rotate = useTransform(dragX, [-220, 0, 220], [-14, -1, 14]);
  const nextStampOpacity = useTransform(dragX, [35, 110], [0, 1]);
  const prevStampOpacity = useTransform(dragX, [-110, -35], [1, 0]);
  const backScale = useTransform(dragX, [-160, 0, 160], [1, 0.96, 1]);

  const didDragRef = useRef(false);

  if (!hero) return null;

  const handleDragStart = () => {
    didDragRef.current = true;
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const swiped = Math.abs(info.offset.x) > 85 || Math.abs(info.velocity.x) > 420;
    if (swiped) {
      playPaperFlick();
      onStep(info.offset.x < 0 ? 1 : -1);
    }
    dragX.set(0);
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  const handleStepClick = (delta: number) => {
    playPaperFlick();
    onStep(delta);
  };

  return (
    <div className="relative flex flex-col items-center select-none">
      {/* Handwritten pointer note above the stack */}
      <div className="mb-3 flex items-center gap-2 self-start sm:-ml-4">
        <span className="font-hand text-xl text-[#1C1B1A] -rotate-2">
          drag to flick or tap to screen!
        </span>
        <svg
          viewBox="0 0 36 22"
          fill="none"
          aria-hidden="true"
          className="h-5 w-8 text-[#E33529]"
        >
          <path
            d="M2 4C14 3 24 8 28 19M28 19L20 15M28 19L32 11"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Layered Physics Polaroid Cards */}
      <div className="relative h-[430px] w-[280px] sm:h-[460px] sm:w-[310px]">
        {/* Back card 2 (blush paper) */}
        {prevHero && (
          <motion.button
            type="button"
            style={{ scale: backScale }}
            onClick={() => handleStepClick(-1)}
            aria-label={`Preview ${prevHero.title}`}
            data-cursor="PREV ↙"
            data-cursor-tone="ink"
            className="absolute inset-0 -rotate-6 -translate-x-[18px] translate-y-2 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F4CED3] p-3 text-left shadow-sm transition-transform duration-200 hover:-rotate-8 cursor-pointer"
          >
            <div className="aspect-[2/3] w-full overflow-hidden border border-[#1C1B1A]/20">
              <AnimePoster
                src={prevHero.poster}
                title={prevHero.title}
                className="h-full w-full opacity-85"
              />
            </div>
          </motion.button>
        )}

        {/* Back card 1 (sky blue paper) */}
        {nextHero && (
          <motion.button
            type="button"
            style={{ scale: backScale }}
            onClick={() => handleStepClick(1)}
            aria-label={`Preview ${nextHero.title}`}
            data-cursor="NEXT ↗"
            data-cursor-tone="ink"
            className="absolute inset-0 rotate-4 translate-x-[16px] translate-y-1 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#AFD8FB] p-3 text-left shadow-sm transition-transform duration-200 hover:rotate-6 cursor-pointer"
          >
            <div className="aspect-[2/3] w-full overflow-hidden border border-[#1C1B1A]/20">
              <AnimePoster
                src={nextHero.poster}
                title={nextHero.title}
                className="h-full w-full opacity-90"
              />
            </div>
          </motion.button>
        )}

        {/* Active Draggable Front Polaroid Plate */}
        <AnimatePresence mode="wait">
          <motion.div
            key={hero.anilistId}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.85}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onClick={() => {
              if (!didDragRef.current) {
                onWatch(hero);
              }
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onWatch(hero);
              } else if (e.key === 'ArrowRight') {
                handleStepClick(1);
              } else if (e.key === 'ArrowLeft') {
                handleStepClick(-1);
              }
            }}
            aria-label={`Watch ${hero.title} (or drag to switch spotlight)`}
            data-cursor="DRAG ↔ / CLICK"
            style={{ x: dragX, rotate }}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 26 }}
            whileTap={{ cursor: 'grabbing', scale: 1.015 }}
            className="group absolute inset-0 flex cursor-grab flex-col rounded-sm border-2 border-[#1C1B1A] bg-[#FAF9F3] p-3 text-left shadow-[8px_8px_0_0_#1C1B1A]"
          >
            {/* Live Drag Rubber Stamps */}
            <motion.span
              style={{ opacity: nextStampOpacity }}
              aria-hidden="true"
              className="pointer-events-none absolute left-5 top-6 z-20 -rotate-12 rounded-sm border-2 border-[#E33529] bg-[#FAF9F3]/95 px-2.5 py-0.5 font-display text-xl uppercase text-[#E33529]"
            >
              PREV ↙
            </motion.span>
            <motion.span
              style={{ opacity: prevStampOpacity }}
              aria-hidden="true"
              className="pointer-events-none absolute right-5 top-6 z-20 rotate-12 rounded-sm border-2 border-[#1C1B1A] bg-[#E33529] px-2.5 py-0.5 font-display text-xl uppercase text-[#F3F3E9]"
            >
              NEXT ↗
            </motion.span>

            <div className="relative flex-1 overflow-hidden border border-[#1C1B1A]/20 pointer-events-none">
              <AnimePoster
                src={hero.poster}
                title={hero.title}
                priority
                className="h-full w-full"
                imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 flex items-end justify-between bg-gradient-to-t from-[#1C1B1A]/85 via-transparent to-transparent p-3.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[#F3F3E9]">
                  <Play className="h-3.5 w-3.5 fill-current text-[#E33529]" />
                  Tap to Screen
                </span>
                <span className="font-mono text-[11px] text-[#F3F3E9]/80 tabular-nums">
                  #{hero.anilistId}
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 px-0.5 pointer-events-none">
              <span className="truncate font-hand text-xl text-[#1C1B1A]">
                {hero.title}
              </span>
              <span className="shrink-0 font-mono text-xs font-semibold text-[#E33529] tabular-nums">
                #{String(activeIndex + 1).padStart(2, '0')}
              </span>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Deck Switcher Controls */}
      <div className="mt-7 flex items-center gap-3">
        <button
          type="button"
          onClick={() => handleStepClick(-1)}
          aria-label="Previous featured title"
          className="inline-flex h-10 w-10 items-center justify-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div
          role="tablist"
          aria-label="Featured spotlight titles"
          className="flex items-center gap-1.5"
        >
          {items.map((item, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={item.anilistId}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Spotlight ${idx + 1}: ${item.title}`}
                onClick={() => {
                  playPaperFlick();
                  onSelectIndex(idx);
                }}
                className={`h-8 min-w-8 rounded-sm border-[1.5px] px-2 font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                  active
                    ? 'border-[#1C1B1A] bg-[#E33529] text-[#F3F3E9]'
                    : 'border-[#1C1B1A]/25 bg-[#FAF9F3] text-[#1C1B1A] hover:border-[#1C1B1A]'
                }`}
              >
                {String(idx + 1).padStart(2, '0')}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => handleStepClick(1)}
          aria-label="Next featured title"
          className="inline-flex h-10 w-10 items-center justify-center rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
