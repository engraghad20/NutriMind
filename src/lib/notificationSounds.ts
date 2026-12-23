export type NotificationSoundKind = 'success' | 'reminder' | 'alert';

const SOUND_PREF_KEY = 'nutrimind_sound_enabled';

let audioCtx: AudioContext | null = null;
let userHasInteracted = false;

if (typeof window !== 'undefined') {
  const unlock = () => {
    userHasInteracted = true;
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    window.removeEventListener('touchstart', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true, once: true });
  window.addEventListener('keydown', unlock, { passive: true, once: true });
  window.addEventListener('touchstart', unlock, { passive: true, once: true });
}

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SOUND_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
    if (enabled) {
      userHasInteracted = true;
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playSoftTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  peakGain: number
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Plays a gentle, lightweight Web Audio API chime respecting user preference
 * and browser autoplay restrictions (zero external audio files).
 */
export function playNotificationSound(
  kind: NotificationSoundKind,
  options?: { force?: boolean }
): boolean {
  if (typeof window === 'undefined') return false;
  if (!options?.force && !isNotificationSoundEnabled()) return false;
  if (!options?.force && !userHasInteracted) return false;

  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (kind === 'success') {
      // Gentle ascending two-note major fifth chime (calm wellness feel)
      playSoftTone(ctx, 523.25, 0, 0.22, 0.045); // C5
      playSoftTone(ctx, 659.25, 0.09, 0.3, 0.05); // E5
      playSoftTone(ctx, 783.99, 0.19, 0.36, 0.035); // G5
      return true;
    }
    if (kind === 'reminder') {
      // Soft single drop-like chime
      playSoftTone(ctx, 587.33, 0, 0.26, 0.04); // D5
      playSoftTone(ctx, 880.0, 0.11, 0.34, 0.028); // A5
      return true;
    }
    // Gentle low-key alert tone (non-jarring)
    playSoftTone(ctx, 392.0, 0, 0.2, 0.04); // G4
    playSoftTone(ctx, 329.63, 0.14, 0.28, 0.038); // E4
    return true;
  } catch {
    return false;
  }
}
