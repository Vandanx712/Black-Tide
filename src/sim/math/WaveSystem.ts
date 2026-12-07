export interface WaveDefinition {
    dirX: number
    dirZ: number
    steepness: number
    wavelength: number
}

export interface WaveSample {
    dx: number
    y: number
    dz: number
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


const GRAVITY = 9.81
const TWO_PI = Math.PI * 2

// export const DEFAULT_WAVES: readonly WaveDefinition[] = [
//     { dirX: 0.8944, dirZ: 0.4472, steepness: 0.25, wavelength: 34 },
//     { dirX: 0.3162, dirZ: 0.9487, steepness: 0.18, wavelength: 19 },
//     { dirX: -0.6, dirZ: 0.8, steepness: 0.12, wavelength: 10 }
// ]

// export const DEFAULT_WAVES: readonly WaveDefinition[] = [
    // 1. Primary groundswell (carries most of the ocean's energy)
//     { dirX: 0.8944, dirZ: 0.4472, steepness: 0.28, wavelength: 43 },
//     // 2. Secondary swell (~18° off the main wind direction)
//     { dirX: 0.7071, dirZ: 0.7071, steepness: 0.22, wavelength: 23 },
//     // 3. Wind-driven mid-chop (~15° the other way)
//     { dirX: 0.9701, dirZ: 0.2425, steepness: 0.16, wavelength: 11 },
//     // 4. Short surface detail wave (breaks up smooth geometry)
//     { dirX: 0.5145, dirZ: 0.8575, steepness: 0.10, wavelength: 4.7 },
// ];

export const DEFAULT_WAVES: readonly WaveDefinition[] = [
    { dirX: 0.8944, dirZ: 0.4472, steepness: 0.28, wavelength: 43 },
    { dirX: 0.7071, dirZ: 0.7071, steepness: 0.20, wavelength: 23 },
    { dirX: 0.9701, dirZ: 0.2425, steepness: 0.14, wavelength: 11 },
];



export function evaluateGerstnerAtRest(
    x0: number,
    z0: number,
    time: number,
    waves: readonly WaveDefinition[],
    amplitudeScale: number,
    out: WaveSample
): WaveSample {
    let dx = 0
    let y = 0
    let dz = 0

    for (let i = 0; i < waves.length; i++) {
        const w = waves[i]
        const k = TWO_PI / w.wavelength
        const c = Math.sqrt(GRAVITY / k)
        const phase = k * (w.dirX * x0 + w.dirZ * z0 - c * time)

        const steepness = w.steepness * amplitudeScale
        const amplitude = steepness / k

        const cosP = Math.cos(phase)
        const sinP = Math.sin(phase)

        dx += w.dirX * (amplitude * cosP)
        y += amplitude * sinP
        dz += w.dirZ * (amplitude * cosP)
    }

    out.dx = dx
    out.y = y
    out.dz = dz
    return out
}

const ScratchSample: WaveSample = { dx: 0, y: 0, dz: 0 }

export function getWaveHeightAt(
    worldX: number,
    worldZ: number,
    time: number,
    waves: readonly WaveDefinition[] = DEFAULT_WAVES,
    amplitudeScale = 1.0
): number {
    // Pass 1: estimate horizontal shift using world coords as initial rest guess
    evaluateGerstnerAtRest(worldX, worldZ, time, waves, amplitudeScale, ScratchSample)

    // Pass 2: shift back to approximate rest coordinate (x0, z0)
    const estX0 = worldX - ScratchSample.dx
    const estZ0 = worldZ - ScratchSample.dz
    evaluateGerstnerAtRest(estX0, estZ0, time, waves, amplitudeScale, ScratchSample)

    // Pass 3: one more refinement for crisp accuracy on steep swells
    const refinedX0 = worldX - ScratchSample.dx;
    const refinedZ0 = worldZ - ScratchSample.dz;
    evaluateGerstnerAtRest(refinedX0, refinedZ0, time, waves, amplitudeScale, ScratchSample);

    return ScratchSample.y;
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
    out: BuoyancyPose
): BuoyancyPose {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    // Rotate local XZ offsets by ship yaw:                                                                                                                                
    // x' = lx*cos(yaw) + lz*sin(yaw), z' = -lx*sin(yaw) + lz*cos(yaw)                                                                                                     
    out.bowX = shipX + (-halfLength) * sinY;
    out.bowZ = shipZ + (-halfLength) * cosY;
    out.bowY = getWaveHeightAt(out.bowX, out.bowZ, time, DEFAULT_WAVES, amplitudeScale);

    out.sternX = shipX + halfLength * sinY;
    out.sternZ = shipZ + halfLength * cosY;
    out.sternY = getWaveHeightAt(out.sternX, out.sternZ, time, DEFAULT_WAVES, amplitudeScale);

    out.portX = shipX + (-halfWidth) * cosY;
    out.portZ = shipZ - (-halfWidth) * sinY;
    out.portY = getWaveHeightAt(out.portX, out.portZ, time, DEFAULT_WAVES, amplitudeScale);

    out.starboardX = shipX + halfWidth * cosY;
    out.starboardZ = shipZ - halfWidth * sinY;
    out.starboardY = getWaveHeightAt(out.starboardX, out.starboardZ, time, DEFAULT_WAVES, amplitudeScale);

    out.y = (out.bowY + out.sternY + out.portY + out.starboardY) * 0.25 - draftOffset;
    out.pitch = Math.atan2(out.bowY - out.sternY, halfLength * 2);
    out.roll = Math.atan2(out.starboardY - out.portY, halfWidth * 2);

    return out;
}