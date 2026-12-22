export type VoiceCategory =
  | 'cannon'
  | 'splash'
  | 'woodHit'
  | 'thunder'
  | 'creak'
  | 'anchor'
  | 'sunk'
  | 'respawn';

export const VOICE_PRIORITY: Record<VoiceCategory, number> = {
  sunk: 5,
  respawn: 5,
  cannon: 4,
  woodHit: 4,
  thunder: 3,
  anchor: 3,
  splash: 2,
  creak: 1,
};

export const CATEGORY_MAX_VOICES: Record<VoiceCategory, number> = {
  sunk: 1,
  respawn: 1,
  cannon: 8,
  splash: 8,
  woodHit: 6,
  thunder: 2,
  creak: 2,
  anchor: 2,
};

export const MAX_TOTAL_SFX_VOICES = 24;

export interface TrackedVoice {
  category: VoiceCategory;
  priority: number;
  gainWeight: number;
  startTime: number;
  endTime: number;
  outputGain: GainNode;
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  cleaned: boolean;
}

/**
 * Manages active Web Audio one-shot voices with global and per-category caps,
 * priority-based voice stealing, and deterministic node cleanup on end or disposal.
 */
export class VoiceManager {
  private readonly active: TrackedVoice[] = [];

  public get activeCount(): number {
    return this.active.length;
  }

  public prune(now: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const v = this.active[i];
      if (v.cleaned || v.endTime <= now) {
        this.cleanupVoice(v);
        this.active.splice(i, 1);
      }
    }
  }

  /**
   * Reserves a slot for a new voice, stealing a quieter/lower-priority voice
   * when global or category concurrency limits are reached.
   */
  public reserveSlot(
    category: VoiceCategory,
    gainWeight: number,
    now: number
  ): boolean {
    this.prune(now);

    const priority = VOICE_PRIORITY[category];
    const catMax = CATEGORY_MAX_VOICES[category];

    let catCount = 0;
    for (let i = 0; i < this.active.length; i++) {
      if (this.active[i].category === category) catCount++;
    }

    if (catCount >= catMax) {
      const victimIdx = this.findStealCandidate(category, priority, gainWeight);
      if (victimIdx < 0) return false;
      this.stealAtIndex(victimIdx, now);
    }

    if (this.active.length >= MAX_TOTAL_SFX_VOICES) {
      const victimIdx = this.findStealCandidate(null, priority, gainWeight);
      if (victimIdx < 0) return false;
      this.stealAtIndex(victimIdx, now);
    }

    return true;
  }

  public register(voice: TrackedVoice): void {
    this.active.push(voice);

    const onEnded = (): void => {
      if (voice.cleaned) return;
      this.cleanupVoice(voice);
      const idx = this.active.indexOf(voice);
      if (idx >= 0) this.active.splice(idx, 1);
    };

    for (let i = 0; i < voice.sources.length; i++) {
      voice.sources[i].onended = onEnded;
    }
  }

  private findStealCandidate(
    onlyCategory: VoiceCategory | null,
    incomingPriority: number,
    incomingWeight: number
  ): number {
    let bestIdx = -1;
    let bestScore = Infinity;

    for (let i = 0; i < this.active.length; i++) {
      const v = this.active[i];
      if (onlyCategory !== null && v.category !== onlyCategory) continue;

      // Never steal a higher-priority voice; for equal priority only steal if clearly quieter
      if (v.priority > incomingPriority) continue;
      if (v.priority === incomingPriority && v.gainWeight >= incomingWeight * 0.92) {
        continue;
      }

      // Lower score = better candidate to steal (low priority, quiet, older)
      const score = v.priority * 100 + v.gainWeight * 10 + v.startTime * 0.001;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    return bestIdx;
  }

  private stealAtIndex(idx: number, now: number): void {
    const victim = this.active[idx];
    this.active.splice(idx, 1);
    try {
      victim.outputGain.gain.cancelScheduledValues(now);
      victim.outputGain.gain.setTargetAtTime(0.0001, now, 0.006);
      const stopAt = now + 0.025;
      for (let i = 0; i < victim.sources.length; i++) {
        victim.sources[i].stop(stopAt);
      }
      victim.endTime = stopAt;
    } catch {
      this.cleanupVoice(victim);
    }
  }

  private cleanupVoice(voice: TrackedVoice): void {
    if (voice.cleaned) return;
    voice.cleaned = true;
    for (let i = 0; i < voice.sources.length; i++) {
      const src = voice.sources[i];
      src.onended = null;
      try {
        src.stop();
      } catch {
        // Ignore already-stopped source
      }
      try {
        src.disconnect();
      } catch {
        // Ignore already-disconnected node
      }
    }
    for (let i = 0; i < voice.nodes.length; i++) {
      try {
        voice.nodes[i].disconnect();
      } catch {
        // Ignore already-disconnected node
      }
    }
  }

  public disposeAll(): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      this.cleanupVoice(this.active[i]);
    }
    this.active.length = 0;
  }
}
