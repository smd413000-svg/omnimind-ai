/**
 * Tiny royalty-free ambient soundtrack engine built on the Web Audio API.
 *
 * Every sound is synthesized in the browser — there are no audio files, no
 * streams, and no licensing concerns. The engine keeps one AudioContext alive
 * and rebuilds the texture only when the selected track changes.
 */

export type AmbientTrackId =
  | "none"
  | "cinematic"
  | "nature"
  | "synth"
  | "piano";

export type AmbientTrack = {
  id: AmbientTrackId;
  label: string;
  hint: string;
  icon: "none" | "cinematic" | "rain" | "synth" | "piano";
};

export const AMBIENT_TRACKS: AmbientTrack[] = [
  {
    id: "none",
    label: "None (Silent)",
    hint: "No soundtrack",
    icon: "none",
  },
  {
    id: "cinematic",
    label: "Cinematic Ambient",
    hint: "Warm drone & shimmer",
    icon: "cinematic",
  },
  {
    id: "nature",
    label: "Nature & Rain",
    hint: "Soft rain, wind & droplets",
    icon: "rain",
  },
  {
    id: "synth",
    label: "Futuristic Synth",
    hint: "Pulsing arpeggio",
    icon: "synth",
  },
  {
    id: "piano",
    label: "Soft Piano",
    hint: "Gentle pentatonic notes",
    icon: "piano",
  },
];

export function getAmbientTrack(id: AmbientTrackId): AmbientTrack {
  return AMBIENT_TRACKS.find((track) => track.id === id) ?? AMBIENT_TRACKS[0];
}

const MASTER_LEVEL = 0.5;

type Voice = {
  stop: () => void;
  restart?: () => void;
};

function makeNoiseBuffer(ctx: AudioContext) {
  const seconds = 3;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;

  for (let i = 0; i < data.length; i += 1) {
    const white = Math.random() * 2 - 1;

    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }

  return buffer;
}

function makeVoiceDelay(ctx: AudioContext, out: AudioNode, seconds: number, feedback: number) {
  const delay = ctx.createDelay(1);
  const gain = ctx.createGain();
  const wet = ctx.createGain();

  delay.delayTime.value = seconds;
  gain.gain.value = feedback;
  wet.gain.value = 0.35;
  delay.connect(gain).connect(delay);
  delay.connect(wet).connect(out);

  return { input: delay, wet };
}

/** Slow, filmic drone with a shimmering pad. */
function buildCinematic(ctx: AudioContext, out: AudioNode): Voice {
  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const noise = ctx.createBufferSource();

  noise.buffer = makeNoiseBuffer(ctx);
  noise.loop = true;

  const noiseFilter = ctx.createBiquadFilter();
  const noiseGain = ctx.createGain();

  noiseFilter.type = "bandpass";
  noiseFilter.frequency.value = 720;
  noiseFilter.Q.value = 0.8;
  noiseGain.gain.value = 0.035;
  noise.connect(noiseFilter).connect(noiseGain).connect(out);
  nodes.push(noiseFilter, noiseGain);
  sources.push(noise);

  const droneFilter = ctx.createBiquadFilter();

  droneFilter.type = "lowpass";
  droneFilter.frequency.value = 420;
  droneFilter.Q.value = 0.6;
  droneFilter.connect(out);
  nodes.push(droneFilter);

  const droneGain = ctx.createGain();

  droneGain.gain.value = 0.16;
  droneGain.connect(droneFilter);
  nodes.push(droneGain);

  const droneSpecs = [
    { freq: 55, type: "sine" as OscillatorType, gain: 0.5, detune: 0 },
    { freq: 82.5, type: "sine" as OscillatorType, gain: 0.32, detune: 6 },
    { freq: 110, type: "triangle" as OscillatorType, gain: 0.16, detune: -5 },
  ];

  for (const spec of droneSpecs) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = spec.type;
    osc.frequency.value = spec.freq;
    osc.detune.value = spec.detune;
    gain.gain.value = spec.gain;
    osc.connect(gain).connect(droneGain);
    nodes.push(gain);
    sources.push(osc);
  }

  const filterLfo = ctx.createOscillator();
  const filterDepth = ctx.createGain();

  filterLfo.frequency.value = 0.045;
  filterDepth.gain.value = 220;
  filterLfo.connect(filterDepth).connect(droneFilter.frequency);
  sources.push(filterLfo);
  nodes.push(filterDepth);

  const pad = ctx.createGain();

  pad.gain.value = 0.03;
  pad.connect(out);
  nodes.push(pad);

  for (const freq of [220, 330, 440]) {
    const osc = ctx.createOscillator();
    const tremolo = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();

    osc.type = "sine";
    osc.frequency.value = freq;
    osc.detune.value = Math.random() * 8 - 4;
    tremolo.gain.value = 0.5;
    lfo.frequency.value = 0.05 + Math.random() * 0.05;
    lfoDepth.gain.value = 0.45;
    lfo.connect(lfoDepth).connect(tremolo.gain);
    osc.connect(tremolo).connect(pad);
    sources.push(osc, lfo);
    nodes.push(tremolo, lfoDepth);
  }

  for (const source of sources) source.start();

  return {
    stop: () => {
      for (const source of sources) {
        try {
          source.stop();
        } catch {
          // Already stopped.
        }
      }
      for (const node of nodes) node.disconnect();
      noise.disconnect();
      droneGain.disconnect();
      pad.disconnect();
    },
  };
}

/** Rain, wind, and occasional droplets over a low rumble. */
function buildNature(ctx: AudioContext, out: AudioNode): Voice {
  const nodes: AudioNode[] = [];
  const sources: AudioBufferSourceNode[] = [];
  const timeouts = new Set<number>();
  let alive = true;

  const noiseBuffer = makeNoiseBuffer(ctx);

  const rain = ctx.createBufferSource();

  rain.buffer = noiseBuffer;
  rain.loop = true;

  const rainHigh = ctx.createBiquadFilter();
  const rainLow = ctx.createBiquadFilter();
  const rainGain = ctx.createGain();

  rainHigh.type = "highpass";
  rainHigh.frequency.value = 700;
  rainLow.type = "lowpass";
  rainLow.frequency.value = 7500;
  rainGain.gain.value = 0.1;
  rain.connect(rainHigh).connect(rainLow).connect(rainGain).connect(out);
  sources.push(rain);
  nodes.push(rainHigh, rainLow, rainGain);

  const wind = ctx.createBufferSource();

  wind.buffer = noiseBuffer;
  wind.loop = true;
  wind.playbackRate.value = 0.6;

  const windFilter = ctx.createBiquadFilter();
  const windGain = ctx.createGain();

  windFilter.type = "bandpass";
  windFilter.frequency.value = 240;
  windFilter.Q.value = 1.1;
  windGain.gain.value = 0.06;
  wind.connect(windFilter).connect(windGain).connect(out);
  sources.push(wind);
  nodes.push(windFilter, windGain);

  for (const source of sources) source.start();

  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timeouts.delete(id);
      if (alive) fn();
    }, ms);

    timeouts.add(id);
  };

  const droplet = () => {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = "sine";
    osc.frequency.value = 900 + Math.random() * 1800;
    filter.type = "bandpass";
    filter.frequency.value = osc.frequency.value;
    filter.Q.value = 6;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.05, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain).connect(filter).connect(out);
    osc.start(now);
    osc.stop(now + 0.26);
    osc.onended = () => {
      gain.disconnect();
      filter.disconnect();
    };

    later(droplet, 350 + Math.random() * 1500);
  };

  const thunder = () => {
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    source.buffer = noiseBuffer;
    filter.type = "lowpass";
    filter.frequency.value = 160;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 1.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 4.5);
    source.connect(filter).connect(gain).connect(out);
    source.start(now);
    source.stop(now + 4.6);
    source.onended = () => {
      filter.disconnect();
      gain.disconnect();
    };

    later(thunder, 9000 + Math.random() * 12000);
  };

  later(droplet, 500);
  later(thunder, 5000);

  return {
    stop: () => {
      alive = false;
      for (const id of timeouts) window.clearTimeout(id);
      timeouts.clear();
      for (const source of sources) {
        try {
          source.stop();
        } catch {
          // Already stopped.
        }
      }
      for (const node of nodes) node.disconnect();
      rain.disconnect();
      wind.disconnect();
    },
  };
}

/** Pulsing arpeggio with a slow filter sweep and a dub-style echo. */
function buildSynth(ctx: AudioContext, out: AudioNode): Voice {
  const nodes: AudioNode[] = [];
  const sources: OscillatorNode[] = [];
  const timeouts = new Set<number>();
  let alive = true;
  let patternToken = 0;

  const padFilter = ctx.createBiquadFilter();
  const padGain = ctx.createGain();

  padFilter.type = "lowpass";
  padFilter.frequency.value = 500;
  padGain.gain.value = 0.06;
  padFilter.connect(padGain).connect(out);
  nodes.push(padFilter, padGain);

  for (const freq of [55, 55.6, 110]) {
    const osc = ctx.createOscillator();

    osc.type = "sawtooth";
    osc.frequency.value = freq;
    osc.connect(padFilter);
    sources.push(osc);
  }

  const delay = makeVoiceDelay(ctx, out, 0.34, 0.32);
  const voiceFilter = ctx.createBiquadFilter();
  const voiceGain = ctx.createGain();

  voiceFilter.type = "lowpass";
  voiceFilter.frequency.value = 1400;
  voiceFilter.Q.value = 4;
  voiceGain.gain.value = 0.11;
  voiceFilter.connect(voiceGain);
  voiceGain.connect(out);
  voiceGain.connect(delay.input);
  nodes.push(voiceFilter, voiceGain, delay.wet);

  const sweep = ctx.createOscillator();
  const sweepDepth = ctx.createGain();

  sweep.frequency.value = 0.08;
  sweepDepth.gain.value = 900;
  sweep.connect(sweepDepth).connect(voiceFilter.frequency);
  sources.push(sweep);
  nodes.push(sweepDepth);

  for (const source of sources) source.start();

  const notes = [110, 164.81, 220, 329.63, 220, 164.81, 130.81, 196];
  let step = 0;

  const later = (fn: () => void, ms: number) => {
    const token = patternToken;
    const id = window.setTimeout(() => {
      timeouts.delete(id);
      if (alive && token === patternToken) fn();
    }, ms);

    timeouts.add(id);
  };

  const playStep = () => {
    const now = ctx.currentTime;
    const freq = notes[step % notes.length] ?? 220;

    step += 1;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = step % 4 === 0 ? "square" : "sawtooth";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    osc.connect(gain).connect(voiceFilter);
    osc.start(now);
    osc.stop(now + 0.45);
    osc.onended = () => gain.disconnect();

    later(playStep, 420);
  };

  later(playStep, 60);

  return {
    stop: () => {
      alive = false;
      for (const id of timeouts) window.clearTimeout(id);
      timeouts.clear();
      for (const source of sources) {
        try {
          source.stop();
        } catch {
          // Already stopped.
        }
      }
      for (const node of nodes) node.disconnect();
      padFilter.disconnect();
      padGain.disconnect();
      voiceGain.disconnect();
    },
    restart: () => {
      patternToken += 1;
      step = 0;
      playStep();
    },
  };
}

/** Sparse pentatonic piano with a soft echo. */
function buildPiano(ctx: AudioContext, out: AudioNode): Voice {
  const nodes: AudioNode[] = [];
  const timeouts = new Set<number>();
  let alive = true;
  let patternToken = 0;

  const delay = makeVoiceDelay(ctx, out, 0.36, 0.22);
  const toneFilter = ctx.createBiquadFilter();

  toneFilter.type = "lowpass";
  toneFilter.frequency.value = 2600;
  toneFilter.connect(out);
  toneFilter.connect(delay.input);
  nodes.push(toneFilter, delay.wet);

  const notes = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
  let beat = 0;

  const later = (fn: () => void, ms: number) => {
    const token = patternToken;
    const id = window.setTimeout(() => {
      timeouts.delete(id);
      if (alive && token === patternToken) fn();
    }, ms);

    timeouts.add(id);
  };

  const strike = (freq: number, level: number, decay: number) => {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.value = freq;
    harmonic.type = "triangle";
    harmonic.frequency.value = freq * 2.01;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(level, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    osc.connect(gain);
    harmonic.connect(gain);
    gain.connect(toneFilter);
    osc.start(now);
    harmonic.start(now);
    osc.stop(now + decay + 0.05);
    harmonic.stop(now + decay + 0.05);
    osc.onended = () => {
      gain.disconnect();
      harmonic.disconnect();
    };
  };

  const playBar = () => {
    if (beat % 8 === 0) strike(130.81, 0.16, 3.4);

    const freq = notes[Math.floor(Math.random() * notes.length)] ?? 329.63;

    strike(freq, 0.12 + Math.random() * 0.05, 2.2 + Math.random() * 1.2);
    beat += 1;
    later(playBar, 620 + Math.random() * 900);
  };

  later(playBar, 120);

  return {
    stop: () => {
      alive = false;
      for (const id of timeouts) window.clearTimeout(id);
      timeouts.clear();
      toneFilter.disconnect();
      delay.wet.disconnect();
    },
    restart: () => {
      patternToken += 1;
      beat = 0;
      playBar();
    },
  };
}

const BUILDERS: Record<
  Exclude<AmbientTrackId, "none">,
  (ctx: AudioContext, out: AudioNode) => Voice
> = {
  cinematic: buildCinematic,
  nature: buildNature,
  synth: buildSynth,
  piano: buildPiano,
};

export class AmbientEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voice: Voice | null = null;
  private track: AmbientTrackId = "none";
  private muted = false;
  private playing = false;
  private recordBus: GainNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private recordVoice: Voice | null = null;

  private ensure() {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;

      if (!Ctor) throw new Error("Web Audio is not supported in this browser.");

      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
    }

    return { ctx: this.ctx, master: this.master as GainNode };
  }

  private rampTo(value: number) {
    const { ctx, master } = this.ensure();
    const now = ctx.currentTime;

    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(value, now, 0.18);
  }

  private stopVoice() {
    this.voice?.stop();
    this.voice = null;
  }

  /** Call from a user gesture so later autoplay is allowed. */
  async unlock() {
    try {
      const { ctx } = this.ensure();

      if (ctx.state === "suspended") await ctx.resume();
    } catch {
      // Web Audio is unavailable; the rest of the studio still works.
    }
  }

  async setTrack(track: AmbientTrackId) {
    if (track === this.track && (track === "none" || this.voice)) return;

    this.track = track;
    this.stopVoice();

    if (track === "none") {
      this.rampTo(0);
      return;
    }

    if (!this.playing) return;

    const { ctx, master } = this.ensure();

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }

    this.voice = BUILDERS[track](ctx, master);
    this.rampTo(this.muted ? 0 : MASTER_LEVEL);
  }

  async play() {
    this.playing = true;

    if (this.track === "none") return;

    const { ctx, master } = this.ensure();

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        return;
      }
    }

    if (!this.voice) {
      this.voice = BUILDERS[this.track](ctx, master);
    }

    this.rampTo(this.muted ? 0 : MASTER_LEVEL);
  }

  pause() {
    this.playing = false;

    if (this.master && this.ctx) this.rampTo(0);
  }

  setMuted(muted: boolean) {
    this.muted = muted;

    if (!this.ctx || !this.master) return;

    if (this.playing) this.rampTo(muted ? 0 : MASTER_LEVEL);
  }

  /** Re-align rhythmic tracks when the video loops. */
  restartLoop() {
    this.voice?.restart?.();
  }

  /**
   * Starts a private rendition of the current track routed to a
   * MediaStreamDestination for muxing into an exported video. Playback is not
   * sent to the speakers, so the export stays silent while it renders.
   */
  async startRecording(): Promise<MediaStream | null> {
    if (this.track === "none") return null;

    const { ctx } = this.ensure();

    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        return null;
      }
    }

    if (!this.recordBus || !this.recordDest) {
      this.recordBus = ctx.createGain();
      this.recordBus.gain.value = MASTER_LEVEL;
      this.recordDest = ctx.createMediaStreamDestination();
      this.recordBus.connect(this.recordDest);
    }

    this.recordVoice?.stop();
    this.recordVoice = BUILDERS[this.track](ctx, this.recordBus);

    return this.recordDest.stream;
  }

  stopRecording() {
    this.recordVoice?.stop();
    this.recordVoice = null;
  }

  dispose() {
    this.stopVoice();
    this.stopRecording();
    this.playing = false;

    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.master = null;
      this.recordBus = null;
      this.recordDest = null;
    }
  }
}
