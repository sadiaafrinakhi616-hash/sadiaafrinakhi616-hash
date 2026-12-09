import type { TradeDirection } from '../shared/trading';

export interface ToneSpec {
  frequency: number;
  startOffsetSec: number;
  durationSec: number;
  peakGain: number;
  type: OscillatorType;
}

export function getTradeSoundPattern(direction: TradeDirection): readonly ToneSpec[] {
  if (direction === 'UP') {
    // Crisp, pleasant ascending two-note confirmation chime (C5 -> G5)
    return [
      { frequency: 523.25, startOffsetSec: 0, durationSec: 0.11, peakGain: 0.11, type: 'sine' },
      { frequency: 783.99, startOffsetSec: 0.065, durationSec: 0.18, peakGain: 0.13, type: 'triangle' },
    ];
  }
  // Crisp, pleasant descending two-note confirmation chime (G5 -> D5)
  return [
    { frequency: 783.99, startOffsetSec: 0, durationSec: 0.11, peakGain: 0.11, type: 'sine' },
    { frequency: 587.33, startOffsetSec: 0.065, durationSec: 0.18, peakGain: 0.13, type: 'triangle' },
  ];
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function primeTradeAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Ignore audio context restrictions
  }
}

export function playTradeSound(direction: TradeDirection): boolean {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const notes = getTradeSoundPattern(direction);

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = note.type;
      osc.frequency.setValueAtTime(note.frequency, now + note.startOffsetSec);

      gain.gain.setValueAtTime(0.0001, now + note.startOffsetSec);
      gain.gain.exponentialRampToValueAtTime(
        note.peakGain,
        now + note.startOffsetSec + 0.015
      );
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + note.startOffsetSec + note.durationSec
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + note.startOffsetSec);
      osc.stop(now + note.startOffsetSec + note.durationSec + 0.01);
    }

    return true;
  } catch {
    return false;
  }
}
