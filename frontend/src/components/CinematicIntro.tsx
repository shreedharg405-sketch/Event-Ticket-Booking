import React, { useEffect, useId, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { playTicketTearSound, unlockIntroAudio } from '../utils/introAudio';

type IntroStage = 'fall' | 'settle' | 'highlight' | 'tear' | 'exit';

interface CinematicIntroProps {
  onComplete: () => void;
}

const BRAND_LETTERS = 'EventPulse'.split('');
const TICKET_OUTLINE_PATH =
  'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z';
const TEAR_SEAM_PATH =
  'M13 5.2 L12.35 7.2 L13.45 9.1 L12.4 11.1 L13.55 13.0 L12.35 15.0 L13.45 16.9 L12.6 18.8';

interface ParticleSpec {
  id: number;
  left: string;
  top: string;
  size: number;
  delay: number;
  duration: number;
  opacity: number;
}

const FLOATING_PARTICLES: ParticleSpec[] = [
  { id: 1, left: '12%', top: '22%', size: 3, delay: 0.2, duration: 5.5, opacity: 0.45 },
  { id: 2, left: '24%', top: '72%', size: 2, delay: 1.1, duration: 6.2, opacity: 0.35 },
  { id: 3, left: '34%', top: '18%', size: 4, delay: 0.6, duration: 5.8, opacity: 0.5 },
  { id: 4, left: '42%', top: '80%', size: 2.5, delay: 1.6, duration: 6.8, opacity: 0.35 },
  { id: 5, left: '58%', top: '16%', size: 3, delay: 0.4, duration: 5.2, opacity: 0.48 },
  { id: 6, left: '66%', top: '76%', size: 3.5, delay: 1.3, duration: 6.1, opacity: 0.4 },
  { id: 7, left: '78%', top: '28%', size: 2.5, delay: 0.9, duration: 5.9, opacity: 0.45 },
  { id: 8, left: '86%', top: '65%', size: 3, delay: 0.1, duration: 6.5, opacity: 0.38 },
  { id: 9, left: '18%', top: '48%', size: 2, delay: 1.9, duration: 5.4, opacity: 0.3 },
  { id: 10, left: '82%', top: '44%', size: 2.5, delay: 0.7, duration: 5.7, opacity: 0.42 },
  { id: 11, left: '49%', top: '11%', size: 3, delay: 1.4, duration: 6.0, opacity: 0.4 },
  { id: 12, left: '51%', top: '88%', size: 2, delay: 0.5, duration: 6.4, opacity: 0.32 }
];

interface GoldenTicketHalfProps {
  side: 'left' | 'right';
  uid: string;
  showTearHighlight?: boolean;
}

const GoldenTicketHalf: React.FC<GoldenTicketHalfProps> = ({
  side,
  uid,
  showTearHighlight = false
}) => {
  const clipId = side === 'left' ? `${uid}-clip-left` : `${uid}-clip-right`;
  const strokeGradId = `${uid}-gold-stroke`;
  const fillGradId = `${uid}-gold-fill`;
  const sheenGradId = `${uid}-gold-sheen`;

  return (
    <svg
      viewBox="-1 -1 26 26"
      className="h-full w-full overflow-visible drop-shadow-[0_14px_26px_rgba(0,0,0,0.65)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={strokeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFF7D6" />
          <stop offset="28%" stopColor="#E6BD5C" />
          <stop offset="56%" stopColor="#B9821E" />
          <stop offset="82%" stopColor="#F5DC8E" />
          <stop offset="100%" stopColor="#9A6B16" />
        </linearGradient>

        <linearGradient id={fillGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F7DF92" stopOpacity="0.22" />
          <stop offset="48%" stopColor="#3B0F1E" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#C9942D" stopOpacity="0.2" />
        </linearGradient>

        <linearGradient id={sheenGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FFF7D6" stopOpacity="0" />
          <stop offset="50%" stopColor="#FFF7D6" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#FFF7D6" stopOpacity="0" />
        </linearGradient>

        <clipPath id={clipId}>
          {side === 'left' ? (
            <path d="M -3 -3 H 13 L 13 5.2 L 12.35 7.2 L 13.45 9.1 L 12.4 11.1 L 13.55 13.0 L 12.35 15.0 L 13.45 16.9 L 12.6 18.8 L 13 27 H -3 Z" />
          ) : (
            <path d="M 27 -3 H 13 L 13 5.2 L 12.35 7.2 L 13.45 9.1 L 12.4 11.1 L 13.55 13.0 L 12.35 15.0 L 13.45 16.9 L 12.6 18.8 L 13 27 H 27 Z" />
          )}
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {/* Metallic satin ticket body preserving exact uploaded icon silhouette */}
        <path
          d={TICKET_OUTLINE_PATH}
          fill={`url(#${fillGradId})`}
          stroke={`url(#${strokeGradId})`}
          strokeWidth={1.85}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Subtle metallic sheen overlay */}
        <path d={TICKET_OUTLINE_PATH} fill={`url(#${sheenGradId})`} />

        {/* Delicate inner champagne bevel */}
        <path
          d={TICKET_OUTLINE_PATH}
          fill="none"
          stroke="#FFF8DC"
          strokeOpacity={0.28}
          strokeWidth={0.4}
        />

        {/* Exact center perforation dashes matching reference Ticket icon */}
        <path
          d="M13 5v2"
          stroke={`url(#${strokeGradId})`}
          strokeWidth={1.85}
          strokeLinecap="round"
        />
        <path
          d="M13 11v2"
          stroke={`url(#${strokeGradId})`}
          strokeWidth={1.85}
          strokeLinecap="round"
        />
        <path
          d="M13 17v2"
          stroke={`url(#${strokeGradId})`}
          strokeWidth={1.85}
          strokeLinecap="round"
        />

        {/* Subtle luminous tear seam edge highlight */}
        {showTearHighlight && (
          <path
            d={TEAR_SEAM_PATH}
            fill="none"
            stroke="#FFF4C2"
            strokeWidth={0.55}
            strokeOpacity={0.95}
            strokeLinecap="round"
          />
        )}
      </g>
    </svg>
  );
};

export const CinematicIntro: React.FC<CinematicIntroProps> = ({ onComplete }) => {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const uid = useId().replace(/:/g, '');
  const [stage, setStage] = useState<IntroStage>(
    prefersReducedMotion ? 'tear' : 'fall'
  );

  // Subtle organic randomness per visit for the falling trajectory
  const fallMotion = useMemo(() => {
    const dir = Math.random() > 0.5 ? 1 : -1;
    const xAmp = 24 + Math.random() * 20;
    const tiltAmp = 10 + Math.random() * 8;
    return {
      x: [dir * xAmp, -dir * (xAmp * 0.65), dir * (xAmp * 0.28), -dir * 4, 0],
      rotateZ: [dir * tiltAmp, -dir * (tiltAmp * 0.72), dir * 4.5, -dir * 1.5, 0],
      rotateY: [-dir * 20, dir * 14, -dir * 6, 0],
      rotateX: [18, -8, 4, 0]
    };
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) {
      const doneTimer = window.setTimeout(onComplete, 950);
      return () => window.clearTimeout(doneTimer);
    }

    const tSettle = window.setTimeout(() => setStage('settle'), 1550);
    const tHighlight = window.setTimeout(() => setStage('highlight'), 1900);
    const tTear = window.setTimeout(() => {
      setStage('tear');
      playTicketTearSound();
    }, 2250);
    const tExit = window.setTimeout(() => setStage('exit'), 3950);
    const tDone = window.setTimeout(onComplete, 4800);

    return () => {
      window.clearTimeout(tSettle);
      window.clearTimeout(tHighlight);
      window.clearTimeout(tTear);
      window.clearTimeout(tExit);
      window.clearTimeout(tDone);
    };
  }, [onComplete, prefersReducedMotion]);

  const isTornOrLater = stage === 'tear' || stage === 'exit';
  const showBrand = isTornOrLater || prefersReducedMotion;

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.25 : 0.6, ease: 'easeInOut' }}
      onPointerDown={unlockIntroAudio}
      onKeyDown={unlockIntroAudio}
      role="status"
      aria-label="EventPulse brand introduction"
      className="fixed inset-0 z-50 flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#240914] px-6 text-center select-none"
      style={{
        perspective: '1200px',
        background:
          'radial-gradient(circle at 50% 44%, #3D1023 0%, #240914 52%, #13040A 100%)'
      }}
    >
      {/* Cinematic Overhead & Center Spotlight */}
      <motion.div
        aria-hidden="true"
        initial={{ opacity: 0.35, scale: 0.85 }}
        animate={
          stage === 'exit'
            ? { opacity: 0.95, scale: 1.45 }
            : isTornOrLater
            ? { opacity: 0.82, scale: 1.15 }
            : { opacity: 0.5, scale: 1 }
        }
        transition={{ duration: 0.9, ease: 'easeOut' }}
        className="pointer-events-none absolute h-[34rem] w-[34rem] rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(230,189,92,0.22) 0%, rgba(123,30,43,0.16) 45%, transparent 72%)'
        }}
      />

      {/* Subtle Floating Golden Particles */}
      {!prefersReducedMotion && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {FLOATING_PARTICLES.map((p) => (
            <span
              key={p.id}
              className="intro-floating-particle absolute rounded-full bg-[#F5DC8E]"
              style={{
                left: p.left,
                top: p.top,
                width: `${p.size}px`,
                height: `${p.size}px`,
                opacity: p.opacity,
                boxShadow: '0 0 10px rgba(230,189,92,0.75)',
                animationDelay: `${p.delay}s`,
                animationDuration: `${p.duration}s`
              }}
            />
          ))}
        </div>
      )}

      {/* SCENE 3: Company Name Positioned Behind Ticket, Revealed as Halves Separate */}
      <div className="relative z-10 flex w-full max-w-3xl flex-col items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={
            showBrand
              ? { opacity: 1, scale: stage === 'exit' ? 1.04 : 1 }
              : { opacity: 0, scale: 0.9 }
          }
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex flex-col items-center"
        >
          {/* Soft Glowing Spotlight Behind Brand Name */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-16 -inset-y-10 -z-10 rounded-full blur-2xl"
            style={{
              background:
                'radial-gradient(circle, rgba(230,189,92,0.28) 0%, rgba(230,189,92,0.06) 55%, transparent 75%)'
            }}
          />

          <h1
            aria-label="EventPulse"
            className="relative inline-flex items-center justify-center overflow-hidden font-serif text-4xl font-semibold tracking-wide sm:text-6xl md:text-7xl"
          >
            {BRAND_LETTERS.map((char, index) => (
              <motion.span
                key={`${char}-${index}`}
                aria-hidden="true"
                initial={{ opacity: 0, y: 14, filter: 'blur(4px)' }}
                animate={
                  showBrand
                    ? { opacity: 1, y: 0, filter: 'blur(0px)' }
                    : { opacity: 0, y: 14, filter: 'blur(4px)' }
                }
                transition={{
                  duration: prefersReducedMotion ? 0.1 : 0.45,
                  delay: prefersReducedMotion ? 0 : 0.12 + index * 0.045,
                  ease: 'easeOut'
                }}
                className="intro-gold-letter drop-shadow-[0_4px_24px_rgba(230,189,92,0.35)]"
              >
                {char}
              </motion.span>
            ))}
          </h1>

          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={showBrand ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
            transition={{ duration: 0.55, delay: prefersReducedMotion ? 0 : 0.55 }}
            className="mt-4 text-xs font-bold uppercase tracking-[0.28em] text-[#F3D88C] sm:text-sm"
          >
            EXPERIENCES BEYOND EXPECTATIONS
          </motion.p>

          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={showBrand ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
            transition={{ duration: 0.55, delay: prefersReducedMotion ? 0 : 0.78 }}
            className="mt-3 text-[11px] font-semibold uppercase tracking-[0.26em] text-[#C89B48]"
          >
            DISCOVER &middot; RESERVE &middot; EXPERIENCE
          </motion.p>
        </motion.div>
      </div>

      {/* SCENES 1 & 2: Falling & Tearing 3D Golden Ticket (in front of Brand) */}
      {!prefersReducedMotion && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute z-20 flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
          initial={{
            y: '-62vh',
            x: fallMotion.x[0],
            rotateZ: fallMotion.rotateZ[0],
            rotateY: fallMotion.rotateY[0],
            rotateX: fallMotion.rotateX[0],
            opacity: 0,
            scale: 0.9
          }}
          animate={
            stage === 'fall'
              ? {
                  y: ['-62vh', '22px', '-13px', '6px', '-2px', '0px'],
                  x: fallMotion.x,
                  rotateZ: fallMotion.rotateZ,
                  rotateY: fallMotion.rotateY,
                  rotateX: fallMotion.rotateX,
                  opacity: [0, 1, 1, 1, 1, 1],
                  scale: [0.9, 1.03, 0.99, 1.01, 1, 1]
                }
              : stage === 'settle' || stage === 'highlight'
              ? {
                  y: [0, -5, 0],
                  x: 0,
                  rotateZ: 0,
                  rotateY: 0,
                  rotateX: 0,
                  opacity: 1,
                  scale: 1
                }
              : {
                  y: 0,
                  x: 0,
                  rotateZ: 0,
                  rotateY: 0,
                  rotateX: 0,
                  opacity: stage === 'exit' ? 0 : 1,
                  scale: 1
                }
          }
          transition={
            stage === 'fall'
              ? {
                  duration: 1.55,
                  times: [0, 0.58, 0.74, 0.87, 0.94, 1],
                  ease: 'easeOut'
                }
              : stage === 'settle'
              ? { duration: 0.8, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.45, ease: 'easeOut' }
          }
        >
          {/* Golden Halo Behind Ticket */}
          <motion.div
            animate={{
              opacity: stage === 'exit' ? 0 : stage === 'highlight' ? 0.95 : 0.65,
              scale: stage === 'highlight' ? 1.16 : 1
            }}
            transition={{ duration: 0.35 }}
            className="absolute h-44 w-56 rounded-full blur-2xl sm:h-52 sm:w-64"
            style={{
              background:
                'radial-gradient(circle, rgba(230,189,92,0.34) 0%, transparent 72%)'
            }}
          />

          <div
            className="relative h-32 w-40 sm:h-40 sm:w-52"
            style={{ transformStyle: 'preserve-3d' }}
          >
            {/* Left Accurate Clipped Half */}
            <motion.div
              className="absolute inset-0"
              style={{ transformOrigin: '35% 55%', transformStyle: 'preserve-3d' }}
              animate={
                isTornOrLater
                  ? {
                      x: '-38vw',
                      y: 26,
                      rotateZ: -17,
                      rotateY: 28,
                      rotateX: 8,
                      opacity: stage === 'exit' ? 0 : 0.94
                    }
                  : { x: 0, y: 0, rotateZ: 0, rotateY: 0, rotateX: 0, opacity: 1 }
              }
              transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
            >
              <GoldenTicketHalf
                side="left"
                uid={uid}
                showTearHighlight={stage === 'highlight' || stage === 'tear'}
              />
            </motion.div>

            {/* Right Accurate Clipped Half */}
            <motion.div
              className="absolute inset-0"
              style={{ transformOrigin: '65% 55%', transformStyle: 'preserve-3d' }}
              animate={
                isTornOrLater
                  ? {
                      x: '38vw',
                      y: 30,
                      rotateZ: 18,
                      rotateY: -28,
                      rotateX: -7,
                      opacity: stage === 'exit' ? 0 : 0.94
                    }
                  : { x: 0, y: 0, rotateZ: 0, rotateY: 0, rotateX: 0, opacity: 1 }
              }
              transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
            >
              <GoldenTicketHalf
                side="right"
                uid={uid}
                showTearHighlight={stage === 'highlight' || stage === 'tear'}
              />
            </motion.div>

            {/* Center Golden Tear-Line Highlight Beam (Scene 2 Ignition) */}
            {stage === 'highlight' && (
              <motion.div
                initial={{ opacity: 0, scaleY: 0.25 }}
                animate={{ opacity: [0, 1, 0.9], scaleY: [0.25, 1.05, 1] }}
                transition={{ duration: 0.32, ease: 'easeOut' }}
                className="absolute left-[54%] top-[14%] h-[72%] w-[3px] -translate-x-1/2 rounded-full bg-gradient-to-b from-transparent via-[#FFF7D6] to-transparent shadow-[0_0_18px_4px_rgba(245,220,142,0.95)]"
              />
            )}
          </div>
        </motion.div>
      )}
    </motion.div>
  );
};
