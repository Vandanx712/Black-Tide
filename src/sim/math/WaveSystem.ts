export interface WaveDefinition {
    dirX: number;
    dirZ: number;
    steepness: number;
    wavelength: number;
    speedScale: number;
}

export interface WaveSample {
    dx: number;
    y: number;
    dz: number;
    normalX: number;
    normalY: number;
    normalZ: number;
}

export interface BuoyancyPose {
    y: number;
    pitch: number;
    roll: number;
    bowX: number; bowY: number; bowZ: number;
    sternX: number; sternY: number; sternZ: number;
    portX: number; portY: number; portZ: number;
    starboardX: number; starboardY: number; starboardZ: number;
}

const GRAVITY = 9.81;
const TWO_PI = Math.PI * 2;
const MAX_WAVE_STEEPNESS = 0.34;

// 3 synchronized Gerstner layers (Large swell, Secondary swell, Wind-driven chop).
// Layer 4 (Fine surface ripples) runs in the GPU fragment shader for crisp visual detail.
export const DEFAULT_WAVES: readonly WaveDefinition[] = [
    { dirX: 0.8944, dirZ: 0.4472, steepness: 0.24, wavelength: 46, speedScale: 1.0 },
    { dirX: 0.7071, dirZ: 0.7071, steepness: 0.17, wavelength: 24, speedScale: 1.0 },
    { dirX: 0.9701, dirZ: 0.2425, steepness: 0.12, wavelength: 11.5, speedScale: 1.12 },
];

export function createWaveSet(): WaveDefinition[] {
    return [
        { dirX: DEFAULT_WAVES[0].dirX, dirZ: DEFAULT_WAVES[0].dirZ, steepness: 0.24, wavelength: 46, speedScale: 1.0 },
        { dirX: DEFAULT_WAVES[1].dirX, dirZ: DEFAULT_WAVES[1].dirZ, steepness: 0.17, wavelength: 24, speedScale: 1.0 },
        { dirX: DEFAULT_WAVES[2].dirX, dirZ: DEFAULT_WAVES[2].dirZ, steepness: 0.12, wavelength: 11.5, speedScale: 1.12 },
    ];
}

/**
 * Updates wave directions, steepness, and chop speed from wind & weather state.
 * Shared identically by CPU OceanSimulation/ShipBuoyancy and GPU OceanMesh uniforms.
 */
export function updateWaveDefinitions(
    outWaves: WaveDefinition[],
    windAngleRad: number,
    windStrength: number,
    stormIntensity: number
): void {
    // 1. Large ocean swell (aligned near prevailing wind)
    const a0 = windAngleRad + 0.12;
    outWaves[0].dirX = -Math.sin(a0);
    outWaves[0].dirZ = -Math.cos(a0);
    outWaves[0].wavelength = 46;
    outWaves[0].steepness = 0.22 + stormIntensity * 0.08;
    outWaves[0].speedScale = 0.95 + windStrength * 0.08;

    // 2. Secondary cross-swell (~33 deg off primary)
    const a1 = windAngleRad - 0.56;
    outWaves[1].dirX = -Math.sin(a1);
    outWaves[1].dirZ = -Math.cos(a1);
    outWaves[1].wavelength = 24;
    outWaves[1].steepness = 0.15 + stormIntensity * 0.06;
    outWaves[1].speedScale = 1.0 + windStrength * 0.08;

    // 3. Wind-driven chop (shorter, faster, grows aggressively with wind & storm)
    const a2 = windAngleRad + 0.34;
    outWaves[2].dirX = -Math.sin(a2);
    outWaves[2].dirZ = -Math.cos(a2);
    outWaves[2].wavelength = 11.5;
    outWaves[2].steepness = 0.10 * (0.65 + windStrength * 0.38 + stormIntensity * 0.4);
    outWaves[2].speedScale = 1.05 + windStrength * 0.16;
}

export function evaluateGerstnerAtRest(
    x0: number,
    z0: number,
    time: number,
    waves: readonly WaveDefinition[],
    amplitudeScale: number,
    out: WaveSample
): WaveSample {
    let dx = 0;
    let y = 0;
    let dz = 0;
    let nx = 0;
    let ny = 1;
    let nz = 0;

    for (let i = 0; i < waves.length; i++) {
        const w = waves[i];
        const k = TWO_PI / w.wavelength;
        const c = Math.sqrt(GRAVITY / k) * w.speedScale;
        const phase = k * (w.dirX * x0 + w.dirZ * z0 - c * time);

        const steepness = Math.min(MAX_WAVE_STEEPNESS, w.steepness * amplitudeScale);
        const amplitude = steepness / k;

        const cosP = Math.cos(phase);
        const sinP = Math.sin(phase);

        dx += w.dirX * (amplitude * cosP);
        y += amplitude * sinP;
        dz += w.dirZ * (amplitude * cosP);

        nx -= w.dirX * (steepness * cosP);
        ny -= steepness * sinP;
        nz -= w.dirZ * (steepness * cosP);
    }

    const nLen = Math.hypot(nx, ny, nz) || 1;
    out.dx = dx;
    out.y = y;
    out.dz = dz;
    out.normalX = nx / nLen;
    out.normalY = ny / nLen;
    out.normalZ = nz / nLen;
    return out;
}

const ScratchSample: WaveSample = { dx: 0, y: 0, dz: 0, normalX: 0, normalY: 1, normalZ: 0 };

export function evaluateGerstnerAtWorld(
    worldX: number,
    worldZ: number,
    time: number,
    waves: readonly WaveDefinition[] = DEFAULT_WAVES,
    amplitudeScale = 1.0,
    out: WaveSample = ScratchSample
): WaveSample {
    // 3 fixed-point inversion passes match GPU vertex displacement at world (x, z)
    evaluateGerstnerAtRest(worldX, worldZ, time, waves, amplitudeScale, out);

    const estX0 = worldX - out.dx;
    const estZ0 = worldZ - out.dz;
    evaluateGerstnerAtRest(estX0, estZ0, time, waves, amplitudeScale, out);

    const refinedX0 = worldX - out.dx;
    const refinedZ0 = worldZ - out.dz;
    evaluateGerstnerAtRest(refinedX0, refinedZ0, time, waves, amplitudeScale, out);

    return out;
}

export function getWaveHeightAt(
    worldX: number,
    worldZ: number,
    time: number,
    waves: readonly WaveDefinition[] = DEFAULT_WAVES,
    amplitudeScale = 1.0
): number {
    return evaluateGerstnerAtWorld(worldX, worldZ, time, waves, amplitudeScale, ScratchSample).y;
}

export function createBuoyancyPose(): BuoyancyPose {
    return {
        y: 0, pitch: 0, roll: 0,
        bowX: 0, bowY: 0, bowZ: 0,
        sternX: 0, sternY: 0, sternZ: 0,
        portX: 0, portY: 0, portZ: 0,
        starboardX: 0, starboardY: 0, starboardZ: 0,
    };
}

export function compute4PointBuoyancy(
    shipX: number,
    shipZ: number,
    yaw: number,
    halfLength: number,
    halfWidth: number,
    draftOffset: number,
    time: number,
    amplitudeScale: number,
    out: BuoyancyPose,
    waves: readonly WaveDefinition[] = DEFAULT_WAVES
): BuoyancyPose {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    out.bowX = shipX + (-halfLength) * sinY;
    out.bowZ = shipZ + (-halfLength) * cosY;
    out.bowY = getWaveHeightAt(out.bowX, out.bowZ, time, waves, amplitudeScale);

    out.sternX = shipX + halfLength * sinY;
    out.sternZ = shipZ + halfLength * cosY;
    out.sternY = getWaveHeightAt(out.sternX, out.sternZ, time, waves, amplitudeScale);

    out.portX = shipX + (-halfWidth) * cosY;
    out.portZ = shipZ - (-halfWidth) * sinY;
    out.portY = getWaveHeightAt(out.portX, out.portZ, time, waves, amplitudeScale);

    out.starboardX = shipX + halfWidth * cosY;
    out.starboardZ = shipZ - halfWidth * sinY;
    out.starboardY = getWaveHeightAt(out.starboardX, out.starboardZ, time, waves, amplitudeScale);

    out.y = (out.bowY + out.sternY + out.portY + out.starboardY) * 0.25 - draftOffset;
    out.pitch = Math.atan2(out.bowY - out.sternY, halfLength * 2);
    out.roll = Math.atan2(out.starboardY - out.portY, halfWidth * 2);

    return out;
}
