import { AMMO_SPECS, type AmmoType } from '../constants/AmmoSpecs';
import { SHIP_SPECS, type ShipClassId } from '../constants/ShipSpecs';
import type { ShipSimState } from '../entities/ShipPhysics';

export type Broadside = -1 | 1; // -1 = Port (-X), +1 = Starboard (+X)
export type PoolOverflowPolicy = 'evict-oldest' | 'reject';
export type HitRegion = 'hull' | 'sail';

export interface ShipCombatState {
    id: string;
    hullHp: number;
    sailHp: number;
    floodWaterKg: number;
    leakRateKgPerSec: number;
    portCooldown: number;
    starboardCooldown: number;
    grapeshotSlowTimer: number;
    repairCooldown: number;
    timber: number;
    selectedAmmo: AmmoType;
    recoilRollOffset: number;
    recoilRollVel: number;
    sunk: boolean;
    sinkProgress: number;
    spawnProtectionSec: number
}

export interface ProjectileSim {
    active: boolean;
    ownerId: string;
    ammoType: AmmoType;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    age: number;
}

export interface ProjectilePool {
    readonly items: ProjectileSim[];
    readonly freeIndices: Int16Array;
    freeTop: number;
    activeCount: number;
    peakActiveCount: number;
    evictedCount: number;
    rejectedCount: number;
    overflowPolicy: PoolOverflowPolicy;
}

export interface PoolMetrics {
    capacity: number;
    activeCount: number;
    utilization: number;
    peakActiveCount: number;
    evictedCount: number;
    rejectedCount: number;
}

export interface CombatEventCallbacks {
    onMuzzleFire?: (x: number, y: number, z: number, dirX: number, dirZ: number) => void;
    onWaterSplash?: (x: number, z: number) => void;
    onHullHit?: (
        x: number,
        y: number,
        z: number,
        ammo: AmmoType,
        region: HitRegion,
        targetId?: string,
        attackerId?: string
    ) => void;
}

export const GRAVITY = 9.81;
export const MAX_PROJECTILES = 128;
export const COMBAT_FIXED_DT = 1 / 60;
const BASE_CANNON_ELEVATION = 0.19;

export function createShipCombatState(id: string, shipClass: ShipClassId): ShipCombatState {
    const spec = SHIP_SPECS[shipClass];
    return {
        id,
        hullHp: spec.maxHullHp,
        sailHp: spec.maxSailHp,
        floodWaterKg: 0,
        leakRateKgPerSec: 0,
        portCooldown: 0,
        starboardCooldown: 0,
        grapeshotSlowTimer: 0,
        repairCooldown: 0,
        timber: 6,
        selectedAmmo: 'roundshot',
        recoilRollOffset: 0,
        recoilRollVel: 0,
        sunk: false,
        sinkProgress: 0,
        spawnProtectionSec: 0
    };
}

export function createProjectilePool(
    capacity = MAX_PROJECTILES,
    overflowPolicy: PoolOverflowPolicy = 'evict-oldest'
): ProjectilePool {
    const items: ProjectileSim[] = [];
    const freeIndices = new Int16Array(capacity);

    for (let i = 0; i < capacity; i++) {
        items.push({
            active: false,
            ownerId: '',
            ammoType: 'roundshot',
            x: 0, y: 0, z: 0,
            vx: 0, vy: 0, vz: 0,
            age: 0,
        });
        // Push in reverse so index 0 pops first 
        freeIndices[i] = capacity - 1 - i;
    }

    return {
        items,
        freeIndices,
        freeTop: capacity,
        activeCount: 0,
        peakActiveCount: 0,
        evictedCount: 0,
        rejectedCount: 0,
        overflowPolicy,
    };
}

function acquireProjectile(pool: ProjectilePool): ProjectileSim | null {
    if (pool.freeTop > 0) {
        pool.freeTop--;
        const idx = pool.freeIndices[pool.freeTop];
        const slot = pool.items[idx];
        slot.active = true;
        pool.activeCount++;
        if (pool.activeCount > pool.peakActiveCount) {
            pool.peakActiveCount = pool.activeCount;
        }
        return slot;
    }

    if (pool.overflowPolicy === 'reject') {
        pool.rejectedCount++;
        return null;
    }

    // 'evict-oldest': recycle oldest active projectile so broadsides never silently fail
    let oldestIdx = 0;
    let maxAge = -1;
    for (let i = 0; i < pool.items.length; i++) {
        if (pool.items[i].active && pool.items[i].age > maxAge) {
            maxAge = pool.items[i].age;
            oldestIdx = i;
        }
    }
    pool.evictedCount++;
    return pool.items[oldestIdx];
}

function releaseProjectile(pool: ProjectilePool, index: number): void {
    const slot = pool.items[index];
    if (!slot.active) return;
    slot.active = false;
    pool.activeCount--;
    pool.freeIndices[pool.freeTop] = index;
    pool.freeTop++;
}

export function getPoolMetrics(pool: ProjectilePool): PoolMetrics {
    const capacity = pool.items.length;
    return {
        capacity,
        activeCount: pool.activeCount,
        utilization: capacity > 0 ? pool.activeCount / capacity : 0,
        peakActiveCount: pool.peakActiveCount,
        evictedCount: pool.evictedCount,
        rejectedCount: pool.rejectedCount,
    };
}

export function fireBroadside(
    ship: ShipSimState,
    combat: ShipCombatState,
    side: Broadside,
    shipRoll: number,
    shipY: number,
    pool: ProjectilePool,
    events?: CombatEventCallbacks
): boolean {
    if (combat.sunk) return false;
    if (side === -1 && combat.portCooldown > 0) return false;
    if (side === 1 && combat.starboardCooldown > 0) return false;

    const spec = SHIP_SPECS[ship.shipClass];
    const ammo = AMMO_SPECS[combat.selectedAmmo];
    const slowMul = combat.grapeshotSlowTimer > 0 ? 1.45 : 1.0;

    if (side === -1) combat.portCooldown = spec.reloadTimeSec * slowMul;
    else combat.starboardCooldown = spec.reloadTimeSec * slowMul;

    const fwdX = -Math.sin(ship.yaw);
    const fwdZ = -Math.cos(ship.yaw);
    const sideX = Math.cos(ship.yaw) * side;
    const sideZ = -Math.sin(ship.yaw) * side;

    const elev = Math.max(0.05, Math.min(0.55, BASE_CANNON_ELEVATION + shipRoll * side));
    const horizSpeed = ammo.muzzleSpeed * Math.cos(elev);
    const vertSpeed = ammo.muzzleSpeed * Math.sin(elev);

    const count = spec.cannonsPerSide;
    const deckSpan = spec.halfLength * 1.1;

    for (let i = 0; i < count; i++) {
        const slot = acquireProjectile(pool);
        if (!slot) break;

        const t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
        const zOff = t * deckSpan * 0.5;
        const spreadYaw = (i - (count - 1) * 0.5) * 0.018;
        const dirX = sideX + fwdX * spreadYaw;
        const dirZ = sideZ + fwdZ * spreadYaw;
        const len = Math.hypot(dirX, dirZ) || 1;
        const nx = dirX / len;
        const nz = dirZ / len;

        slot.ownerId = combat.id;
        slot.ammoType = combat.selectedAmmo;
        slot.x = ship.x + sideX * (spec.halfWidth + 0.4) + fwdX * zOff;
        slot.y = shipY + 1.9;
        slot.z = ship.z + sideZ * (spec.halfWidth + 0.4) + fwdZ * zOff;

        // 60% firing ship velocity inheritance                                                                                                                             
        slot.vx = nx * horizSpeed + ship.vx * 0.6;
        slot.vy = vertSpeed;
        slot.vz = nz * horizSpeed + ship.vz * 0.6;
        slot.age = 0;

        events?.onMuzzleFire?.(slot.x, slot.y, slot.z, nx, nz);
    }

    const recoilPush = (count * 12_000) / spec.baseMassKg;
    ship.vx -= sideX * recoilPush;
    ship.vz -= sideZ * recoilPush;
    combat.recoilRollVel += side * 0.45;

    return true;
}

export function triggerEmergencyRepair(ship: ShipSimState, combat: ShipCombatState): boolean {
    if (combat.sunk || combat.repairCooldown > 0 || combat.timber <= 0) return false;
    const spec = SHIP_SPECS[ship.shipClass];

    combat.timber -= 1;
    combat.repairCooldown = 6.0;
    combat.leakRateKgPerSec = 0;
    combat.floodWaterKg = Math.max(0, combat.floodWaterKg - 4000);
    combat.hullHp = Math.min(spec.maxHullHp, combat.hullHp + spec.maxHullHp * 0.2);
    combat.sailHp = Math.min(spec.maxSailHp, combat.sailHp + spec.maxSailHp * 0.35);
    return true;
}

export function stepShipCombatState(combat: ShipCombatState, dt: number): void {
    combat.portCooldown = Math.max(0, combat.portCooldown - dt);
    combat.starboardCooldown = Math.max(0, combat.starboardCooldown - dt);
    combat.grapeshotSlowTimer = Math.max(0, combat.grapeshotSlowTimer - dt);
    combat.repairCooldown = Math.max(0, combat.repairCooldown - dt);
    combat.spawnProtectionSec = Math.max(0, combat.spawnProtectionSec - dt);

    const recoilAccel = -combat.recoilRollOffset * 28 - combat.recoilRollVel * 7;
    combat.recoilRollVel += recoilAccel * dt;
    combat.recoilRollOffset += combat.recoilRollVel * dt;

    if (combat.sunk) {
        combat.sinkProgress = Math.min(1, combat.sinkProgress + dt * 0.25);
        return;
    }

    if (combat.leakRateKgPerSec > 0) {
        combat.floodWaterKg = Math.min(24_000, combat.floodWaterKg + combat.leakRateKgPerSec * dt);
        if (combat.floodWaterKg >= 24_000) {
            combat.hullHp = 0;
            combat.sunk = true;
        }
    }
}

export interface CombatTarget {
    ship: ShipSimState;
    combat: ShipCombatState;
    y: number;
}

/** Slab test: returns hit t in [0, 1] for segment p0->p1 vs axis-aligned box, or -1 if missed */
function intersectSegmentAABB(
    x0: number, y0: number, z0: number,
    dx: number, dy: number, dz: number,
    minX: number, maxX: number,
    minY: number, maxY: number,
    minZ: number, maxZ: number
): number {
    let tMin = 0;
    let tMax = 1;

    // X slab                                                                                                                                                             
    if (Math.abs(dx) < 1e-8) {
        if (x0 < minX || x0 > maxX) return -1;
    } else {
        const inv = 1 / dx;
        let t1 = (minX - x0) * inv;
        let t2 = (maxX - x0) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return -1;
    }

    // Y slab                                                                                                                                                             
    if (Math.abs(dy) < 1e-8) {
        if (y0 < minY || y0 > maxY) return -1;
    } else {
        const inv = 1 / dy;
        let t1 = (minY - y0) * inv;
        let t2 = (maxY - y0) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return -1;
    }

    // Z slab                                                                                                                                                             
    if (Math.abs(dz) < 1e-8) {
        if (z0 < minZ || z0 > maxZ) return -1;
    } else {
        const inv = 1 / dz;
        let t1 = (minZ - z0) * inv;
        let t2 = (maxZ - z0) * inv;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return -1;
    }

    return tMin;
}

function stepProjectilesSubstep(
    pool: ProjectilePool,
    targets: readonly CombatTarget[],
    dt: number,
    events?: CombatEventCallbacks
): void {
    const items = pool.items;

    for (let i = 0; i < items.length; i++) {
        const p = items[i];
        if (!p.active) continue;

        const prevX = p.x;
        const prevY = p.y;
        const prevZ = p.z;

        // Exact ballistic integration over dt                                                                                                                              
        const nextVy = p.vy - GRAVITY * dt;
        const nextX = prevX + p.vx * dt;
        const nextY = prevY + p.vy * dt - 0.5 * GRAVITY * dt * dt;
        const nextZ = prevZ + p.vz * dt;

        p.age += dt;
        p.vy = nextVy;
        p.x = nextX;
        p.y = nextY;
        p.z = nextZ;

        // Swept segment collision against every target's Hull & Sail boxes                                                                                                 
        let bestT = 2;
        let bestTarget: CombatTarget | null = null;
        let bestRegion: HitRegion = 'hull';

        const segWorldDx = nextX - prevX;
        const segWorldDy = nextY - prevY;
        const segWorldDz = nextZ - prevZ;


        for (let ti = 0; ti < targets.length; ti++) {
            const target = targets[ti];
            if (target.combat.id === p.ownerId || target.combat.sunk || target.combat.spawnProtectionSec > 0) continue;

            const spec = SHIP_SPECS[target.ship.shipClass];
            const fwdX = -Math.sin(target.ship.yaw);
            const fwdZ = -Math.cos(target.ship.yaw);
            const rightX = Math.cos(target.ship.yaw);
            const rightZ = -Math.sin(target.ship.yaw);

            const relX = prevX - target.ship.x;
            const relZ = prevZ - target.ship.z;

            const startR = relX * rightX + relZ * rightZ;
            const startY = prevY - target.y;
            const startF = relX * fwdX + relZ * fwdZ;

            const dR = segWorldDx * rightX + segWorldDz * rightZ;
            const dF = segWorldDx * fwdX + segWorldDz * fwdZ;

            // Non-overlapping Hit Region 1: Hull [-0.6m .. 3.6m]                                                                                                             
            const hullT = intersectSegmentAABB(
                startR, startY, startF,
                dR, segWorldDy, dF,
                -(spec.halfWidth + 0.45), spec.halfWidth + 0.45,
                -0.6, 3.6,
                -(spec.halfLength + 0.9), spec.halfLength + 0.9
            );
            if (hullT >= 0 && hullT < bestT) {
                bestT = hullT;
                bestTarget = target;
                bestRegion = 'hull';
            }

            // Non-overlapping Hit Region 2: Sail & Rigging (3.6m .. 14.5m]                                                                                                   
            const sailT = intersectSegmentAABB(
                startR, startY, startF,
                dR, segWorldDy, dF,
                -(spec.halfWidth * 1.15), spec.halfWidth * 1.15,
                3.6001, 14.5,
                -(spec.halfLength * 0.65), spec.halfLength * 0.65
            );
            if (sailT >= 0 && sailT < bestT) {
                bestT = sailT;
                bestTarget = target;
                bestRegion = 'sail';
            }
        }

        if (bestTarget !== null) {
            const ammo = AMMO_SPECS[p.ammoType];
            const spec = SHIP_SPECS[bestTarget.ship.shipClass];

            // Strictly apply ONLY the damaged region's effect                                                                                                                
            if (bestRegion === 'hull') {
                bestTarget.combat.hullHp = Math.max(0, bestTarget.combat.hullHp - ammo.hullDamage);
                if (ammo.leakPerHitKgSec > 0 && bestTarget.combat.hullHp < spec.maxHullHp * 0.7) {
                    bestTarget.combat.leakRateKgPerSec += ammo.leakPerHitKgSec;
                }
                if (ammo.reloadSlowSec > 0) {
                    bestTarget.combat.grapeshotSlowTimer = Math.max(
                        bestTarget.combat.grapeshotSlowTimer,
                        ammo.reloadSlowSec
                    );
                }
                if (bestTarget.combat.hullHp <= 0) {
                    bestTarget.combat.sunk = true;
                }
            } else {
                bestTarget.combat.sailHp = Math.max(0, bestTarget.combat.sailHp - ammo.sailDamage);
            }

            const hitX = prevX + segWorldDx * bestT;
            const hitY = prevY + segWorldDy * bestT;
            const hitZ = prevZ + segWorldDz * bestT;
            events?.onHullHit?.(
                hitX,
                hitY,
                hitZ,
                p.ammoType,
                bestRegion,
                bestTarget.combat.id,
                p.ownerId
            );
            releaseProjectile(pool, i);
            continue;
        }

        // Swept water plane y = 0 crossing                                                                                                                                 
        if (nextY <= 0 || p.age > 8.0) {
            if (nextY <= 0 && prevY > 0 && Math.abs(segWorldDy) > 1e-6) {
                const waterT = prevY / -segWorldDy;
                events?.onWaterSplash?.(prevX + segWorldDx * waterT, prevZ + segWorldDz * waterT);
            } else if (nextY <= 0) {
                events?.onWaterSplash?.(nextX, nextZ);
            }
            releaseProjectile(pool, i);
        }
    }
}

/** Sub-steps combat at fixed 60Hz (COMBAT_FIXED_DT) even under larger server ticks */
export function stepCombatSimulation(
    pool: ProjectilePool,
    targets: readonly CombatTarget[],
    dt: number,
    events?: CombatEventCallbacks
): void {
    const clampedDt = Math.min(Math.max(0, dt), 0.25);
    const steps = Math.max(1, Math.ceil(clampedDt / COMBAT_FIXED_DT));
    const subDt = clampedDt / steps;

    for (let s = 0; s < steps; s++) {
        for (let i = 0; i < targets.length; i++) {
            stepShipCombatState(targets[i].combat, subDt);
        }
        stepProjectilesSubstep(pool, targets, subDt, events);
    }
}

/** 2D OBB-vs-OBB Separating Axis Theorem (SAT) across all 4 hull axes */
export function resolveShipRamming(a: CombatTarget, b: CombatTarget, onRamDamage?: (victimId: string, attackerId: string, dmg: number) => void): number {
    if (a.combat.sunk || b.combat.sunk) return 0;

    const specA = SHIP_SPECS[a.ship.shipClass];
    const specB = SHIP_SPECS[b.ship.shipClass];

    const aFwdX = -Math.sin(a.ship.yaw);
    const aFwdZ = -Math.cos(a.ship.yaw);
    const aRightX = Math.cos(a.ship.yaw);
    const aRightZ = -Math.sin(a.ship.yaw);

    const bFwdX = -Math.sin(b.ship.yaw);
    const bFwdZ = -Math.cos(b.ship.yaw);
    const bRightX = Math.cos(b.ship.yaw);
    const bRightZ = -Math.sin(b.ship.yaw);

    const dx = b.ship.x - a.ship.x;
    const dz = b.ship.z - a.ship.z;

    // Test the 4 SAT axes; track minimum penetration & MTV normal                                                                                                        
    let minOverlap = Infinity;
    let mtvX = 0;
    let mtvZ = 0;

    const testAxis = (ux: number, uz: number): boolean => {
        const centerDist = Math.abs(dx * ux + dz * uz);
        const rA =
            Math.abs(aRightX * ux + aRightZ * uz) * specA.halfWidth +
            Math.abs(aFwdX * ux + aFwdZ * uz) * specA.halfLength;
        const rB =
            Math.abs(bRightX * ux + bRightZ * uz) * specB.halfWidth +
            Math.abs(bFwdX * ux + bFwdZ * uz) * specB.halfLength;

        const overlap = rA + rB - centerDist;
        if (overlap <= 0) return false;
        if (overlap < minOverlap) {
            minOverlap = overlap;
            mtvX = ux;
            mtvZ = uz;
        }
        return true;
    };

    if (!testAxis(aRightX, aRightZ)) return 0;
    if (!testAxis(aFwdX, aFwdZ)) return 0;
    if (!testAxis(bRightX, bRightZ)) return 0;
    if (!testAxis(bFwdX, bFwdZ)) return 0;

    // Ensure MTV normal points from A -> B                                                                                                                               
    if (dx * mtvX + dz * mtvZ < 0) {
        mtvX = -mtvX;
        mtvZ = -mtvZ;
    }

    const massA = specA.baseMassKg + a.combat.floodWaterKg;
    const massB = specB.baseMassKg + b.combat.floodWaterKg;
    const totalMass = massA + massB;

    a.ship.x -= mtvX * minOverlap * (massB / totalMass);
    a.ship.z -= mtvZ * minOverlap * (massB / totalMass);
    b.ship.x += mtvX * minOverlap * (massA / totalMass);
    b.ship.z += mtvZ * minOverlap * (massA / totalMass);

    const relVx = a.ship.vx - b.ship.vx;
    const relVz = a.ship.vz - b.ship.vz;
    const closingSpeed = relVx * mtvX + relVz * mtvZ;
    if (closingSpeed <= 0) return 0;

    const impulse = (1.35 * closingSpeed) / (1 / massA + 1 / massB);
    a.ship.vx -= (impulse / massA) * mtvX;
    a.ship.vz -= (impulse / massA) * mtvZ;
    b.ship.vx += (impulse / massB) * mtvX;
    b.ship.vz += (impulse / massB) * mtvZ;

    if (closingSpeed > 3.5) {
        // T-bone bow multiplier: nose-first attacker deals heavier damage
        const aBowAlign = Math.max(0, aFwdX * mtvX + aFwdZ * mtvZ);
        const bBowAlign = Math.max(0, -(bFwdX * mtvX + bFwdZ * mtvZ));
        const prowBonusA = 1 + aBowAlign * 0.85;
        const prowBonusB = 1 + bBowAlign * 0.85;

        const dmgToB = b.combat.spawnProtectionSec > 0 ? 0 : Math.round(closingSpeed * (massA / 18_000) * 14 * prowBonusA);
        const dmgToA = a.combat.spawnProtectionSec > 0 ? 0 : Math.round(closingSpeed * (massB / 18_000) * 12 * prowBonusB);
        if (dmgToB > 0) {
            b.combat.hullHp = Math.max(0, b.combat.hullHp - dmgToB);
            if (b.combat.hullHp <= 0) b.combat.sunk = true;
            onRamDamage?.(b.combat.id, a.combat.id, dmgToB);
        }
        if (dmgToA > 0) {
            a.combat.hullHp = Math.max(0, a.combat.hullHp - dmgToA);
            if (a.combat.hullHp <= 0) a.combat.sunk = true;
            onRamDamage?.(a.combat.id, b.combat.id, dmgToA);
        }
        return closingSpeed;
    }
    return 0;
}