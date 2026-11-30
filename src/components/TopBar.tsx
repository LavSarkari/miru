import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Heart, X } from 'lucide-react';

export type AppRoute = 'discover' | 'schedule' | 'search' | 'watchlist' | 'studio' | 'watch';

interface TopBarProps {
  activeRoute: AppRoute;
  onNavigate: (route: Exclude<AppRoute, 'watch'>) => void;
  primaryActionLabel: string;
  onPrimaryAction: () => void;
  featuredPoster?: string | null;
}

const NAV_ITEMS: Array<{ id: Exclude<AppRoute, 'watch'>; label: string }> = [
  { id: 'discover', label: 'Discover' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'search', label: 'Search' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'studio', label: 'Embed Studio' },
];

const TICKER_TEXT =
  'LIVE ANIME STREAMING WITH 5-SERVER FAILOVER · ZERO SIGNUP · SUB & DUB · TWO-WAY PLAYER API';

export function TopBar({
  activeRoute,
  onNavigate,
  primaryActionLabel,
  onPrimaryAction,
  featuredPoster,
}: TopBarProps) {
  const [tickerOpen, setTickerOpen] = useState(true);
  const [takeoverOpen, setTakeoverOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTakeoverOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    document.body.style.overflow = takeoverOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [takeoverOpen]);

  const handleNav = (id: Exclude<AppRoute, 'watch'>) => {
    setTakeoverOpen(false);
    onNavigate(id);
  };

  return (
    <>
      {/* Signature worksruthi 44px Ink Marquee Ticker (dismissible) */}
      {tickerOpen && !takeoverOpen && (
        <div
          role="region"
          aria-label="Site announcement"
          className="flex h-10 items-center bg-[#1C1B1A] text-[#F3F3E9]"
        >
          <button
            type="button"
            onClick={onPrimaryAction}
            className="flex min-w-0 flex-1 items-center overflow-hidden text-left cursor-pointer"
          >
            <span className="miru-ticker-track font-mono text-[11px] tracking-wide">
              {[0, 1].map((dup) => (
                <span key={dup} className="flex shrink-0 items-center">
                  {[0, 1, 2, 3].map((rep) => (
                    <span
                      key={`${dup}-${rep}`}
                      className="inline-flex items-center gap-4 pr-4 whitespace-nowrap"
                    >
                      <span>{TICKER_TEXT}</span>
                      <Heart
                        className="h-3 w-3 fill-[#E33529] text-[#E33529] shrink-0"
                        aria-hidden="true"
                      />
                    </span>
                  ))}
                </span>
              ))}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setTickerOpen(false)}
            aria-label="Close announcement banner"
            className="grid h-10 w-10 shrink-0 place-items-center bg-[#1C1B1A] text-[#F3F3E9]/70 transition-colors hover:text-[#F3F3E9] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar on Warm Cream Paper */}
      <header className="sticky top-0 z-40 border-b border-[#1C1B1A]/12 bg-[#F3F3E9]/94 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-10">
          {/* Zone 1: Single-element bold monumental wordmark */}
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              handleNav('discover');
            }}
            className="font-display text-3xl uppercase leading-none text-[#1C1B1A] transition-colors duration-150 hover:text-[#E33529] whitespace-nowrap shrink-0"
          >
            MIRU<span className="text-[#E33529]">.</span>
          </a>

          {/* Zone 2: 5 clean single-line text links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <a
                  key={item.id}
                  href={`#/${item.id === 'discover' ? '' : item.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNav(item.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-1 transition-colors duration-150 whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#E33529]'
                      : 'text-[#1C1B1A] hover:text-[#E33529]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-[#E33529]"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action + signature full-screen takeover trigger */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onPrimaryAction}
              className="hidden sm:inline-flex h-10 items-center justify-center rounded-sm bg-[#E33529] px-4 font-mono text-xs font-semibold uppercase tracking-wide text-[#F3F3E9] transition-colors duration-150 hover:bg-[#1C1B1A] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {primaryActionLabel}
            </button>

            <button
              type="button"
              onClick={() => setTakeoverOpen((v) => !v)}
              aria-label={takeoverOpen ? 'Close full-screen menu' : 'Open full-screen menu'}
              aria-expanded={takeoverOpen}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-sm border-[1.5px] border-[#1C1B1A] bg-[#F3F3E9] px-3 font-mono text-xs font-semibold uppercase text-[#1C1B1A] transition-colors hover:bg-[#1C1B1A] hover:text-[#F3F3E9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {takeoverOpen ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>
      </header>

      {/* Signature worksruthi Full-Screen Typography Takeover Menu */}
      <AnimatePresence>
        {takeoverOpen && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-0 z-50 flex flex-col justify-between bg-[#1C1B1A] text-[#F3F3E9] px-6 py-6 sm:px-10 lg:px-14"
          >
            {/* Top Bar inside Takeover */}
            <div className="flex items-center justify-between">
              <span className="font-display text-3xl uppercase leading-none text-[#F3F3E9]">
                MIRU<span className="text-[#E33529]">.</span>
              </span>
              <button
                type="button"
                onClick={() => setTakeoverOpen(false)}
                className="inline-flex h-10 items-center gap-2 rounded-sm border border-[#F3F3E9]/25 px-4 font-mono text-xs uppercase text-[#F3F3E9] hover:border-[#E33529] hover:bg-[#E33529] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Close
              </button>
            </div>

            {/* Giant Rolling Typography Links + Floating Framed Poster */}
            <div className="my-auto grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
              <nav
                aria-label="Full-screen menu"
                className="flex flex-col items-start gap-2 sm:gap-3 lg:col-span-8"
              >
                {NAV_ITEMS.map((item) => {
                  const isActive = activeRoute === item.id;
                  const upper = item.label.toUpperCase();
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className="group flex items-center gap-4 text-left cursor-pointer"
                    >
                      <span
                        className={`roll-link font-display text-5xl uppercase sm:text-7xl lg:text-[5.5rem] ${
                          isActive ? 'text-[#E33529]' : 'text-[#F3F3E9]'
                        }`}
                      >
                        {upper.split('').map((ch, idx) => (
                          <span
                            key={idx}
                            data-char={ch === ' ' ? '\u00A0' : ch}
                            className="roll-char"
                            style={{ transitionDelay: `${idx * 18}ms` }}
                          >
                            {ch === ' ' ? '\u00A0' : ch}
                          </span>
                        ))}
                      </span>
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="h-3.5 w-3.5 rounded-full bg-[#E33529]"
                        />
                      )}
                    </button>
                  );
                })}
              </nav>

              {featuredPoster && (
                <div className="hidden lg:flex lg:col-span-4 justify-end">
                  <div className="rotate-2 border-2 border-[#F3F3E9]/20 bg-[#F3F3E9] p-2.5 shadow-2xl">
                    <img
                      src={featuredPoster}
                      alt="Featured anime preview"
                      referrerPolicy="no-referrer"
                      className="aspect-[2/3] w-56 object-cover"
                    />
                    <p className="mt-2 text-center font-hand text-base text-[#1C1B1A]">
                      now screening on miru!
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Takeover Footer */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#F3F3E9]/15 pt-5 font-mono text-xs text-[#A09C92]">
              <p>powered live by anipm.pk + 5-server failover</p>
              <button
                type="button"
                onClick={() => {
                  setTakeoverOpen(false);
                  onPrimaryAction();
                }}
                className="text-[#F3F3E9] underline decoration-[#E33529] decoration-2 underline-offset-4 hover:text-[#E33529] cursor-pointer"
              >
                {primaryActionLabel} →
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
