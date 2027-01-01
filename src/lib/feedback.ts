// Síntese local. O efeito depende só da etapa, nunca do conteúdo da cédula.
export type Cue = 'start' | 'select' | 'back' | 'success';
type Pulse = [offsetMs: number, durationMs: number, frequency: number, gain: number];
const signals: Record<Cue, Pulse[]> = {
  start: [
    [0, 58, 830, 0.11],
    [78, 93, 1110, 0.12],
  ],
  select: [[0, 68, 1250, 0.12]],
  back: [
    [0, 56, 930, 0.095],
    [73, 87, 695, 0.11],
  ],
  // Trinado de piezo, com pausas curtas e um toque final sustentado.
  success: [
    [0, 61, 990, 0.17],
    [71, 65, 1320, 0.18],
    [147, 61, 990, 0.17],
    [218, 65, 1320, 0.18],
    [294, 61, 990, 0.17],
    [365, 65, 1320, 0.18],
    [451, 535, 1580, 0.2],
  ],
};

export function renderCue(event: Cue, rate: number) {
  const sequence = signals[event];
  const [start, duration] = sequence[sequence.length - 1];
  const samples = new Float32Array(Math.ceil((rate * (start + duration)) / 1000));
  for (const [ms, length, hz, level] of sequence) {
    const offset = Math.floor((rate * ms) / 1000);
    const n = Math.floor((rate * length) / 1000);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const phase = 2 * Math.PI * hz * t;
      const attack = Math.min(1, t / 0.003);
      const release = Math.min(1, (n - 1 - i) / (rate * (length > 300 ? 0.08 : 0.009)));
      const envelope = attack * release * (0.8 + 0.2 * Math.exp(-t * 48));
      const tone = Math.sin(phase) + 0.22 * Math.sin(phase * 2) + 0.13 * Math.sin(phase * 3);
      samples[offset + i] = level * envelope * tone;
    }
  }
  return samples;
}

export function ballotFeedback() {
  let context: AudioContext | undefined;
  let playing: AudioBufferSourceNode | undefined;
  const cache = new Map<Cue, AudioBuffer>();
  function unlock() {
    try {
      context ??= new AudioContext();
      if (context.state === 'suspended') void context.resume().catch(() => {});
    } catch {
      /* A votação funciona também sem áudio. */
    }
  }
  function play(event: Cue) {
    if (!context || context.state === 'closed') return;
    let buffer = cache.get(event);
    if (!buffer) {
      const samples = renderCue(event, context.sampleRate);
      buffer = context.createBuffer(1, samples.length, context.sampleRate);
      buffer.copyToChannel(samples, 0);
      cache.set(event, buffer);
    }
    playing?.stop();
    const sound = context.createBufferSource();
    sound.buffer = buffer;
    sound.connect(context.destination);
    sound.onended = () => {
      sound.disconnect();
      if (playing === sound) playing = undefined;
    };
    playing = sound;
    sound.start();
  }
  return {
    unlock,
    play,
    close() {
      const active = context;
      context = undefined;
      playing = undefined;
      cache.clear();
      if (active && active.state !== 'closed') void active.close().catch(() => {});
    },
  };
}
