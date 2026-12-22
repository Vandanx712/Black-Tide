import * as THREE from 'three';
import { AdaptiveMusic } from './audio/AdaptiveMusic';
import { VoiceManager } from './audio/VoiceManager';

export type SoundAssetId =
  | 'ocean'
  | 'wind'
  | 'rain'
  | 'cannon'
  | 'splash'
  | 'woodHit'
  | 'thunder'
  | 'creak'
  | 'anchor';

export interface AudioBusVolumes {
  master: number;
  ocean: number;
  weather: number;
  sfx: number;
  music: number;
  muted: boolean;
}

interface SpatialParams {
  dist: number;
  delay: number;
  gain: number;
  cutoff: number;
}

const SPEED_OF_SOUND = 343;
const MAX_COMBAT_DELAY_SEC = 2.5;
const MAX_THUNDER_DELAY_SEC = 3.2;

/**
 * Spatial 3D Hybrid Audio System for Black Tide.
 * - 5 buses (Ocean, Weather, SFX, Music -> Master + soft limiter)
 * - HRTF 3D PannerNode spatialization synced with camera listener
 * - Consistent physical SPEED_OF_SOUND propagation
 * - Bounded, prioritized voice pool & clean disposal
 * - Hybrid playback: optional recorded AudioBuffers + multi-layered procedural synthesis
 */
export class AudioSystem {
  public readonly listener: THREE.AudioListener;
  public readonly volumes: AudioBusVolumes = {
    master: 0.75,
    ocean: 0.65,
    weather: 0.75,
    sfx: 0.85,
    music: 0.45,
    muted: false,
  };

  private readonly ctx: AudioContext;
  private readonly masterGain: GainNode;
  private readonly masterCompressor: DynamicsCompressorNode;
  private readonly oceanGain: GainNode;
  private readonly weatherGain: GainNode;
  private readonly sfxGain: GainNode;
  private readonly musicGain: GainNode;

  private readonly brownNoiseBuffer: AudioBuffer;
  private readonly pinkNoiseBuffer: AudioBuffer;
  private readonly cannonDriveCurve: Float32Array<ArrayBuffer>;
  private readonly recordedBuffers = new Map<SoundAssetId, AudioBuffer>();

  private readonly voices = new VoiceManager();
  private music: AdaptiveMusic | null = null;

  private unlocked = false;
  private disposed = false;

  // Ambient bed sources & nodes (tracked explicitly for clean stop + disconnect)
  private oceanSource: AudioBufferSourceNode | null = null;
  private oceanFilter: BiquadFilterNode | null = null;
  private oceanBedGain: GainNode | null = null;

  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windBedGain: GainNode | null = null;

  private rainSource: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainBedGain: GainNode | null = null;

  private creakCooldown = 0;
  private submergedMuffle = false;

  // Zero-alloc scratch vectors for listener sync & spatial distance
  private readonly camForward = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();
  private readonly toSound = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.ctx = this.listener.context;

    // 5 Gain Buses: Ocean / Weather / SFX / Music -> Limiter -> Master -> Destination
    this.masterCompressor = this.ctx.createDynamicsCompressor();
    this.masterCompressor.threshold.value = -10;
    this.masterCompressor.knee.value = 12;
    this.masterCompressor.ratio.value = 4;
    this.masterCompressor.attack.value = 0.004;
    this.masterCompressor.release.value = 0.16;

    this.masterGain = this.ctx.createGain();
    this.oceanGain = this.ctx.createGain();
    this.weatherGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();

    this.oceanGain.connect(this.masterCompressor);
    this.weatherGain.connect(this.masterCompressor);
    this.sfxGain.connect(this.masterCompressor);
    this.musicGain.connect(this.masterCompressor);
    this.masterCompressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.brownNoiseBuffer = this.createBrownNoiseBuffer(3.0);
    this.pinkNoiseBuffer = this.createPinkNoiseBuffer(3.0);
    this.cannonDriveCurve = this.createSoftClipCurve(2.2);

    this.music = new AdaptiveMusic(this.ctx, this.musicGain, this.pinkNoiseBuffer);

    this.syncListener(camera);
    this.syncVolumes();

    window.addEventListener('pointerdown', this.unlock);
    window.addEventListener('keydown', this.unlock);
  }

  public get activeVoiceCount(): number {
    return this.voices.activeCount;
  }

  /**
   * Loads optional recorded audio files (e.g. .ogg/.mp3/.wav) to blend/replace
   * procedural synthesis for matching sound IDs.
   */
  public async loadAudioAssets(
    urls: Partial<Record<SoundAssetId, string>>
  ): Promise<void> {
    const entries = Object.entries(urls) as Array<[SoundAssetId, string | undefined]>;
    await Promise.all(
      entries.map(async ([id, url]) => {
        if (!url || this.disposed) return;
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`Failed to load audio asset "${id}" from ${url}: ${response.status}`);
        }
        const arrayBuf = await response.arrayBuffer();
        if (this.disposed) return;
        const decoded = await this.ctx.decodeAudioData(arrayBuf);
        if (this.disposed) return;
        this.recordedBuffers.set(id, decoded);
      })
    );

    // Refresh ambient loops if recordings arrived after unlock
    if (this.unlocked && !this.disposed) {
      this.stopAmbientBeds();
      this.startAmbientBeds();
    }
  }

  private createBrownNoiseBuffer(seconds: number): AudioBuffer {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.035 * white) / 1.035;
      data[i] = lastOut * 3.1;
    }
    return buffer;
  }

  private createPinkNoiseBuffer(seconds: number): AudioBuffer {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private createSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
    const samples = 256;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * amount);
    }
    return curve;
  }

  public readonly unlock = (): void => {
    if (this.unlocked || this.disposed) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    this.startAmbientBeds();
    window.removeEventListener('pointerdown', this.unlock);
    window.removeEventListener('keydown', this.unlock);
  };

  private startAmbientBeds(): void {
    if (this.disposed) return;

    // 1. Ocean surf bed -> oceanGain
    this.oceanSource = this.ctx.createBufferSource();
    this.oceanSource.buffer = this.recordedBuffers.get('ocean') ?? this.brownNoiseBuffer;
    this.oceanSource.loop = true;
    this.oceanFilter = this.ctx.createBiquadFilter();
    this.oceanFilter.type = 'lowpass';
    this.oceanFilter.frequency.value = 380;
    this.oceanBedGain = this.ctx.createGain();
    this.oceanBedGain.gain.value = 0.22;
    this.oceanSource
      .connect(this.oceanFilter)
      .connect(this.oceanBedGain)
      .connect(this.oceanGain);
    this.oceanSource.start();

    // 2. Wind howling bed -> weatherGain
    this.windSource = this.ctx.createBufferSource();
    this.windSource.buffer = this.recordedBuffers.get('wind') ?? this.pinkNoiseBuffer;
    this.windSource.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 340;
    this.windFilter.Q.value = 2.2;
    this.windBedGain = this.ctx.createGain();
    this.windBedGain.gain.value = 0.08;
    this.windSource
      .connect(this.windFilter)
      .connect(this.windBedGain)
      .connect(this.weatherGain);
    this.windSource.start();

    // 3. Rain patter bed -> weatherGain
    this.rainSource = this.ctx.createBufferSource();
    this.rainSource.buffer = this.recordedBuffers.get('rain') ?? this.pinkNoiseBuffer;
    this.rainSource.loop = true;
    this.rainFilter = this.ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1850;
    this.rainFilter.Q.value = 0.65;
    this.rainBedGain = this.ctx.createGain();
    this.rainBedGain.gain.value = 0.0;
    this.rainSource
      .connect(this.rainFilter)
      .connect(this.rainBedGain)
      .connect(this.weatherGain);
    this.rainSource.start();
  }

  private stopAmbientBeds(): void {
    const stopNode = (
      src: AudioBufferSourceNode | null,
      filter: BiquadFilterNode | null,
      gain: GainNode | null
    ): void => {
      if (src) {
        try {
          src.stop();
        } catch {
          // Ignore already-stopped source
        }
        try {
          src.disconnect();
        } catch {
          // Ignore
        }
      }
      filter?.disconnect();
      gain?.disconnect();
    };

    stopNode(this.oceanSource, this.oceanFilter, this.oceanBedGain);
    stopNode(this.windSource, this.windFilter, this.windBedGain);
    stopNode(this.rainSource, this.rainFilter, this.rainBedGain);

    this.oceanSource = null;
    this.oceanFilter = null;
    this.oceanBedGain = null;
    this.windSource = null;
    this.windFilter = null;
    this.windBedGain = null;
    this.rainSource = null;
    this.rainFilter = null;
    this.rainBedGain = null;
  }

  public syncVolumes(): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    const m = this.volumes.muted ? 0 : this.volumes.master;
    this.masterGain.gain.setTargetAtTime(m, now, 0.04);
    this.oceanGain.gain.setTargetAtTime(this.volumes.ocean, now, 0.04);
    this.weatherGain.gain.setTargetAtTime(this.volumes.weather, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(this.volumes.sfx, now, 0.04);
    this.musicGain.gain.setTargetAtTime(this.volumes.music, now, 0.04);
  }

  /**
   * Synchronizes Web Audio listener position and orientation with the Three.js camera
   * so HRTF PannerNodes compute accurate 3D azimuth, elevation, and distance cues.
   */
  public syncListener(camera: THREE.Camera): void {
    const l = this.ctx.listener;
    this.camForward.set(0, 0, -1).applyQuaternion(camera.quaternion).normalize();
    this.camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    if ('positionX' in l && l.positionX) {
      const now = this.ctx.currentTime;
      l.positionX.setValueAtTime(camera.position.x, now);
      l.positionY.setValueAtTime(camera.position.y, now);
      l.positionZ.setValueAtTime(camera.position.z, now);
      l.forwardX.setValueAtTime(this.camForward.x, now);
      l.forwardY.setValueAtTime(this.camForward.y, now);
      l.forwardZ.setValueAtTime(this.camForward.z, now);
      l.upX.setValueAtTime(this.camUp.x, now);
      l.upY.setValueAtTime(this.camUp.y, now);
      l.upZ.setValueAtTime(this.camUp.z, now);
    } else {
      const legacy = l as unknown as {
        setPosition?: (x: number, y: number, z: number) => void;
        setOrientation?: (fx: number, fy: number, fz: number, ux: number, uy: number, uz: number) => void;
      };
      legacy.setPosition?.(camera.position.x, camera.position.y, camera.position.z);
      legacy.setOrientation?.(
        this.camForward.x,
        this.camForward.y,
        this.camForward.z,
        this.camUp.x,
        this.camUp.y,
        this.camUp.z
      );
    }
  }

  private computeSpatialPropagation(
    camera: THREE.Camera,
    wx: number,
    wy: number,
    wz: number,
    maxDelay = MAX_COMBAT_DELAY_SEC
  ): SpatialParams {
    this.toSound.set(
      wx - camera.position.x,
      wy - camera.position.y,
      wz - camera.position.z
    );
    const dist = this.toSound.length();
    const delay = Math.min(maxDelay, dist / SPEED_OF_SOUND);
    const gain = THREE.MathUtils.clamp(1 / (1 + dist * 0.011), 0.05, 1.0);
    const cutoff = THREE.MathUtils.clamp(5400 * Math.exp(-dist * 0.004), 240, 5400);
    return { dist, delay, gain, cutoff };
  }

  private createHrtfPanner(
    wx: number,
    wy: number,
    wz: number,
    refDistance = 24,
    maxDistance = 1400
  ): PannerNode {
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = 0.85;
    panner.coneInnerAngle = 360;
    panner.coneOuterAngle = 360;

    if ('positionX' in panner && panner.positionX) {
      const now = this.ctx.currentTime;
      panner.positionX.setValueAtTime(wx, now);
      panner.positionY.setValueAtTime(wy, now);
      panner.positionZ.setValueAtTime(wz, now);
    } else {
      panner.setPosition(wx, wy, wz);
    }
    return panner;
  }

  public playCannon(camera: THREE.Camera, wx: number, wy: number, wz: number): void {
    if (!this.unlocked || this.disposed) return;
    this.syncListener(camera);
    const sp = this.computeSpatialPropagation(camera, wx, wy, wz);
    const start = this.ctx.currentTime + sp.delay + Math.random() * 0.035;

    if (!this.voices.reserveSlot('cannon', sp.gain, start)) return;

    const panner = this.createHrtfPanner(wx, wy, wz, 28, 1600);
    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(1.0, start);
    panner.connect(outGain).connect(this.sfxGain);

    const recorded = this.recordedBuffers.get('cannon');
    const pitch = 0.9 + Math.random() * 0.2;

    if (recorded) {
      const src = this.ctx.createBufferSource();
      src.buffer = recorded;
      src.playbackRate.value = pitch;

      const airFilter = this.ctx.createBiquadFilter();
      airFilter.type = 'lowpass';
      airFilter.frequency.setValueAtTime(sp.cutoff, start);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.85 * sp.gain, start);

      src.connect(airFilter).connect(g).connect(panner);
      const dur = Math.max(0.5, recorded.duration / pitch);
      src.start(start);
      src.stop(start + dur + 0.05);

      this.voices.register({
        category: 'cannon',
        priority: 4,
        gainWeight: sp.gain,
        startTime: start,
        endTime: start + dur + 0.06,
        outputGain: outGain,
        sources: [src],
        nodes: [src, airFilter, g, panner, outGain],
        cleaned: false,
      });
      return;
    }

    // Hybrid fallback: 3-layer procedural cannon (sub-punch + mid crack + rumble tail)
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(98 * pitch, start);
    subOsc.frequency.exponentialRampToValueAtTime(28, start + 0.34);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.55 * sp.gain, start);
    subGain.gain.exponentialRampToValueAtTime(0.001, start + 0.44);

    const crackSrc = this.ctx.createBufferSource();
    crackSrc.buffer = this.pinkNoiseBuffer;
    crackSrc.playbackRate.value = pitch * 1.15;

    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(Math.min(1350, sp.cutoff), start);
    crackFilter.Q.value = 0.9;

    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.52 * sp.gain, start);
    crackGain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);

    const tailSrc = this.ctx.createBufferSource();
    tailSrc.buffer = this.brownNoiseBuffer;
    tailSrc.playbackRate.value = pitch * 0.85;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.cannonDriveCurve;

    const tailFilter = this.ctx.createBiquadFilter();
    tailFilter.type = 'lowpass';
    tailFilter.frequency.setValueAtTime(Math.min(1800, sp.cutoff), start);
    tailFilter.frequency.exponentialRampToValueAtTime(145, start + 0.72);

    const tailGain = this.ctx.createGain();
    tailGain.gain.setValueAtTime(0.62 * sp.gain, start);
    tailGain.gain.exponentialRampToValueAtTime(0.001, start + 0.8);

    subOsc.connect(subGain).connect(panner);
    crackSrc.connect(crackFilter).connect(crackGain).connect(panner);
    tailSrc.connect(shaper).connect(tailFilter).connect(tailGain).connect(panner);

    subOsc.start(start);
    subOsc.stop(start + 0.46);
    crackSrc.start(start);
    crackSrc.stop(start + 0.18);
    tailSrc.start(start);
    tailSrc.stop(start + 0.84);

    this.voices.register({
      category: 'cannon',
      priority: 4,
      gainWeight: sp.gain,
      startTime: start,
      endTime: start + 0.86,
      outputGain: outGain,
      sources: [subOsc, crackSrc, tailSrc],
      nodes: [
        subOsc, subGain,
        crackSrc, crackFilter, crackGain,
        tailSrc, shaper, tailFilter, tailGain,
        panner, outGain,
      ],
      cleaned: false,
    });
  }

  public playSplash(camera: THREE.Camera, wx: number, wz: number): void {
    if (!this.unlocked || this.disposed) return;
    this.syncListener(camera);
    const sp = this.computeSpatialPropagation(camera, wx, 0, wz);
    const start = this.ctx.currentTime + sp.delay;

    if (!this.voices.reserveSlot('splash', sp.gain, start)) return;

    const panner = this.createHrtfPanner(wx, 0, wz, 20, 1100);
    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(1.0, start);
    panner.connect(outGain).connect(this.sfxGain);

    const recorded = this.recordedBuffers.get('splash');
    const pitch = 0.88 + Math.random() * 0.24;

    if (recorded) {
      const src = this.ctx.createBufferSource();
      src.buffer = recorded;
      src.playbackRate.value = pitch;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(sp.cutoff, start);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.75 * sp.gain, start);
      src.connect(lp).connect(g).connect(panner);
      const dur = Math.max(0.35, recorded.duration / pitch);
      src.start(start);
      src.stop(start + dur + 0.04);

      this.voices.register({
        category: 'splash',
        priority: 2,
        gainWeight: sp.gain,
        startTime: start,
        endTime: start + dur + 0.05,
        outputGain: outGain,
        sources: [src],
        nodes: [src, lp, g, panner, outGain],
        cleaned: false,
      });
      return;
    }

    // Impact water thud + foaming spray hiss
    const thumpSrc = this.ctx.createBufferSource();
    thumpSrc.buffer = this.brownNoiseBuffer;
    const thumpFilter = this.ctx.createBiquadFilter();
    thumpFilter.type = 'lowpass';
    thumpFilter.frequency.setValueAtTime(Math.min(340, sp.cutoff), start);
    const thumpGain = this.ctx.createGain();
    thumpGain.gain.setValueAtTime(0.28 * sp.gain, start);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);

    const spraySrc = this.ctx.createBufferSource();
    spraySrc.buffer = this.pinkNoiseBuffer;
    spraySrc.playbackRate.value = pitch;
    const sprayFilter = this.ctx.createBiquadFilter();
    sprayFilter.type = 'bandpass';
    sprayFilter.frequency.setValueAtTime(Math.min(1850, sp.cutoff), start);
    sprayFilter.frequency.exponentialRampToValueAtTime(520, start + 0.48);
    sprayFilter.Q.value = 0.9;

    const sprayGain = this.ctx.createGain();
    sprayGain.gain.setValueAtTime(0.001, start);
    sprayGain.gain.linearRampToValueAtTime(0.34 * sp.gain, start + 0.035);
    sprayGain.gain.exponentialRampToValueAtTime(0.001, start + 0.56);

    thumpSrc.connect(thumpFilter).connect(thumpGain).connect(panner);
    spraySrc.connect(sprayFilter).connect(sprayGain).connect(panner);

    thumpSrc.start(start);
    thumpSrc.stop(start + 0.26);
    spraySrc.start(start);
    spraySrc.stop(start + 0.58);

    this.voices.register({
      category: 'splash',
      priority: 2,
      gainWeight: sp.gain,
      startTime: start,
      endTime: start + 0.6,
      outputGain: outGain,
      sources: [thumpSrc, spraySrc],
      nodes: [
        thumpSrc, thumpFilter, thumpGain,
        spraySrc, sprayFilter, sprayGain,
        panner, outGain,
      ],
      cleaned: false,
    });
  }

  public playWoodHit(camera: THREE.Camera, wx: number, wy: number, wz: number): void {
    if (!this.unlocked || this.disposed) return;
    this.syncListener(camera);
    const sp = this.computeSpatialPropagation(camera, wx, wy, wz);
    const start = this.ctx.currentTime + sp.delay;

    if (!this.voices.reserveSlot('woodHit', sp.gain, start)) return;

    const panner = this.createHrtfPanner(wx, wy, wz, 22, 1200);
    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(1.0, start);
    panner.connect(outGain).connect(this.sfxGain);

    const recorded = this.recordedBuffers.get('woodHit');
    const pitch = 0.9 + Math.random() * 0.22;

    if (recorded) {
      const src = this.ctx.createBufferSource();
      src.buffer = recorded;
      src.playbackRate.value = pitch;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(sp.cutoff, start);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.8 * sp.gain, start);
      src.connect(lp).connect(g).connect(panner);
      const dur = Math.max(0.25, recorded.duration / pitch);
      src.start(start);
      src.stop(start + dur + 0.04);

      this.voices.register({
        category: 'woodHit',
        priority: 4,
        gainWeight: sp.gain,
        startTime: start,
        endTime: start + dur + 0.05,
        outputGain: outGain,
        sources: [src],
        nodes: [src, lp, g, panner, outGain],
        cleaned: false,
      });
      return;
    }

    // Resonant timber hull thud + splintering crackle burst
    const thudOsc = this.ctx.createOscillator();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(145 * pitch, start);
    thudOsc.frequency.exponentialRampToValueAtTime(52, start + 0.18);

    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(0.36 * sp.gain, start);
    thudGain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

    const crackSrc = this.ctx.createBufferSource();
    crackSrc.buffer = this.pinkNoiseBuffer;
    crackSrc.playbackRate.value = pitch * 1.25;

    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(Math.min(1250, sp.cutoff), start);
    crackFilter.Q.value = 1.8;

    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(0.42 * sp.gain, start);
    crackGain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);

    thudOsc.connect(thudGain).connect(panner);
    crackSrc.connect(crackFilter).connect(crackGain).connect(panner);

    thudOsc.start(start);
    thudOsc.stop(start + 0.24);
    crackSrc.start(start);
    crackSrc.stop(start + 0.18);

    this.voices.register({
      category: 'woodHit',
      priority: 4,
      gainWeight: sp.gain,
      startTime: start,
      endTime: start + 0.25,
      outputGain: outGain,
      sources: [thudOsc, crackSrc],
      nodes: [
        thudOsc, thudGain,
        crackSrc, crackFilter, crackGain,
        panner, outGain,
      ],
      cleaned: false,
    });
  }

  public playAnchorChain(dropped: boolean): void {
    if (!this.unlocked || this.disposed) return;
    const now = this.ctx.currentTime;
    if (!this.voices.reserveSlot('anchor', 0.6, now)) return;

    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(1.0, now);
    outGain.connect(this.sfxGain);

    const recorded = this.recordedBuffers.get('anchor');
    if (recorded) {
      const src = this.ctx.createBufferSource();
      src.buffer = recorded;
      src.playbackRate.value = dropped ? 1.05 : 0.88;
      src.connect(outGain);
      const dur = recorded.duration / src.playbackRate.value;
      src.start(now);
      src.stop(now + dur + 0.04);
      this.voices.register({
        category: 'anchor',
        priority: 3,
        gainWeight: 0.6,
        startTime: now,
        endTime: now + dur + 0.05,
        outputGain: outGain,
        sources: [src],
        nodes: [src, outGain],
        cleaned: false,
      });
      return;
    }

    // Metallic chain clinks (bandpassed transient noise + bell-like partial)
    const clinks = dropped ? 5 : 3;
    const interval = dropped ? 0.055 : 0.15;
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [outGain];

    for (let i = 0; i < clinks; i++) {
      const t = now + i * interval;
      const clinkSrc = this.ctx.createBufferSource();
      clinkSrc.buffer = this.pinkNoiseBuffer;
      clinkSrc.playbackRate.value = 1.4 + Math.random() * 0.4;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100 + Math.random() * 750, t);
      bp.Q.value = 4.5;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

      clinkSrc.connect(bp).connect(g).connect(outGain);
      clinkSrc.start(t);
      clinkSrc.stop(t + 0.085);

      sources.push(clinkSrc);
      nodes.push(clinkSrc, bp, g);
    }

    const totalEnd = now + clinks * interval + 0.1;
    this.voices.register({
      category: 'anchor',
      priority: 3,
      gainWeight: 0.6,
      startTime: now,
      endTime: totalEnd,
      outputGain: outGain,
      sources,
      nodes,
      cleaned: false,
    });
  }

  public playThunder(
    distMeters: number,
    wx?: number,
    wz?: number,
    camera?: THREE.Camera
  ): void {
    if (!this.unlocked || this.disposed) return;

    let actualDist = distMeters;
    if (camera && wx !== undefined && wz !== undefined) {
      this.syncListener(camera);
      actualDist = Math.hypot(wx - camera.position.x, wz - camera.position.z);
    }

    const delay = Math.min(MAX_THUNDER_DELAY_SEC, actualDist / SPEED_OF_SOUND);
    const start = this.ctx.currentTime + delay;
    const distGain = THREE.MathUtils.clamp(1 / (1 + actualDist * 0.0014), 0.25, 1.0);

    if (!this.voices.reserveSlot('thunder', distGain, start)) return;

    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(1.0, start);

    const nodes: AudioNode[] = [outGain];
    let destination: AudioNode = outGain;

    if (camera && wx !== undefined && wz !== undefined) {
      const panner = this.createHrtfPanner(wx, 140, wz, 220, 2600);
      panner.connect(outGain);
      nodes.push(panner);
      destination = panner;
    }

    outGain.connect(this.weatherGain);

    const recorded = this.recordedBuffers.get('thunder');
    if (recorded) {
      const src = this.ctx.createBufferSource();
      src.buffer = recorded;
      src.playbackRate.value = 0.92 + Math.random() * 0.16;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.85 * distGain, start);
      src.connect(g).connect(destination);
      const dur = recorded.duration / src.playbackRate.value;
      src.start(start);
      src.stop(start + dur + 0.05);
      nodes.push(src, g);

      this.voices.register({
        category: 'thunder',
        priority: 3,
        gainWeight: distGain,
        startTime: start,
        endTime: start + dur + 0.06,
        outputGain: outGain,
        sources: [src],
        nodes,
        cleaned: false,
      });
      return;
    }

    // Multi-peaked storm thunder rumble (+ sharp crack if strike is nearby)
    const rumbleSrc = this.ctx.createBufferSource();
    rumbleSrc.buffer = this.brownNoiseBuffer;
    rumbleSrc.loop = true;
    rumbleSrc.playbackRate.value = 0.55;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320 * distGain + 80, start);
    lp.frequency.linearRampToValueAtTime(160, start + 0.65);
    lp.frequency.linearRampToValueAtTime(240, start + 1.05);
    lp.frequency.exponentialRampToValueAtTime(65, start + 2.6);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(0.7 * distGain, start + 0.14);
    g.gain.linearRampToValueAtTime(0.45 * distGain, start + 0.75);
    g.gain.linearRampToValueAtTime(0.55 * distGain, start + 1.15);
    g.gain.exponentialRampToValueAtTime(0.001, start + 2.7);

    rumbleSrc.connect(lp).connect(g).connect(destination);
    rumbleSrc.start(start);
    rumbleSrc.stop(start + 2.75);

    const sources: AudioScheduledSourceNode[] = [rumbleSrc];
    nodes.push(rumbleSrc, lp, g);

    if (actualDist < 550) {
      const crackSrc = this.ctx.createBufferSource();
      crackSrc.buffer = this.pinkNoiseBuffer;
      const crackBp = this.ctx.createBiquadFilter();
      crackBp.type = 'bandpass';
      crackBp.frequency.setValueAtTime(920, start);
      crackBp.Q.value = 0.8;
      const crackG = this.ctx.createGain();
      crackG.gain.setValueAtTime(0.4 * distGain, start);
      crackG.gain.exponentialRampToValueAtTime(0.001, start + 0.28);

      crackSrc.connect(crackBp).connect(crackG).connect(destination);
      crackSrc.start(start);
      crackSrc.stop(start + 0.3);
      sources.push(crackSrc);
      nodes.push(crackSrc, crackBp, crackG);
    }

    this.voices.register({
      category: 'thunder',
      priority: 3,
      gainWeight: distGain,
      startTime: start,
      endTime: start + 2.8,
      outputGain: outGain,
      sources,
      nodes,
      cleaned: false,
    });
  }

  private playCreak(): void {
    if (!this.unlocked || this.disposed) return;
    const now = this.ctx.currentTime;
    if (!this.voices.reserveSlot('creak', 0.25, now)) return;

    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(1.0, now);
    outGain.connect(this.oceanGain);

    const recorded = this.recordedBuffers.get('creak');
    if (recorded) {
      const src = this.ctx.createBufferSource();
      src.buffer = recorded;
      src.playbackRate.value = 0.92 + Math.random() * 0.16;
      src.connect(outGain);
      const dur = recorded.duration / src.playbackRate.value;
      src.start(now);
      src.stop(now + dur + 0.04);
      this.voices.register({
        category: 'creak',
        priority: 1,
        gainWeight: 0.25,
        startTime: now,
        endTime: now + dur + 0.05,
        outputGain: outGain,
        sources: [src],
        nodes: [src, outGain],
        cleaned: false,
      });
      return;
    }

    // Filtered wood groan (resonant noise sweep rather than harsh raw oscillator)
    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoiseBuffer;
    src.playbackRate.value = 0.75 + Math.random() * 0.2;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    const baseFreq = 210 + Math.random() * 65;
    bp.frequency.setValueAtTime(baseFreq, now);
    bp.frequency.linearRampToValueAtTime(baseFreq * 1.28, now + 0.28);
    bp.frequency.linearRampToValueAtTime(baseFreq * 0.86, now + 0.62);
    bp.Q.value = 12;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);

    src.connect(bp).connect(gain).connect(outGain);
    src.start(now);
    src.stop(now + 0.68);

    this.voices.register({
      category: 'creak',
      priority: 1,
      gainWeight: 0.25,
      startTime: now,
      endTime: now + 0.7,
      outputGain: outGain,
      sources: [src],
      nodes: [src, bp, gain, outGain],
      cleaned: false,
    });
  }

  public setSubmergedMuffle(active: boolean): void {
    this.submergedMuffle = active;
  }


  public playShipSunk(): void {
    if (!this.unlocked || this.disposed) return;
    const now = this.ctx.currentTime;
    const outGain = this.ctx.createGain();
    outGain.gain.value = 0.75;
    outGain.connect(this.sfxGain);

    // 1. Deep hull snap / water surge (low-passed brown noise)                                                                                                            
    const rumble = this.ctx.createBufferSource();
    rumble.buffer = this.brownNoiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + 1.8);
    const rumbleGain = this.ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(0.9, now + 0.08);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    rumble.connect(lp).connect(rumbleGain).connect(outGain);
    rumble.start(now);
    rumble.stop(now + 2.05);

    // 2. Somber ship's bell toll (two slightly detuned sine partials)                                                                                                     
    const bellA = this.ctx.createOscillator();
    const bellB = this.ctx.createOscillator();
    bellA.type = 'sine';
    bellB.type = 'triangle';
    bellA.frequency.setValueAtTime(196, now + 0.12); // G3                                                                                                                 
    bellB.frequency.setValueAtTime(293.7, now + 0.12); // D4 fifth partial                                                                                                 
    const bellGain = this.ctx.createGain();
    bellGain.gain.setValueAtTime(0.0001, now + 0.12);
    bellGain.gain.linearRampToValueAtTime(0.28, now + 0.14);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.6);
    bellA.connect(bellGain);
    bellB.connect(bellGain);
    bellGain.connect(outGain);
    bellA.start(now + 0.12);
    bellB.start(now + 0.12);
    bellA.stop(now + 2.65);
    bellB.stop(now + 2.65);

    this.voices.register({
      category: 'sunk',
      priority: 5,
      gainWeight: 0.7,
      startTime: now,
      endTime: now + 2.7,
      outputGain: outGain,
      sources: [rumble, bellA, bellB],
      nodes: [rumble, lp, rumbleGain, bellA, bellB, bellGain, outGain],
      cleaned: false,
    });
  }

  public playRespawnHorn(): void {
    if (!this.unlocked || this.disposed) return;
    const now = this.ctx.currentTime;
    const outGain = this.ctx.createGain();
    outGain.gain.value = 0.45;
    outGain.connect(this.sfxGain);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, now);
    lp.frequency.linearRampToValueAtTime(920, now + 0.45);
    lp.frequency.exponentialRampToValueAtTime(360, now + 1.6);
    lp.connect(outGain);

    // Warm fifth brass swell (D3 + A3)                                                                                                                                    
    const oscA = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.setValueAtTime(146.83, now);
    oscB.frequency.setValueAtTime(220.0, now);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.45, now + 0.28);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.65);

    oscA.connect(env);
    oscB.connect(env);
    env.connect(lp);
    oscA.start(now);
    oscB.start(now);
    oscA.stop(now + 1.7);
    oscB.stop(now + 1.7);

    this.voices.register({
      category: 'respawn',
      priority: 5,
      gainWeight: 0.5,
      startTime: now,
      endTime: now + 1.75,
      outputGain: outGain,
      sources: [oscA, oscB],
      nodes: [oscA, oscB, env, lp, outGain],
      cleaned: false,
    });
  }

  public update(
    dt: number,
    windStrength: number,
    shipSpeed: number,
    rollVel: number,
    stormIntensity: number,
    inCombat: boolean,
    rainIntensity = 0,
    camera?: THREE.Camera
  ): void {
    if (this.disposed) return;

    if (camera) {
      this.syncListener(camera);
    }

    if (!this.unlocked) return;
    const now = this.ctx.currentTime;
    this.voices.prune(now);

    if (this.oceanBedGain && this.oceanFilter) {
      const surfLevel = THREE.MathUtils.clamp(
        0.16 + shipSpeed * 0.015 + stormIntensity * 0.25,
        0.12,
        0.65
      );
      this.oceanBedGain.gain.setTargetAtTime(surfLevel, now, 0.2);
      this.oceanFilter.frequency.setTargetAtTime(
        this.submergedMuffle ? 140 : 340 + shipSpeed * 28 + stormIntensity * 450,
        now,
        0.35
      );
    }

    if (this.windBedGain && this.windFilter) {
      const windLevel =
        THREE.MathUtils.clamp(
          0.05 + (windStrength - 0.5) * 0.16 + stormIntensity * 0.2,
          0.04,
          0.5
        ) * (this.submergedMuffle ? 0.25 : 1.0);
      this.windBedGain.gain.setTargetAtTime(windLevel, now, 0.2);
      this.windFilter.frequency.setTargetAtTime(
        260 + windStrength * 180 + stormIntensity * 220,
        now,
        0.2
      );
    }

    if (this.rainBedGain && this.rainFilter) {
      const rainLevel =
        THREE.MathUtils.clamp(rainIntensity * 0.42, 0, 0.48) *
        (this.submergedMuffle ? 0.25 : 1.0);
      this.rainBedGain.gain.setTargetAtTime(rainLevel, now, 0.25);
      this.rainFilter.frequency.setTargetAtTime(
        1400 + windStrength * 450 + rainIntensity * 400,
        now,
        0.25
      );
    }

    this.creakCooldown = Math.max(0, this.creakCooldown - dt);
    if (Math.abs(rollVel) > 0.2 && this.creakCooldown <= 0) {
      this.playCreak();
      this.creakCooldown = 1.8 + Math.random() * 1.4;
    }

    const intense = inCombat || stormIntensity > 0.55;
    this.music?.update(dt, intense);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    window.removeEventListener('pointerdown', this.unlock);
    window.removeEventListener('keydown', this.unlock);

    this.stopAmbientBeds();
    this.voices.disposeAll();
    this.music?.dispose();
    this.music = null;

    this.oceanGain.disconnect();
    this.weatherGain.disconnect();
    this.sfxGain.disconnect();
    this.musicGain.disconnect();
    this.masterCompressor.disconnect();
    this.masterGain.disconnect();

    this.listener.parent?.remove(this.listener);
  }
}
