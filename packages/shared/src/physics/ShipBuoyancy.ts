import type { ShipSpec } from '../constants/ShipSpecs';
import type { ShipSimState } from '../entities/ShipPhysics';
import {
    compute4PointBuoyancy,
    createBuoyancyPose,
    DEFAULT_WAVES,
    type BuoyancyPose,
    type WaveDefinition,
} from '../math/WaveSystem';
import type { WindState } from '../math/WindSystem';

export interface ShipBuoyancyState {
    pose: BuoyancyPose;
    y: number;
    vy: number;
    pitch: number;
    pitchVel: number;
    roll: number;
    rollVel: number;
    initialized: boolean;
}

export function createShipBuoyancyState(): ShipBuoyancyState {
    return {
        pose: createBuoyancyPose(),
        y: 0,
        vy: 0,
        pitch: 0,
        pitchVel: 0,
        roll: 0,
        rollVel: 0,
        initialized: false,
    };
}

/**
 * Pure simulation 4-point hull buoyancy solver with per-ship-class spring/damping
 * and crosswind sail heel. Runs at fixed timestep on both server and client.
 */
export function stepShipBuoyancy(
    buoyancy: ShipBuoyancyState,
    ship: ShipSimState,
    spec: ShipSpec,
    wind: WindState,
    time: number,
    waveScale: number,
    dt: number,
    waves: readonly WaveDefinition[] = DEFAULT_WAVES,
    extraDraftMeters = 0
): void {
    // 1. Sample 4 hull waterline corners (bow, stern, port, starboard)
    const hullHalfLen = spec.halfLength * 0.88;
    const hullHalfWidth = spec.halfWidth * 0.92;
    const baseDraft = 0.08 + extraDraftMeters;

    compute4PointBuoyancy(
        ship.x,
        ship.z,
        ship.yaw,
        hullHalfLen,
        hullHalfWidth,
        baseDraft,
        time,
        waveScale,
        buoyancy.pose,
        waves
    );

    // 2. Crosswind sail heel (ships lean away from strong beam winds)
    const rightX = Math.cos(ship.yaw);
    const rightZ = -Math.sin(ship.yaw);
    const crosswind = wind.dirX * rightX + wind.dirZ * rightZ;
    const sailAreaFactor = ship.anchorDropped ? 0.1 : 0.25 + ship.sailLevel * 0.75;
    const stabilityScale = 18_000 / spec.baseMassKg; // Sloop heels more than heavy Galleon
    const windHeel = -crosswind * wind.strength * sailAreaFactor * 0.055 * (0.45 + 0.55 * stabilityScale);

    const targetY = buoyancy.pose.y;
    const targetPitch = Math.max(-0.28, Math.min(0.28, buoyancy.pose.pitch * (0.72 + 0.28 * stabilityScale)));
    const targetRoll = Math.max(-0.32, Math.min(0.32, buoyancy.pose.roll * (0.72 + 0.28 * stabilityScale) + windHeel));

    if (!buoyancy.initialized) {
        buoyancy.y = targetY;
        buoyancy.pitch = targetPitch;
        buoyancy.roll = targetRoll;
        buoyancy.vy = 0;
        buoyancy.pitchVel = 0;
        buoyancy.rollVel = 0;
        buoyancy.initialized = true;
        return;
    }

    // 3. Critically-damped style spring integration scaled by ship inertia
    // Heavy Galleon (~95t) responds slower and steadier than light Sloop (~18t)
    const massFactor = Math.pow(18_000 / spec.baseMassKg, 0.28);
    const heaveStiffness = 22.0 * massFactor;
    const heaveDamping = 7.4 * Math.sqrt(massFactor);
    const rotStiffness = 18.0 * massFactor;
    const rotDamping = 6.8 * Math.sqrt(massFactor);

    const ay = (targetY - buoyancy.y) * heaveStiffness - buoyancy.vy * heaveDamping;
    buoyancy.vy += ay * dt;
    buoyancy.y += buoyancy.vy * dt;

    const aPitch = (targetPitch - buoyancy.pitch) * rotStiffness - buoyancy.pitchVel * rotDamping;
    buoyancy.pitchVel += aPitch * dt;
    buoyancy.pitch += buoyancy.pitchVel * dt;

    const aRoll = (targetRoll - buoyancy.roll) * rotStiffness - buoyancy.rollVel * rotDamping;
    buoyancy.rollVel += aRoll * dt;
    buoyancy.roll += buoyancy.rollVel * dt;
}
