let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks Web Audio on the first user gesture during the intro if autoplay is suspended.
 */
export function unlockIntroAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore autoplay restriction errors gracefully
  }
}

/**
 * Synthesizes a subtle, crisp paper-and-foil ticket tear sound followed by a soft golden shimmer.
 * Respects browser autoplay restrictions without throwing or blocking if audio is locked.
 */
export function playTicketTearSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
      if (ctx.state === 'suspended') return;
    }

    const now = ctx.currentTime;
    const duration = 0.28;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Textured paper tear noise with micro-perforation pulses
    for (let i = 0; i < sampleCount; i += 1) {
      const progress = i / sampleCount;
      const envelope = Math.sin(progress * Math.PI) * (1 - progress * 0.35);
      const ripRipple = 0.65 + 0.35 * Math.sin(progress * 42);
      data[i] = (Math.random() * 2 - 1) * envelope * ripRipple;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + duration);
    filter.Q.value = 1.4;

    const tearGain = ctx.createGain();
    tearGain.gain.setValueAtTime(0.001, now);
    tearGain.gain.exponentialRampToValueAtTime(0.14, now + 0.025);
    tearGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(tearGain);
    tearGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + duration);

    // Subtle warm champagne-gold reveal chime
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(659.25, now + 0.08);
    chime.frequency.exponentialRampToValueAtTime(987.77, now + 0.38);
    chimeGain.gain.setValueAtTime(0.001, now + 0.08);
    chimeGain.gain.exponentialRampToValueAtTime(0.045, now + 0.14);
    chimeGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.62);

    chime.connect(chimeGain);
    chimeGain.connect(ctx.destination);
    chime.start(now + 0.08);
    chime.stop(now + 0.64);
  } catch {
    // Gracefully skip audio when blocked by browser autoplay rules
  }
}

