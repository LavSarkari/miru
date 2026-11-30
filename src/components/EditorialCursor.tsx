import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useSpring } from 'motion/react';

/**
 * Spring-tracked editorial cursor stamp.
 * Activates only on desktop fine-pointer devices when hovering elements
 * tagged with `data-cursor="PLAY ↗"` (or any short editorial action string).
 */
export function EditorialCursor() {
  const [enabled, setEnabled] = useState(false);
  const [label, setLabel] = useState<string | null>(null);
  const [tone, setTone] = useState<'red' | 'ink'>('red');

  const rawX = useMotionValue(-100);
  const rawY = useMotionValue(-100);
  const x = useSpring(rawX, { stiffness: 460, damping: 32, mass: 0.55 });
  const y = useSpring(rawY, { stiffness: 460, damping: 32, mass: 0.55 });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reduced) return;

    setEnabled(true);

    const onMove = (e: PointerEvent) => {
      rawX.set(e.clientX + 16);
      rawY.set(e.clientY + 16);

      const target = e.target as HTMLElement | null;
      const tagged = target?.closest<HTMLElement>('[data-cursor]');
      if (tagged) {
        const nextLabel = tagged.getAttribute('data-cursor');
        const nextTone = tagged.getAttribute('data-cursor-tone') === 'ink' ? 'ink' : 'red';
        setLabel(nextLabel || null);
        setTone(nextTone);
      } else {
        setLabel(null);
      }
    };

    const onLeave = () => setLabel(null);

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [rawX, rawY]);

  if (!enabled) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ x, y }}
      className="pointer-events-none fixed left-0 top-0 z-[70] select-none"
    >
      <AnimatePresence>
        {label && (
          <motion.div
            key={label}
            initial={{ opacity: 0, scale: 0.72, rotate: -6 }}
            animate={{ opacity: 1, scale: 1, rotate: -2 }}
            exit={{ opacity: 0, scale: 0.75, rotate: 4 }}
            transition={{ type: 'spring', stiffness: 520, damping: 28 }}
            className={`rounded-sm border-[1.5px] border-[#1C1B1A] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide shadow-[3px_3px_0_0_#1C1B1A] whitespace-nowrap ${
              tone === 'ink'
                ? 'bg-[#1C1B1A] text-[#F3F3E9]'
                : 'bg-[#E33529] text-[#F3F3E9]'
            }`}
          >
            {label}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
