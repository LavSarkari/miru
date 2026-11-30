import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useSpring } from 'motion/react';
import { Dices, Play, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { getTopAnime } from '../services/anipmApi';
import type { AnimeTitle, AudioLang } from '../types/anipm';
import {
  isSfxMuted,
  playDialTick,
  playEnvelopePop,
  subscribeSfxMute,
  toggleSfxMuted,
} from '../utils/soundFx';
import { AnimePoster } from './AnimePoster';

interface MoodPlaygroundProps {
  onWatch: (anilistId: number, episode?: number, lang?: AudioLang) => void;
}

interface MoodNode {
  id: string;
  label: string;
  vibe: string;
  angle: number;
  bg: string;
  text: string;
}

const MOODS: MoodNode[] = [
  {
    id: 'Action',
    label: 'Action',
    vibe: 'kinetic sakuga & high stakes',
    angle: -72,
    bg: '#E33529',
    text: '#F3F3E9',
  },
  {
    id: 'Fantasy',
    label: 'Fantasy',
    vibe: 'vast worlds & quiet magic',
    angle: -42,
    bg: '#F2A900',
    text: '#1C1B1A',
  },
  {
    id: 'Mystery',
    label: 'Mystery',
    vibe: 'late-night twists & clues',
    angle: -14,
    bg: '#1C1B1A',
    text: '#F3F3E9',
  },
  {
    id: 'Romance',
    label: 'Romance',
    vibe: 'slow burns & warm evenings',
    angle: 14,
    bg: '#F4CED3',
    text: '#1C1B1A',
  },
  {
    id: 'Sci-Fi',
    label: 'Sci-Fi',
    vibe: 'future cities & strange orbits',
    angle: 42,
    bg: '#AFD8FB',
    text: '#1C1B1A',
  },
  {
    id: 'Slice of Life',
    label: 'Slice of Life',
    vibe: 'cozy comfort & small joys',
    angle: 72,
    bg: '#2B52D9',
    text: '#F3F3E9',
  },
];

export function MoodPlayground({ onWatch }: MoodPlaygroundProps) {
  const [selectedMood, setSelectedMood] = useState<MoodNode>(MOODS[0]);
  const [hoveredAngle, setHoveredAngle] = useState<number>(MOODS[0].angle);
  const [tickets, setTickets] = useState<AnimeTitle[]>([]);
  const [loading, setLoading] = useState(true);
  const [dealSeed, setDealSeed] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [muted, setMuted] = useState(() => isSfxMuted());

  const needleSpring = useSpring(MOODS[0].angle, {
    stiffness: 290,
    damping: 22,
    mass: 0.7,
  });

  useEffect(() => {
    return subscribeSfxMute(setMuted);
  }, []);

  useEffect(() => {
    needleSpring.set(hoveredAngle);
  }, [hoveredAngle, needleSpring]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    getTopAnime(
      { range: 'all', genre: selectedMood.id, limit: 12, adult: false },
      controller.signal
    )
      .then((res) => {
        const pool = res.data;
        if (pool.length <= 3) {
          setTickets(pool);
          return;
        }
        const offset = (dealSeed * 3) % pool.length;
        const picked: AnimeTitle[] = [];
        for (let i = 0; i < 3; i++) {
          picked.push(pool[(offset + i) % pool.length]);
        }
        setTickets(picked);
      })
      .catch(() => {
        // keep current tickets
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [selectedMood.id, dealSeed]);

  const handleSelectMood = (mood: MoodNode) => {
    playDialTick(480 + (mood.angle + 80) * 1.8);
    setSelectedMood(mood);
    setHoveredAngle(mood.angle);
    setDealSeed((s) => s + 1);
  };

  const handleSpinSurprise = () => {
    playEnvelopePop();
    setSpinning(true);
    const nextIdx = (MOODS.findIndex((m) => m.id === selectedMood.id) + 1 + Math.floor(Math.random() * 4)) % MOODS.length;
    const nextMood = MOODS[nextIdx];
    setSelectedMood(nextMood);
    setHoveredAngle(nextMood.angle);
    setDealSeed((s) => s + 1);
    window.setTimeout(() => setSpinning(false), 480);
  };

  return (
    <section
      aria-labelledby="playground-heading"
      className="mb-20 rounded-sm border-2 border-[#1C1B1A] bg-[#FAF9F3] p-6 shadow-[7px_7px_0_0_#1C1B1A] sm:p-8"
    >
      {/* Playground Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-[1.5px] border-[#1C1B1A]/20 pb-5">
        <div>
          <p className="font-hand text-2xl text-[#E33529]">
            interactive playground · spin the mood dial
          </p>
          <h2
            id="playground-heading"
            className="mt-1 font-display text-4xl uppercase leading-none text-[#1C1B1A] sm:text-5xl"
          >
            TICKET DISPENSER
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => toggleSfxMuted()}
            aria-label={muted ? 'Unmute tactile sounds' : 'Mute tactile sounds'}
            className="inline-flex h-10 items-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap cursor-pointer"
          >
            {muted ? (
              <>
                <VolumeX className="h-3.5 w-3.5" />
                SFX Off
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 text-[#E33529]" />
                SFX On
              </>
            )}
          </button>

          <motion.button
            type="button"
            onClick={handleSpinSurprise}
            whileTap={{ scale: 0.94 }}
            data-cursor="DEAL 3 ↗"
            className="poster-card-lift inline-flex h-10 items-center gap-2 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#E33529] px-4 font-mono text-xs font-semibold uppercase text-[#F3F3E9] whitespace-nowrap cursor-pointer"
          >
            <motion.span
              animate={{ rotate: spinning ? 360 : 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="inline-flex"
            >
              <Dices className="h-4 w-4" />
            </motion.span>
            Deal Me Three
          </motion.button>
        </div>
      </div>

      {/* Interactive Mechanical Dial + Mood Tokens */}
      <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
        {/* Left: Tactile Spring-Needle Dial */}
        <div className="flex flex-col items-center lg:col-span-4">
          <div className="relative flex h-44 w-full max-w-[300px] flex-col items-center justify-end overflow-hidden rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-4 pt-5 pb-4">
            {/* Semicircular dial ticks */}
            <svg
              viewBox="0 0 240 120"
              aria-hidden="true"
              className="pointer-events-none absolute top-3 h-28 w-56 text-[#1C1B1A]/20"
            >
              <path
                d="M20 112 A100 100 0 0 1 220 112"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeDasharray="4 6"
              />
              {[-72, -42, -14, 14, 42, 72].map((deg) => {
                const rad = ((deg - 90) * Math.PI) / 180;
                const x1 = 120 + Math.cos(rad) * 86;
                const y1 = 112 + Math.sin(rad) * 86;
                const x2 = 120 + Math.cos(rad) * 100;
                const y2 = 112 + Math.sin(rad) * 100;
                return (
                  <line
                    key={deg}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#1C1B1A"
                    strokeWidth="2"
                  />
                );
              })}
            </svg>

            {/* Live Spring-Physics Needle */}
            <div className="relative h-24 w-4 flex items-end justify-center">
              <motion.div
                style={{ rotate: needleSpring, transformOrigin: '50% 92%' }}
                className="flex flex-col items-center"
              >
                <div className="h-2.5 w-2.5 rotate-45 bg-[#E33529]" />
                <div className="h-16 w-[3px] bg-[#1C1B1A]" />
              </motion.div>
              <div className="absolute bottom-0 h-5 w-5 rounded-full border-2 border-[#1C1B1A] bg-[#E33529]" />
            </div>

            <div className="mt-3 text-center">
              <p className="font-display text-xl uppercase leading-none text-[#1C1B1A]">
                {selectedMood.label}
              </p>
              <p className="mt-0.5 font-hand text-base leading-none text-[#6B6862]">
                {selectedMood.vibe}
              </p>
            </div>
          </div>

          {/* Interactive Mood Token Buttons */}
          <div
            role="radiogroup"
            aria-label="Choose anime mood"
            className="mt-4 flex flex-wrap justify-center gap-2"
          >
            {MOODS.map((mood) => {
              const active = mood.id === selectedMood.id;
              return (
                <motion.button
                  key={mood.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onMouseEnter={() => setHoveredAngle(mood.angle)}
                  onMouseLeave={() => setHoveredAngle(selectedMood.angle)}
                  onClick={() => handleSelectMood(mood)}
                  whileHover={{ y: -2, rotate: active ? 0 : -2 }}
                  whileTap={{ scale: 0.94 }}
                  className="h-9 rounded-sm border-[1.5px] border-[#1C1B1A] px-3 font-mono text-xs font-semibold uppercase transition-shadow whitespace-nowrap cursor-pointer"
                  style={{
                    backgroundColor: active ? mood.bg : '#F3F3E9',
                    color: active ? mood.text : '#1C1B1A',
                    boxShadow: active ? '3px 3px 0 0 #1C1B1A' : 'none',
                  }}
                >
                  {mood.label}
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Right: 3 Dealt Perforated Cinema Tickets */}
        <div className="lg:col-span-8">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[#6B6862]">
              <Sparkles className="h-3.5 w-3.5 text-[#E33529]" />
              Freshly printed {selectedMood.label} tickets
            </span>
            <span className="font-hand text-lg text-[#1C1B1A]">
              click any stub to tear &amp; screen!
            </span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-64 rounded-sm border-[1.5px] border-[#1C1B1A]/20 bg-[#F3F3E9] animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <AnimatePresence mode="popLayout">
                {tickets.map((anime, idx) => (
                  <motion.button
                    key={`${selectedMood.id}-${dealSeed}-${anime.anilistId}`}
                    type="button"
                    onClick={() => {
                      playEnvelopePop();
                      onWatch(anime.anilistId, 1, 'sub');
                    }}
                    data-cursor="TEAR STUB ↗"
                    initial={{ opacity: 0, y: 24, rotate: idx === 1 ? 0 : idx === 0 ? -3 : 3 }}
                    animate={{ opacity: 1, y: 0, rotate: 0 }}
                    exit={{ opacity: 0, y: -18, scale: 0.94 }}
                    transition={{
                      type: 'spring',
                      stiffness: 340,
                      damping: 24,
                      delay: idx * 0.06,
                    }}
                    whileHover={{ y: -5, rotate: idx === 1 ? 0.5 : idx === 0 ? -1.2 : 1.2 }}
                    className="group relative flex flex-col overflow-hidden rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] text-left shadow-[4px_4px_0_0_#1C1B1A] cursor-pointer"
                  >
                    {/* Top Ticket Header */}
                    <div
                      className="flex items-center justify-between border-b-[1.5px] border-[#1C1B1A] px-3 py-2 font-mono text-[10px] font-semibold uppercase"
                      style={{
                        backgroundColor: selectedMood.bg,
                        color: selectedMood.text,
                      }}
                    >
                      <span>ADMIT ONE · #{String(idx + 1).padStart(2, '0')}</span>
                      <span className="tabular-nums">
                        {anime.score ? `${anime.score.toFixed(1)} ★` : 'HD'}
                      </span>
                    </div>

                    {/* Poster + Title */}
                    <div className="flex gap-3 p-3 flex-1">
                      <AnimePoster
                        src={anime.poster}
                        title={anime.title}
                        className="h-24 w-16 shrink-0 border border-[#1C1B1A]/25"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="font-display text-lg uppercase leading-[1.06] text-[#1C1B1A] line-clamp-3 group-hover:text-[#E33529] transition-colors">
                          {anime.title}
                        </h3>
                        <p className="mt-1.5 font-mono text-[11px] text-[#6B6862] tabular-nums">
                          {[
                            anime.format,
                            anime.year,
                            anime.episodes.sub > 0 ? `${anime.episodes.sub} ep` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>

                    {/* Perforated Tear-Off Bottom Stub */}
                    <div className="relative flex items-center justify-between border-t-[1.5px] border-dashed border-[#1C1B1A]/45 bg-[#FAF9F3] px-3 py-2.5 font-mono text-[11px] font-semibold uppercase text-[#1C1B1A] transition-colors group-hover:bg-[#1C1B1A] group-hover:text-[#F3F3E9]">
                      <span
                        aria-hidden="true"
                        className="absolute -left-2 -top-2 h-3.5 w-3.5 rounded-full border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3]"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute -right-2 -top-2 h-3.5 w-3.5 rounded-full border-[1.5px] border-[#1C1B1A] bg-[#FAF9F3]"
                      />
                      <span>Screen Ep 01</span>
                      <Play className="h-3.5 w-3.5 fill-current text-[#E33529]" />
                    </div>
                  </motion.button>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
