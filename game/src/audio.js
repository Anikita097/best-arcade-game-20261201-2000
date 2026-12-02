// Sound, synthesised live with WebAudio: no audio files, no network, nothing to load.
// Every effect is a short oscillator or filtered-noise burst, pitched by what caused it
// (a chain's pops climb as the chain grows, so a big chain sounds like a big chain).

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;
  let musicTimer = null;
  let musicStep = 0;

  /** The AudioContext only exists after the first user gesture; creating it earlier is refused. */
  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      return true;
    } catch {
      return false;
    }
  }

  function tone({ type = 'sine', from = 440, to = null, duration = 0.12, volume = 0.3, delay = 0 }) {
    if (!ensure() || muted || context.state === 'suspended') return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    if (to !== null) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  function noise({ duration = 0.2, volume = 0.25, lowpass = 1200, delay = 0 }) {
    if (!ensure() || muted || context.state === 'suspended') return;
    const start = context.currentTime + delay;
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
  }

  // A slow two-note pad that drifts under play: root, fifth, octave, then back down.
  const MUSIC_NOTES = [110, 164.81, 220, 164.81, 130.81, 196, 246.94, 196];
  function musicTick() {
    if (muted || !context) return;
    const note = MUSIC_NOTES[musicStep % MUSIC_NOTES.length];
    musicStep += 1;
    tone({ type: 'triangle', from: note, duration: 1.9, volume: 0.05 });
    tone({ type: 'sine', from: note * 2, duration: 1.9, volume: 0.025 });
  }

  return {
    /** Call from any user gesture: unlocks audio and starts the pad. */
    unlock() {
      if (!ensure()) return;
      if (context.state === 'suspended') void context.resume();
      if (musicTimer === null) {
        musicTick();
        musicTimer = window.setInterval(musicTick, 950);
      }
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
    bloom() {
      noise({ duration: 0.35, volume: 0.22, lowpass: 900 });
      tone({ type: 'sine', from: 180, to: 520, duration: 0.3, volume: 0.16 });
    },
    /** One mote's pop; `chain` is its place in the chain, so the pitch climbs with it. */
    pop(chain) {
      const base = 340 + Math.min(chain, 24) * 32;
      tone({ type: 'square', from: base, to: base * 1.6, duration: 0.09, volume: 0.14 });
      noise({ duration: 0.08, volume: 0.1, lowpass: 2400 });
    },
    shieldCrack() {
      tone({ type: 'sawtooth', from: 220, to: 90, duration: 0.14, volume: 0.16 });
      noise({ duration: 0.1, volume: 0.14, lowpass: 1800 });
    },
    graze() {
      tone({ type: 'sine', from: 880, to: 1320, duration: 0.06, volume: 0.07 });
    },
    spark() {
      tone({ type: 'sine', from: 1200, to: 1800, duration: 0.05, volume: 0.05 });
    },
    hit() {
      noise({ duration: 0.4, volume: 0.35, lowpass: 500 });
      tone({ type: 'sawtooth', from: 160, to: 40, duration: 0.4, volume: 0.28 });
    },
    powerup() {
      tone({ type: 'sine', from: 523, duration: 0.1, volume: 0.16 });
      tone({ type: 'sine', from: 659, duration: 0.1, volume: 0.16, delay: 0.09 });
      tone({ type: 'sine', from: 784, duration: 0.16, volume: 0.18, delay: 0.18 });
    },
    waveClear() {
      tone({ type: 'triangle', from: 392, duration: 0.12, volume: 0.18 });
      tone({ type: 'triangle', from: 523, duration: 0.12, volume: 0.18, delay: 0.1 });
      tone({ type: 'triangle', from: 659, duration: 0.22, volume: 0.2, delay: 0.2 });
    },
    gameOver() {
      tone({ type: 'sawtooth', from: 330, to: 82, duration: 0.9, volume: 0.2 });
      tone({ type: 'sine', from: 220, to: 55, duration: 1.1, volume: 0.16, delay: 0.1 });
    },
  };
}
