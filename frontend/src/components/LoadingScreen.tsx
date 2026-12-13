import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Ticket } from 'lucide-react';

interface LoadingScreenProps {
  durationMs?: number;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  durationMs = 1100
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [progress, setProgress] = useState(prefersReducedMotion ? 100 : 0);

  useEffect(() => {
    if (prefersReducedMotion) {
      setProgress(100);
      return;
    }

    let frameId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const ratio = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - ratio, 2);
      setProgress(Math.round(eased * 100));
      if (ratio < 1) {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [durationMs, prefersReducedMotion]);

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 1 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: 'easeOut' }}
      className="fixed inset-0 z-50 flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 text-center text-[#FFFDF7]"
      style={{
        background:
          'radial-gradient(circle at 50% 35%, #3B0F1E 0%, #240812 52%, #18050B 100%)'
      }}
      role="status"
      aria-label="Loading EventPulse"
    >
      {/* Circular Gold-Rimmed Ticket Emblem */}
      <motion.div
        initial={prefersReducedMotion ? false : { scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.35, ease: 'easeOut' }}
        className="mb-5 flex h-24 w-24 items-center justify-center rounded-full border border-[#E5B85C]/55 bg-[#2A0B16]/70 shadow-[0_0_40px_rgba(229,184,92,0.14)]"
        aria-hidden="true"
      >
        <Ticket className="h-9 w-9 text-[#E5B85C]" strokeWidth={2} />
      </motion.div>

      <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#C99A45]">
        AN EXPERIENCE AWAITS
      </p>

      <h1 className="mt-4 text-3xl font-medium leading-tight tracking-tight text-[#FFFDF7] sm:text-4xl">
        Moments worth
        <span className="mt-2 block font-bold italic">experiencing.</span>
      </h1>

      {/* Wide Gold Progress Bar */}
      <div
        className="mt-7 h-1 w-full max-w-2xl overflow-hidden rounded-full bg-[#5A3440]"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full bg-[#E5B85C] transition-[width] duration-75 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <p className="mt-4 text-sm font-medium text-[#D9C7CD]">
        Preparing your next experience &middot; {progress}%
      </p>

      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#B8862D]">
        DISCOVER &middot; RESERVE &middot; EXPERIENCE
      </p>
    </motion.div>
  );
};
