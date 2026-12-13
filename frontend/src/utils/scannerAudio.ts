export function playScannerTone(kind: 'valid' | 'denied'): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const scheduleBeep = (
      freq: number,
      startOffset: number,
      duration: number,
      type: OscillatorType
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    if (kind === 'valid') {
      scheduleBeep(880, 0, 0.14, 'sine');
      scheduleBeep(1318.5, 0.12, 0.22, 'sine');
    } else {
      scheduleBeep(260, 0, 0.18, 'sawtooth');
      scheduleBeep(210, 0.21, 0.26, 'sawtooth');
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Audio playback blocked before user gesture; ignore gracefully
  }
}

