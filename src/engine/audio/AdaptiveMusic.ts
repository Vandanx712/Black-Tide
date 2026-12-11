export interface MusicChord {
  bass: number;
  notes: readonly [number, number, number, number];
}

// Exploration: D Dorian / maritime folk progression (Dm7 -> Bbmaj7 -> C -> Am7)
const EXPLORE_CHORDS: readonly MusicChord[] = [
  { bass: 73.42, notes: [146.83, 174.61, 220.0, 261.63] },  // Dm7
  { bass: 58.27, notes: [116.54, 146.83, 174.61, 220.0] },  // Bbmaj7
  { bass: 65.41, notes: [130.81, 164.81, 196.0, 261.63] },  // C
  { bass: 55.0, notes: [110.0, 164.81, 196.0, 220.0] },     // Am7
];

// Combat / Storm: Dramatic D minor naval progression (Dm -> Gm -> Bb -> A7)
const INTENSE_CHORDS: readonly MusicChord[] = [
  { bass: 73.42, notes: [146.83, 174.61, 220.0, 293.66] },  // Dm
  { bass: 98.0, notes: [146.83, 196.0, 233.08, 293.66] },   // Gm
  { bass: 58.27, notes: [116.54, 146.83, 174.61, 233.08] }, // Bb
  { bass: 55.0, notes: [110.0, 138.59, 164.81, 196.0] },    // A7
];

const EXPLORE_ARP_PATTERN: readonly number[] = [0, 2, 1, 3, 2, 1, 3, 2];
const INTENSE_ARP_PATTERN: readonly number[] = [0, 3, 2, 3, 1, 3, 2, 0];

interface ScheduledMusicNode {
  source: AudioScheduledSourceNode;
  nodes: AudioNode[];
  endTime: number;
}

/**
 * Synchronized, chord-progression-driven adaptive music scheduler.
 * Smoothly transitions tempo, harmony, arpeggio, pad, and naval percussion
 * layers between peaceful Caribbean sailing and combat/storm encounters.
 */
export class AdaptiveMusic {
  private readonly ctx: AudioContext;
  private readonly output: GainNode;
  private readonly noiseBuffer: AudioBuffer;

  private readonly padBus: GainNode;
  private readonly melodyBus: GainNode;
  private readonly combatBus: GainNode;

  private readonly scheduled: ScheduledMusicNode[] = [];

  private nextStepTime = 0;
  private stepIndex = 0; // 0..7 eighth-notes per bar
  private barIndex = 0;  // 0..3 bars per 4-bar phrase
  private currentIntensity = 0;
  private initialized = false;
  private disposed = false;

  constructor(ctx: AudioContext, destination: AudioNode, noiseBuffer: AudioBuffer) {
    this.ctx = ctx;
    this.noiseBuffer = noiseBuffer;

    this.output = ctx.createGain();
    this.output.gain.value = 1.0;
    this.output.connect(destination);

    this.padBus = ctx.createGain();
    this.padBus.gain.value = 0.55;
    this.padBus.connect(this.output);

    this.melodyBus = ctx.createGain();
    this.melodyBus.gain.value = 0.65;
    this.melodyBus.connect(this.output);

    this.combatBus = ctx.createGain();
    this.combatBus.gain.value = 0.0;
    this.combatBus.connect(this.output);
  }

  public update(dt: number, intense: boolean): void {
    if (this.disposed) return;

    const now = this.ctx.currentTime;
    if (!this.initialized) {
      this.initialized = true;
      this.nextStepTime = now + 0.05;
    }

    const targetIntensity = intense ? 1.0 : 0.0;
    const blend = 1 - Math.exp(-1.4 * dt);
    this.currentIntensity += (targetIntensity - this.currentIntensity) * blend;

    // Crossfade layer buses smoothly
    this.padBus.gain.setTargetAtTime(0.45 + this.currentIntensity * 0.15, now, 0.25);
    this.melodyBus.gain.setTargetAtTime(0.75 - this.currentIntensity * 0.2, now, 0.25);
    this.combatBus.gain.setTargetAtTime(this.currentIntensity * 0.85, now, 0.25);

    this.pruneScheduled(now);

    const bpm = 88 + this.currentIntensity * 28; // 88 BPM calm -> 116 BPM combat/storm
    const eighthSec = 60 / bpm / 2;

    // Lookahead scheduler keeps rhythm tight across frame rate variations
    const lookaheadEnd = now + 0.14;
    if (this.nextStepTime < now - 0.5) {
      this.nextStepTime = now + 0.02;
    }

    while (this.nextStepTime < lookaheadEnd) {
      this.scheduleStep(this.nextStepTime, eighthSec);
      this.nextStepTime += eighthSec;
      this.stepIndex++;
      if (this.stepIndex >= 8) {
        this.stepIndex = 0;
        this.barIndex = (this.barIndex + 1) % 4;
      }
    }
  }

  private scheduleStep(time: number, eighthSec: number): void {
    const isIntense = this.currentIntensity > 0.45;
    const chord = (isIntense ? INTENSE_CHORDS : EXPLORE_CHORDS)[this.barIndex];

    // 1. Bar downbeat: sustained warm harmonic pad + deep bass root
    if (this.stepIndex === 0) {
      const barDur = eighthSec * 8;
      this.triggerPad(chord.notes[0], chord.notes[2], time, barDur * 0.96);
      this.triggerBass(chord.bass, time, isIntense ? eighthSec * 1.8 : barDur * 0.85, 0.14);
    }

    // 2. Melodic plucked lute / string arpeggio
    const pattern = isIntense ? INTENSE_ARP_PATTERN : EXPLORE_ARP_PATTERN;
    const shouldPluck = isIntense || this.stepIndex % 2 === 0 || this.stepIndex === 5;
    if (shouldPluck) {
      const noteFreq = chord.notes[pattern[this.stepIndex]];
      const vel = this.stepIndex === 0 || this.stepIndex === 4 ? 0.085 : 0.055;
      this.triggerPluck(noteFreq, time, eighthSec * (isIntense ? 1.4 : 2.3), vel);
    }

    // 3. Combat / Storm rhythmic bass ostinato & naval drum layer
    if (this.currentIntensity > 0.04) {
      if (this.stepIndex === 2 || this.stepIndex === 4 || this.stepIndex === 6) {
        this.triggerCombatBass(chord.bass, time, eighthSec * 0.9);
      }
      if (this.stepIndex === 0 || this.stepIndex === 4) {
        this.triggerNavalDrum(time, true);
      } else if (this.stepIndex === 3 || this.stepIndex === 6) {
        this.triggerNavalDrum(time, false);
      }
    }
  }

  private triggerPad(rootHz: number, fifthHz: number, start: number, dur: number): void {
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, start);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.055, start + 0.35);
    g.gain.setValueAtTime(0.055, Math.max(start + 0.36, start + dur - 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    filter.connect(g).connect(this.padBus);

    const freqs = [rootHz, fifthHz];
    for (let i = 0; i < freqs.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], start);
      osc.connect(filter);
      osc.start(start);
      osc.stop(start + dur + 0.03);
      this.scheduled.push({
        source: osc,
        nodes: i === 0 ? [osc, filter, g] : [osc],
        endTime: start + dur + 0.04,
      });
    }
  }

  private triggerBass(freq: number, start: number, dur: number, peakGain: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peakGain, start + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(g).connect(this.padBus);
    osc.start(start);
    osc.stop(start + dur + 0.02);
    this.scheduled.push({ source: osc, nodes: [osc, g], endTime: start + dur + 0.03 });
  }

  private triggerPluck(freq: number, start: number, dur: number, peakGain: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.5, start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 1.2), start + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peakGain, start + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(filter).connect(g).connect(this.melodyBus);
    osc.start(start);
    osc.stop(start + dur + 0.02);
    this.scheduled.push({ source: osc, nodes: [osc, filter, g], endTime: start + dur + 0.03 });
  }

  private triggerCombatBass(freq: number, start: number, dur: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, start);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, start);
    filter.frequency.exponentialRampToValueAtTime(110, start + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.09, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    osc.connect(filter).connect(g).connect(this.combatBus);
    osc.start(start);
    osc.stop(start + dur + 0.02);
    this.scheduled.push({ source: osc, nodes: [osc, filter, g], endTime: start + dur + 0.03 });
  }

  private triggerNavalDrum(start: number, accented: boolean): void {
    // Low drum body
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(accented ? 98 : 112, start);
    osc.frequency.exponentialRampToValueAtTime(42, start + 0.16);

    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(accented ? 0.16 : 0.09, start);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);

    osc.connect(bodyGain).connect(this.combatBus);
    osc.start(start);
    osc.stop(start + 0.24);
    this.scheduled.push({ source: osc, nodes: [osc, bodyGain], endTime: start + 0.25 });

    // Subtle drum skin transient
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(accented ? 420 : 620, start);
    bp.Q.value = 1.4;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(accented ? 0.065 : 0.038, start);
    nGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.07);

    noise.connect(bp).connect(nGain).connect(this.combatBus);
    noise.start(start);
    noise.stop(start + 0.08);
    this.scheduled.push({ source: noise, nodes: [noise, bp, nGain], endTime: start + 0.09 });
  }

  private pruneScheduled(now: number): void {
    for (let i = this.scheduled.length - 1; i >= 0; i--) {
      if (this.scheduled[i].endTime <= now) {
        const entry = this.scheduled[i];
        this.disconnectEntry(entry);
        this.scheduled.splice(i, 1);
      }
    }
  }

  private disconnectEntry(entry: ScheduledMusicNode): void {
    for (let i = 0; i < entry.nodes.length; i++) {
      try {
        entry.nodes[i].disconnect();
      } catch {
        // Ignore already-disconnected node
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = 0; i < this.scheduled.length; i++) {
      const entry = this.scheduled[i];
      try {
        entry.source.stop();
      } catch {
        // Ignore already-stopped source
      }
      this.disconnectEntry(entry);
    }
    this.scheduled.length = 0;
    this.padBus.disconnect();
    this.melodyBus.disconnect();
    this.combatBus.disconnect();
    this.output.disconnect();
  }
}
