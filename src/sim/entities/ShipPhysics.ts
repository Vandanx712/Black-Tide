import type { ArchipelagoWorld } from "../world/ArchipelagoGen";
import { SHIP_SPECS, type ShipClassId, type ShipSpec } from "../constants/ShipSpecs";
import { getPointOfSailFactor, type WindState } from "../math/WindSystem";

export type SailLevel = 0 | 0.5 | 1

export interface ShipInput {
    steer: number
}

export interface ShipSimState {
    shipClass: ShipClassId;
    x: number;
    z: number;
    yaw: number;
    vx: number;
    vz: number;
    angularVel: number;

    sailLevel: SailLevel;
    rudderAngle: number;       // smoothed visual rudder (-1..+1)                                                                                                            

    anchorDropped: boolean;
    anchorRaising: boolean;
    anchorRaiseProgress: number; // 0..1 over 2.5s

    // Telemetry & F3 Debug Force Outputs (zero-alloc)                                                                                                                       
    forwardSpeed: number;
    lateralSpeed: number;
    pointOfSailFactor: number;
    turnHeel: number;          // visual roll lean during turns                                                                                                              
    keelForceX: number;        // lateral keel resistance vector for F3 red arrow                                                                                            
    keelForceZ: number;

    waterDepth: number;
    groundingFactor: number
}

const ANCHOR_RAISE_DURATION = 2.5;

export function createShipSimState(shipClass: ShipClassId = 'sloop'): ShipSimState {
    return {
        shipClass,
        x: 0,
        z: 0,
        yaw: 0,
        vx: 0,
        vz: 0,
        angularVel: 0,
        sailLevel: 0.5,
        rudderAngle: 0,
        anchorDropped: false,
        anchorRaising: false,
        anchorRaiseProgress: 0,
        forwardSpeed: 0,
        lateralSpeed: 0,
        pointOfSailFactor: 1,
        turnHeel: 0,
        keelForceX: 0,
        keelForceZ: 0,
        waterDepth: 14,
        groundingFactor: 0
    };
}

export function stepSailLevel(state: ShipSimState, deltaSteps: 1 | -1): void {
    const levels: readonly SailLevel[] = [0, 0.5, 1];
    const idx = levels.indexOf(state.sailLevel);
    const next = Math.max(0, Math.min(2, idx + deltaSteps));
    state.sailLevel = levels[next];
}

export function toggleAnchor(state: ShipSimState): void {
    if (!state.anchorDropped) {
        // Quick-drop immediately!                                                                                                                                             
        state.anchorDropped = true;
        state.anchorRaising = false;
        state.anchorRaiseProgress = 0;
    } else if (!state.anchorRaising) {
        // Start 2.5s winch raise
        state.anchorRaising = true;
        state.anchorRaiseProgress = 0;
    }
}

export function stepShipPhysics(
    state: ShipSimState,
    input: ShipInput,
    wind: WindState,
    dt: number,
    extraMassKg = 0,
    sailHpRatio=1,
    world?: ArchipelagoWorld
): void {
    const spec: ShipSpec = SHIP_SPECS[state.shipClass];
    const totalMass = spec.baseMassKg + extraMassKg;

    // 1. Anchor winch raise timer                                                                                                                                           
    if (state.anchorDropped && state.anchorRaising) {
        state.anchorRaiseProgress += dt / ANCHOR_RAISE_DURATION;
        if (state.anchorRaiseProgress >= 1) {
            state.anchorDropped = false;
            state.anchorRaising = false;
            state.anchorRaiseProgress = 0;
        }
    }

    // 2. Ship local basis (-Z is Bow at yaw = 0, +X is Starboard)                                                                                                           
    const fwdX = -Math.sin(state.yaw);
    const fwdZ = -Math.cos(state.yaw);
    const rightX = Math.cos(state.yaw);
    const rightZ = -Math.sin(state.yaw);

    // 3. Project world velocity onto Forward & Lateral keel axes                                                                                                            
    let vFwd = state.vx * fwdX + state.vz * fwdZ;
    const vLat = state.vx * rightX + state.vz * rightZ;

    // 4. Wind & Sail thrust along Forward axis                                                                                                                              
    const posFactor = getPointOfSailFactor(state.yaw, wind, spec);
    state.pointOfSailFactor = posFactor;

    const sailActive = state.anchorDropped ? 0 : state.sailLevel;
    const sailHealthScale = 0.25 + 0.75 * sailHpRatio;
    const thrustAccel = (spec.maxSailForce * sailActive * sailHealthScale * posFactor * wind.strength) / totalMass;

    // Quadratic forward water drag (naturally caps top speed ~16/14/11.5 m/s)                                                                                               
    const anchorMul = state.anchorDropped ? spec.anchorDragMultiplier : 1.0;
    const fwdDragAccel =
        (0.15 * spec.forwardDrag * anchorMul) * vFwd +
        (0.012 * spec.forwardDrag * anchorMul) * vFwd * Math.abs(vFwd);

    vFwd += (thrustAccel - fwdDragAccel) * dt;

    // 5. Anisotropic Lateral Keel Drag (exponential decay prevents overshoot)                                                                                               
    const latDecay = Math.exp(-spec.lateralDrag * 0.45 * dt);
    const nextVLat = vLat * latDecay;
    const deltaVLatPerSec = (nextVLat - vLat) / dt;

    // Store keel force direction for F3 red debug arrow                                                                                                                     
    state.keelForceX = rightX * deltaVLatPerSec;
    state.keelForceZ = rightZ * deltaVLatPerSec;

    // Reconstruct world velocity                                                                                                                                            
    state.vx = fwdX * vFwd + rightX * nextVLat;
    state.vz = fwdZ * vFwd + rightZ * nextVLat;
    state.forwardSpeed = vFwd;
    state.lateralSpeed = nextVLat;

    // 6. Smooth rudder + Speed-scaled steering + Clubhaul anchor turn boost                                                                                                 
    const rudderBlend = 1 - Math.exp(-7.0 * dt);
    state.rudderAngle += (input.steer - state.rudderAngle) * rudderBlend;

    const flowFactor = Math.min(1.0, Math.max(0.18, Math.abs(vFwd) / 6.0));
    const clubhaulBoost = state.anchorDropped && Math.abs(vFwd) > 2.5 ? 1.75 : 1.0;
    const yawTorque = state.rudderAngle * spec.rudderTorque * flowFactor * clubhaulBoost;

    state.angularVel += (yawTorque - spec.angularDrag * 0.65 * state.angularVel) * dt;
    state.yaw += state.angularVel * dt;

    // Integrate world position                                                                                                                                              
    state.x += state.vx * dt;
    state.z += state.vz * dt;

    if (world) {
        const bowX = state.x + fwdX * spec.halfLength;
        const bowZ = state.z + fwdZ * spec.halfLength;
        const centerDepth = world.getWaterDepthAt(state.x, state.z);
        const bowDepth = world.getWaterDepthAt(bowX, bowZ);
        const minDepth = Math.min(centerDepth, bowDepth);
        state.waterDepth = minDepth;

        if (minDepth < spec.draftMeters) {
            const scrape = Math.min(1, (spec.draftMeters - minDepth) / spec.draftMeters);
            state.groundingFactor = scrape;
            // Shallow keel friction slows the ship down
            const drag = Math.exp(-scrape * 4.5 * dt);
            state.vx *= drag;
            state.vz *= drag;
        } else {
            state.groundingFactor = 0;
        }

        // Hard land/beach bounce: push ship back down-slope if bow hits shore (depth < 0.6m)
        if (bowDepth < 0.6 || centerDepth < 0.6) {
            const probeX = bowDepth < centerDepth ? bowX : state.x;
            const probeZ = bowDepth < centerDepth ? bowZ : state.z;
            const eps = 2.0;
            const gradX = world.getSeabedHeightAt(probeX + eps, probeZ) - world.getSeabedHeightAt(probeX - eps, probeZ);
            const gradZ = world.getSeabedHeightAt(probeX, probeZ + eps) - world.getSeabedHeightAt(probeX, probeZ - eps);
            const len = Math.hypot(gradX, gradZ) || 1;
            // Push opposite uphill gradient (out toward deeper water)
            const nx = -gradX / len;
            const nz = -gradZ / len;
            const push = Math.max(0.5, (0.6 - Math.min(bowDepth, centerDepth)) * 2.5);
            state.x += nx * push * dt * 10;
            state.z += nz * push * dt * 10;
            // Cancel velocity heading into shore
            const vn = state.vx * nx + state.vz * nz;
            if (vn < 0) {
                state.vx -= nx * vn * 1.3;
                state.vz -= nz * vn * 1.3;
            }
        }
    }

    // Subtle banking heel during high-speed turns                                                                                                                           
    const speedRatio = Math.min(1, Math.abs(vFwd) / 10);
    state.turnHeel = -state.angularVel * speedRatio * 0.14;
}     