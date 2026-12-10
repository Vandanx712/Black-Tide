import {
    createWaveSet,
    evaluateGerstnerAtWorld,
    updateWaveDefinitions,
    type WaveDefinition,
    type WaveSample,
} from '../../../sim/math/WaveSystem';
import type { EnvironmentSimulationState } from '../../../sim/world/EnvironmentState';
import type { WindState } from '../../../sim/math/WindSystem';

export interface OceanNormal {
    x: number;
    y: number;
    z: number;
}

/**
 * Pure CPU/Server Ocean Wave Sampler synchronized with OceanMesh's GLSL Gerstner shader.
 * Evaluates identical wave layers from wind & weather parameters without any GPU/DOM dependency.
 */
export class OceanSimulation {
    public readonly waves: WaveDefinition[] = createWaveSet();
    public waveScale = 0.45;
    public windAngleRad = Math.PI * 0.25;
    public windStrength = 1.0;
    public stormIntensity = 0.08;

    private readonly scratchSample: WaveSample = {
        dx: 0,
        y: 0,
        dz: 0,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
    };

    public syncParameters(
        windAngleRad: number,
        windStrength: number,
        waveScale: number,
        stormIntensity: number
    ): void {
        this.windAngleRad = windAngleRad;
        this.windStrength = windStrength;
        this.waveScale = waveScale;
        this.stormIntensity = stormIntensity;
        updateWaveDefinitions(this.waves, windAngleRad, windStrength, stormIntensity);
    }

    public syncFromEnvironment(env: EnvironmentSimulationState, wind: WindState): void {
        this.syncParameters(wind.angleRad, wind.strength, env.waveScale, env.stormIntensity);
    }

    public getWaveHeightAt(worldX: number, worldZ: number, time: number): number {
        return evaluateGerstnerAtWorld(
            worldX,
            worldZ,
            time,
            this.waves,
            this.waveScale,
            this.scratchSample
        ).y;
    }

    public getWaveNormalAt(
        worldX: number,
        worldZ: number,
        time: number,
        out: OceanNormal
    ): OceanNormal {
        evaluateGerstnerAtWorld(
            worldX,
            worldZ,
            time,
            this.waves,
            this.waveScale,
            this.scratchSample
        );
        out.x = this.scratchSample.normalX;
        out.y = this.scratchSample.normalY;
        out.z = this.scratchSample.normalZ;
        return out;
    }
}
