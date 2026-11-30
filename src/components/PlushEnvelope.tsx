import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Shuffle } from 'lucide-react';
import { playEnvelopePop, playPaperFlick } from '../utils/soundFx';

interface SurprisePick {
  anilistId: number;
  title: string;
  vibe: string;
  year: number;
}

const SURPRISE_PICKS: SurprisePick[] = [
  { anilistId: 154587, title: "Frieren: Beyond Journey's End", vibe: 'melancholic wonder', year: 2023 },
  { anilistId: 21, title: 'One Piece', vibe: 'endless adventure', year: 1999 },
  { anilistId: 16498, title: 'Attack on Titan', vibe: 'relentless mystery', year: 2013 },
  { anilistId: 113415, title: 'Jujutsu Kaisen', vibe: 'razor-sharp combat', year: 2020 },
  { anilistId: 127230, title: 'Chainsaw Man', vibe: 'unhinged cinema', year: 2022 },
  { anilistId: 1, title: 'Cowboy Bebop', vibe: 'midnight jazz noir', year: 1998 },
  { anilistId: 101348, title: 'Vinland Saga', vibe: 'epic redemption', year: 2019 },
];

interface PlushEnvelopeProps {
  onWatch: (anilistId: number) => void;
}

/**
 * Tactile 3D-hinged origami wax-seal envelope inspired by worksruthi's
 * "plush envelope | Say hi". Breaks the seal, hinges open the paper flap,
 * and physically slides a perforated anime screening ticket out of the pocket.
 */
export function PlushEnvelope({ onWatch }: PlushEnvelopeProps) {
  const [opened, setOpened] = useState(false);
  const [index, setIndex] = useState(0);
  const [shakeKey, setShakeKey] = useState(0);

  const pick = SURPRISE_PICKS[index];

  const handleOpenOrShuffle = () => {
    if (!opened) {
      playEnvelopePop();
      setOpened(true);
      return;
    }
    playPaperFlick();
    setShakeKey((k) => k + 1);
    setIndex((prev) => (prev + 1) % SURPRISE_PICKS.length);
  };

  return (
    <div className="w-full max-w-md">
      <div className="mb-3 flex items-baseline justify-between">
        <span className="font-hand text-xl text-[#E33529]">
          {opened ? 'ticket pulled! press to screen ↓' : 'tap the wax seal to break open ↓'}
        </span>
        {opened && (
          <button
            type="button"
            onClick={() => {
              playPaperFlick();
              setOpened(false);
            }}
            className="font-mono text-[11px] uppercase text-[#A09C92] hover:text-[#F3F3E9] cursor-pointer"
          >
            Reseal
          </button>
        )}
      </div>

      {/* 3D Origami Envelope Stage */}
      <motion.div
        key={shakeKey}
        animate={shakeKey > 0 ? { rotate: [0, -2.5, 2.5, -1, 0] } : {}}
        transition={{ duration: 0.32 }}
        className="relative pt-14"
        style={{ perspective: '1000px' }}
      >
        {/* Sliding Perforated Ticket inside Envelope Pocket */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`${opened}-${pick.anilistId}`}
            initial={{ y: 54, opacity: 0.4, scale: 0.95 }}
            animate={{
              y: opened ? -14 : 44,
              opacity: opened ? 1 : 0.25,
              scale: opened ? 1 : 0.94,
              rotate: opened ? -1 : 0,
            }}
            exit={{ y: 56, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            className="relative z-10 mx-4 rounded-sm border-2 border-[#1C1B1A] bg-[#FAF9F3] p-4 text-[#1C1B1A] shadow-[4px_4px_0_0_#1C1B1A]"
          >
            <div className="flex items-center justify-between border-b border-dashed border-[#1C1B1A]/35 pb-2 font-mono text-[10px] font-semibold uppercase text-[#6B6862]">
              <span>MIRU MYSTERY SCREENING</span>
              <span className="text-[#E33529] tabular-nums">{pick.year}</span>
            </div>
            <p className="mt-2 font-display text-2xl uppercase leading-none text-[#1C1B1A]">
              {pick.title}
            </p>
            <p className="mt-1 font-hand text-lg leading-none text-[#E33529]">
              vibe: {pick.vibe}
            </p>
          </motion.div>
        </AnimatePresence>

        {/* Envelope Body Front Pocket */}
        <div className="relative z-20 -mt-10 rounded-sm border-2 border-[#F3F3E9]/30 bg-[#F3F3E9] px-5 pt-11 pb-5 text-[#1C1B1A] shadow-[6px_6px_0_0_#E33529]">
          {/* Origami V-crease lines */}
          <svg
            viewBox="0 0 400 70"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-12 w-full text-[#1C1B1A]/15"
          >
            <polyline
              points="0,0 200,58 400,0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          </svg>

          {/* 3D Hinged Top Flap (flips upward when opened) */}
          <motion.button
            type="button"
            onClick={handleOpenOrShuffle}
            aria-label={opened ? 'Draw another mystery anime' : 'Open mystery anime envelope'}
            data-cursor={opened ? 'SHUFFLE ↻' : 'OPEN SEAL'}
            animate={{ rotateX: opened ? 175 : 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            style={{
              transformOrigin: 'top center',
              transformStyle: 'preserve-3d',
            }}
            className="absolute inset-x-0 top-0 z-30 h-16 cursor-pointer focus-visible:outline-none"
          >
            <svg
              viewBox="0 0 400 74"
              preserveAspectRatio="none"
              className="h-full w-full drop-shadow-sm"
            >
              <polygon
                points="0,0 400,0 200,70"
                fill={opened ? '#E5E4D7' : '#FAF9F3'}
                stroke="#1C1B1A"
                strokeWidth="2"
              />
            </svg>

            {/* Red Wax Seal Stamp */}
            {!opened && (
              <motion.span
                whileHover={{ scale: 1.12, rotate: -8 }}
                whileTap={{ scale: 0.92 }}
                className="absolute left-1/2 bottom-0 grid h-11 w-11 -translate-x-1/2 translate-y-2 place-items-center rounded-full border-2 border-[#1C1B1A] bg-[#E33529] font-display text-lg text-[#F3F3E9] shadow-[2px_2px_0_0_#1C1B1A]"
              >
                M
              </motion.span>
            )}
          </motion.button>

          {/* Action Row */}
          <div className="relative z-30 mt-3 flex flex-wrap items-center gap-2.5">
            {opened ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    playEnvelopePop();
                    onWatch(pick.anilistId);
                  }}
                  data-cursor="WATCH EP 01"
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-sm bg-[#E33529] px-4 font-mono text-xs font-semibold uppercase text-[#F3F3E9] transition-colors hover:bg-[#1C1B1A] whitespace-nowrap cursor-pointer"
                >
                  Watch Ep 01
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleOpenOrShuffle}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3] px-3.5 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap cursor-pointer"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  Draw Another
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleOpenOrShuffle}
                data-cursor="BREAK SEAL"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-sm bg-[#1C1B1A] px-4 font-mono text-xs font-semibold uppercase text-[#F3F3E9] transition-colors hover:bg-[#E33529] cursor-pointer"
              >
                Open Mystery Anime Envelope
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
