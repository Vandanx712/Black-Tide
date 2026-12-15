import { SHIP_SPECS } from '../constants/ShipSpecs';
import type { ShipInput, ShipSimState } from '../entities/ShipPhysics';
import type { WindState } from '../math/WindSystem';
import type { ArchipelagoWorld, IslandSeed } from '../world/ArchipelagoGen';
import {
    fireBroadside,
    triggerEmergencyRepair,
    type Broadside,
    type CombatEventCallbacks,
    type ProjectilePool,
    type ShipCombatState,
} from '../combat/CombatSystem';

export type AIRole = 'merchant' | 'escort' | 'hunter';
export type AIStateId =
    | 'PATROL'
    | 'ESCORT_MERCHANT'
    | 'RETURN_TO_FORMATION'
    | 'INTERCEPT'
    | 'BROADSIDE_ORBIT'
    | 'TACK_INTO_WIND'
    | 'FLEE_AND_REPAIR';

export interface Waypoint {
    x: number;
    z: number;
}

export interface FormationOffset {
    right: number;
    back: number;
}

export interface ConvoyState {
    id: string;
    leaderId: string;
    escortIds: string[];
    threatActive: boolean;
    threatTimer: number;
    threatX: number;
    threatZ: number;
    threatReporterId: string | null;
}

export interface AIShipAgent {
    id: string;
    role: AIRole;
    state: AIStateId;
    sim: ShipSimState;
    combat: ShipCombatState;
    waypointIndex: number;
    waypoints: Waypoint[];
    tackSide: -1 | 1;
    tackTimer: number;
    alertTimer: number;

    // Convoy assignment
    convoyId?: string;
    leaderId?: string;
    formationOffset: FormationOffset;

    // Dynamic obstacle-avoiding detour & tacking progress state
    detourWaypoint: Waypoint | null;
    routeCheckTimer: number;
    tackCheckTimer: number;
    tackRefX: number;
    tackRefZ: number;
    tackStallCount: number;
    tackReturnState: AIStateId;
}

export interface AIStepContext {
    convoy?: ConvoyState;
    leader?: AIShipAgent;
}

const MAX_ESCORT_LEASH_M = 250;
const FORMATION_REJOIN_DIST_M = 58;
const CONVOY_THREAT_MEMORY_SEC = 18;
const TACK_PROGRESS_INTERVAL_SEC = 1.6;
const MIN_TACK_VMG_METERS = 3.5;

function clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v));
}

export function createConvoyState(
    id: string,
    leaderId: string,
    escortIds: string[] = []
): ConvoyState {
    return {
        id,
        leaderId,
        escortIds,
        threatActive: false,
        threatTimer: 0,
        threatX: 0,
        threatZ: 0,
        threatReporterId: null,
    };
}

export function createAIShipAgent(params: {
    id: string;
    role: AIRole;
    sim: ShipSimState;
    combat: ShipCombatState;
    waypoints: Waypoint[];
    convoyId?: string;
    leaderId?: string;
    formationOffset?: FormationOffset;
}): AIShipAgent {
    return {
        id: params.id,
        role: params.role,
        state: params.role === 'escort' && params.leaderId ? 'ESCORT_MERCHANT' : 'PATROL',
        sim: params.sim,
        combat: params.combat,
        waypointIndex: 0,
        waypoints: params.waypoints,
        tackSide: 1,
        tackTimer: 0,
        alertTimer: 0,
        convoyId: params.convoyId,
        leaderId: params.leaderId,
        formationOffset: params.formationOffset ?? { right: 34, back: 24 },
        detourWaypoint: null,
        routeCheckTimer: 0,
        tackCheckTimer: 0,
        tackRefX: params.sim.x,
        tackRefZ: params.sim.z,
        tackStallCount: 0,
        tackReturnState: 'INTERCEPT',
    };
}

/**
 * Checks whether a straight segment (x0,z0)->(x1,z1) passes through an island
 * or water shallower than `minDepth`. Returns the closest blocking island if any.
 */
export function findBlockingObstacle(
    world: ArchipelagoWorld,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    minDepth: number
): { blocked: boolean; island: IslandSeed | null; hitX: number; hitZ: number } {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1) return { blocked: false, island: null, hitX: x1, hitZ: z1 };

    const steps = Math.max(4, Math.min(18, Math.ceil(segLen / 35)));
    for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const px = x0 + dx * t;
        const pz = z0 + dz * t;
        const depth = world.getWaterDepthAt(px, pz);
        if (depth < minDepth) {
            let nearest: IslandSeed | null = null;
            let bestDist = Infinity;
            for (let i = 0; i < world.islands.length; i++) {
                const isl = world.islands[i];
                const d = Math.hypot(px - isl.x, pz - isl.z) - isl.reefRadius;
                if (d < bestDist) {
                    bestDist = d;
                    nearest = isl;
                }
            }
            return { blocked: true, island: nearest, hitX: px, hitZ: pz };
        }
    }

    return { blocked: false, island: null, hitX: x1, hitZ: z1 };
}

/**
 * Computes a safe bypass waypoint around a blocking island's reef perimeter,
 * choosing whichever tangent side offers deeper water and shorter detour.
 */
function computeIslandDetour(
    world: ArchipelagoWorld,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    island: IslandSeed,
    minDepth: number
): Waypoint {
    const tx = toX - fromX;
    const tz = toZ - fromZ;
    const len = Math.hypot(tx, tz) || 1;
    const dirX = tx / len;
    const dirZ = tz / len;

    // Perpendicular tangent vectors around the island center
    const perpX = -dirZ;
    const perpZ = dirX;
    const clearance = island.reefRadius + 58;

    const candAX = clamp(island.x + perpX * clearance, -1720, 1720);
    const candAZ = clamp(island.z + perpZ * clearance, -1720, 1720);
    const candBX = clamp(island.x - perpX * clearance, -1720, 1720);
    const candBZ = clamp(island.z - perpZ * clearance, -1720, 1720);

    const depthA = world.getWaterDepthAt(candAX, candAZ);
    const depthB = world.getWaterDepthAt(candBX, candBZ);

    // Prefer deeper candidate that lies closer to current heading/path
    const crossSide = (island.x - fromX) * dirZ - (island.z - fromZ) * dirX;
    const scoreA = (depthA >= minDepth ? 200 : depthA * 10) + (crossSide >= 0 ? 25 : 0);
    const scoreB = (depthB >= minDepth ? 200 : depthB * 10) + (crossSide < 0 ? 25 : 0);

    return scoreA >= scoreB ? { x: candAX, z: candAZ } : { x: candBX, z: candBZ };
}

/** Builds deterministic patrol waypoints weaving safely between islands with obstacle detours */
export function buildPatrolRoute(world: ArchipelagoWorld, startIslandIdx: number): Waypoint[] {
    const rawPts: Waypoint[] = [];
    const count = Math.min(4, world.islands.length);
    for (let i = 0; i < count; i++) {
        const isl = world.islands[(startIslandIdx + i * 2) % world.islands.length];
        const angle = (startIslandIdx + i) * 1.4;
        const dist = isl.reefRadius + 82;
        rawPts.push({
            x: clamp(isl.x + Math.cos(angle) * dist, -1720, 1720),
            z: clamp(isl.z + Math.sin(angle) * dist, -1720, 1720),
        });
    }

    // Insert detour nodes if any patrol leg cuts across an island/reef
    const safePts: Waypoint[] = [];
    for (let i = 0; i < rawPts.length; i++) {
        const cur = rawPts[i];
        const next = rawPts[(i + 1) % rawPts.length];
        safePts.push(cur);

        const obs = findBlockingObstacle(world, cur.x, cur.z, next.x, next.z, 5.5);
        if (obs.blocked && obs.island) {
            safePts.push(computeIslandDetour(world, cur.x, cur.z, next.x, next.z, obs.island, 5.5));
        }
    }

    return safePts;
}

/**
 * Synchronizes shared threat awareness across all members of a convoy
 * (leader merchant and assigned escorts).
 */
export function updateConvoySharedThreats(
    convoy: ConvoyState,
    members: readonly AIShipAgent[],
    playerSim: ShipSimState,
    playerCombat: ShipCombatState,
    dt: number
): void {
    if (convoy.threatTimer > 0) {
        convoy.threatTimer = Math.max(0, convoy.threatTimer - dt);
        if (convoy.threatTimer <= 0) {
            convoy.threatActive = false;
            convoy.threatReporterId = null;
        }
    }

    if (playerCombat.sunk) {
        convoy.threatActive = false;
        convoy.threatTimer = 0;
        convoy.threatReporterId = null;
        return;
    }

    // Any alerted or threatened convoy ship shares player's latest position with escorts
    for (let i = 0; i < members.length; i++) {
        const m = members[i];
        if (m.combat.sunk || m.convoyId !== convoy.id) continue;

        const dist = Math.hypot(playerSim.x - m.sim.x, playerSim.z - m.sim.z);
        const spotRange = m.role === 'merchant' ? 140 : 195;
        if (m.alertTimer > 0 || dist < spotRange) {
            convoy.threatActive = true;
            convoy.threatTimer = Math.max(convoy.threatTimer, CONVOY_THREAT_MEMORY_SEC);
            convoy.threatX = playerSim.x;
            convoy.threatZ = playerSim.z;
            convoy.threatReporterId = m.id;
        }
    }

    if (convoy.threatActive) {
        for (let i = 0; i < members.length; i++) {
            const m = members[i];
            if (!m.combat.sunk && m.convoyId === convoy.id && m.role === 'escort') {
                m.alertTimer = Math.max(m.alertTimer, convoy.threatTimer);
            }
        }
    }
}

function enterTackState(
    agent: AIShipAgent,
    returnState: AIStateId,
    wind: WindState,
    targetDirX: number,
    targetDirZ: number
): void {
    agent.tackTimer = 5.5;
    agent.tackCheckTimer = TACK_PROGRESS_INTERVAL_SEC;
    agent.tackRefX = agent.sim.x;
    agent.tackRefZ = agent.sim.z;
    agent.tackStallCount = 0;
    agent.tackReturnState = returnState;

    // Pick initial tack side closer to current ship heading or windward cross
    const fwdX = -Math.sin(agent.sim.yaw);
    const fwdZ = -Math.cos(agent.sim.yaw);
    const sideDot = fwdX * (-wind.dirZ) + fwdZ * wind.dirX;
    if (Math.abs(sideDot) > 0.15) {
        agent.tackSide = sideDot >= 0 ? 1 : -1;
    } else {
        const cross = targetDirX * wind.dirZ - targetDirZ * wind.dirX;
        agent.tackSide = cross >= 0 ? 1 : -1;
    }
    agent.state = 'TACK_INTO_WIND';
}

/**
 * Evaluates a curved ship turning arc (not just straight ahead) and returns the
 * minimum water depth encountered along that swept trajectory.
 */
function sampleCurvedTurnPathDepth(
    world: ArchipelagoWorld,
    x: number,
    z: number,
    yaw: number,
    speed: number,
    turnCmd: -1 | 0 | 1,
    turnRateRadPerSec: number,
    horizonSec: number
): number {
    let minDepth = Infinity;
    const effectiveSpeed = Math.max(6.5, Math.abs(speed));
    const steps = 4;
    const dtStep = horizonSec / steps;

    let simX = x;
    let simZ = z;
    let simYaw = yaw;

    for (let i = 1; i <= steps; i++) {
        simYaw += turnCmd * turnRateRadPerSec * dtStep;
        simX += -Math.sin(simYaw) * effectiveSpeed * dtStep;
        simZ += -Math.cos(simYaw) * effectiveSpeed * dtStep;
        const d = world.getWaterDepthAt(simX, simZ);
        if (d < minDepth) minDepth = d;
    }

    return minDepth;
}

export function stepAIShip(
    agent: AIShipAgent,
    playerSim: ShipSimState,
    playerCombat: ShipCombatState,
    playerY: number,
    agentY: number,
    agentRoll: number,
    wind: WindState,
    world: ArchipelagoWorld,
    pool: ProjectilePool,
    dt: number,
    events?: CombatEventCallbacks,
    context?: AIStepContext
): ShipInput {
    const sim = agent.sim;
    const combat = agent.combat;
    if (combat.sunk) {
        sim.sailLevel = 0;
        return { steer: 0 };
    }

    const spec = SHIP_SPECS[sim.shipClass];
    const fwdX = -Math.sin(sim.yaw);
    const fwdZ = -Math.cos(sim.yaw);
    const rightX = Math.cos(sim.yaw);
    const rightZ = -Math.sin(sim.yaw);

    const dxPlayer = playerSim.x - sim.x;
    const dzPlayer = playerSim.z - sim.z;
    const distToPlayer = Math.hypot(dxPlayer, dzPlayer);

    if (agent.alertTimer > 0) agent.alertTimer = Math.max(0, agent.alertTimer - dt);
    if (agent.routeCheckTimer > 0) agent.routeCheckTimer = Math.max(0, agent.routeCheckTimer - dt);

    const convoy = context?.convoy;
    const leader = context?.leader;
    const hasLivingLeader = agent.role === 'escort' && leader !== undefined && !leader.combat.sunk;

    // Broadcast own alert/detection into convoy state when called individually
    if (convoy && !playerCombat.sunk) {
        const spotRange = agent.role === 'merchant' ? 140 : 195;
        if (agent.alertTimer > 0 || distToPlayer < spotRange) {
            convoy.threatActive = true;
            convoy.threatTimer = Math.max(convoy.threatTimer, CONVOY_THREAT_MEMORY_SEC);
            convoy.threatX = playerSim.x;
            convoy.threatZ = playerSim.z;
            convoy.threatReporterId = agent.id;
        }
    }

    // Compute formation slot in leader merchant's local frame if escorting a living leader
    let slotX = sim.x;
    let slotZ = sim.z;
    let distToSlot = 0;
    let distToLeader = 0;
    let distLeaderToPlayer = distToPlayer;
    let leaderFwdX = fwdX;
    let leaderFwdZ = fwdZ;

    if (hasLivingLeader && leader) {
        leaderFwdX = -Math.sin(leader.sim.yaw);
        leaderFwdZ = -Math.cos(leader.sim.yaw);
        const lRightX = Math.cos(leader.sim.yaw);
        const lRightZ = -Math.sin(leader.sim.yaw);

        slotX = clamp(
            leader.sim.x + lRightX * agent.formationOffset.right - leaderFwdX * agent.formationOffset.back,
            -1750,
            1750
        );
        slotZ = clamp(
            leader.sim.z + lRightZ * agent.formationOffset.right - leaderFwdZ * agent.formationOffset.back,
            -1750,
            1750
        );
        distToSlot = Math.hypot(slotX - sim.x, slotZ - sim.z);
        distToLeader = Math.hypot(leader.sim.x - sim.x, leader.sim.z - sim.z);
        distLeaderToPlayer = Math.hypot(playerSim.x - leader.sim.x, playerSim.z - leader.sim.z);
    }

    // 1. State Transitions
    const hullRatio = combat.hullHp / spec.maxHullHp;
    const aggroRange = agent.role === 'hunter' ? 260 : agent.role === 'escort' ? 195 : 120;
    const sharedThreatActive = Boolean(convoy?.threatActive && convoy.threatTimer > 0);
    const escortThreatActive =
        !playerCombat.sunk &&
        (distToPlayer < aggroRange ||
            agent.alertTimer > 0 ||
            (sharedThreatActive && (!hasLivingLeader || distLeaderToPlayer < 320)));

    if (playerCombat.sunk) {
        if (hasLivingLeader) {
            agent.state = distToSlot > FORMATION_REJOIN_DIST_M ? 'RETURN_TO_FORMATION' : 'ESCORT_MERCHANT';
        } else {
            agent.state = 'PATROL';
        }
    } else if (hullRatio < 0.28 || (agent.role === 'merchant' && (distToPlayer < 140 || agent.alertTimer > 0))) {
        agent.state = 'FLEE_AND_REPAIR';
    } else if (hasLivingLeader && distToLeader > MAX_ESCORT_LEASH_M && distLeaderToPlayer > 235) {
        // Escort leashed back to protect merchant instead of chasing across map
        agent.tackTimer = 0;
        agent.state = 'RETURN_TO_FORMATION';
    } else if (agent.role !== 'merchant' && escortThreatActive) {
        if (agent.tackTimer > 0) {
            agent.state = 'TACK_INTO_WIND';
        } else if (distToPlayer < 105) {
            agent.state = 'BROADSIDE_ORBIT';
        } else {
            agent.state = 'INTERCEPT';
        }
    } else if (hasLivingLeader) {
        if (agent.tackTimer > 0 && agent.tackReturnState === 'RETURN_TO_FORMATION') {
            agent.state = 'TACK_INTO_WIND';
        } else {
            agent.state = distToSlot > FORMATION_REJOIN_DIST_M ? 'RETURN_TO_FORMATION' : 'ESCORT_MERCHANT';
        }
    } else {
        agent.state = agent.tackTimer > 0 && agent.tackReturnState === 'PATROL'
            ? 'TACK_INTO_WIND'
            : 'PATROL';
    }

    // 2. Choose Desired Heading Vector (desX, desZ) & Sail Level
    let desX = fwdX;
    let desZ = fwdZ;

    if (agent.state === 'PATROL') {
        sim.sailLevel = 0.5;
        const wp = agent.waypoints[agent.waypointIndex];

        // Dynamic patrol route recalculation if an island or reef blocks current leg
        if (agent.routeCheckTimer <= 0) {
            agent.routeCheckTimer = 0.65;
            if (agent.detourWaypoint) {
                const clearDirect = !findBlockingObstacle(
                    world,
                    sim.x,
                    sim.z,
                    wp.x,
                    wp.z,
                    spec.draftMeters + 2.0
                ).blocked;
                if (clearDirect || Math.hypot(agent.detourWaypoint.x - sim.x, agent.detourWaypoint.z - sim.z) < 48) {
                    agent.detourWaypoint = null;
                }
            }
            if (!agent.detourWaypoint) {
                const obs = findBlockingObstacle(world, sim.x, sim.z, wp.x, wp.z, spec.draftMeters + 2.0);
                if (obs.blocked && obs.island) {
                    agent.detourWaypoint = computeIslandDetour(
                        world,
                        sim.x,
                        sim.z,
                        wp.x,
                        wp.z,
                        obs.island,
                        spec.draftMeters + 2.2
                    );
                }
            }
        }

        const activeTarget = agent.detourWaypoint ?? wp;
        const wx = activeTarget.x - sim.x;
        const wz = activeTarget.z - sim.z;
        const wDist = Math.hypot(wx, wz);

        if (!agent.detourWaypoint && wDist < 55) {
            agent.waypointIndex = (agent.waypointIndex + 1) % agent.waypoints.length;
            agent.routeCheckTimer = 0;
        } else if (agent.detourWaypoint && wDist < 48) {
            agent.detourWaypoint = null;
            agent.routeCheckTimer = 0;
        }

        desX = wx / (wDist || 1);
        desZ = wz / (wDist || 1);

        // Tack if long patrol leg heads squarely into irons
        const windDot = desX * wind.dirX + desZ * wind.dirZ;
        if (windDot < -0.84 && wDist > 120) {
            enterTackState(agent, 'PATROL', wind, desX, desZ);
        }
    } else if (agent.state === 'ESCORT_MERCHANT' && leader) {
        // Hold formation alongside leader merchant (aim slightly ahead of formation slot)
        const leadAheadX = slotX + leaderFwdX * 24;
        const leadAheadZ = slotZ + leaderFwdZ * 24;
        const sx = leadAheadX - sim.x;
        const sz = leadAheadZ - sim.z;
        const sDist = Math.hypot(sx, sz) || 1;
        desX = sx / sDist;
        desZ = sz / sDist;

        // Match leader speed along convoy heading
        const alongSlotErr = (slotX - sim.x) * leaderFwdX + (slotZ - sim.z) * leaderFwdZ;
        if (alongSlotErr > 16) {
            sim.sailLevel = 1.0;
        } else if (alongSlotErr < -18 && sim.forwardSpeed > leader.sim.forwardSpeed + 1.2) {
            sim.sailLevel = 0;
        } else {
            sim.sailLevel = leader.sim.sailLevel;
        }
    } else if (agent.state === 'RETURN_TO_FORMATION' && leader) {
        sim.sailLevel = 1.0;
        if (agent.routeCheckTimer <= 0) {
            agent.routeCheckTimer = 0.65;
            const obs = findBlockingObstacle(world, sim.x, sim.z, slotX, slotZ, spec.draftMeters + 2.0);
            agent.detourWaypoint =
                obs.blocked && obs.island
                    ? computeIslandDetour(world, sim.x, sim.z, slotX, slotZ, obs.island, spec.draftMeters + 2.2)
                    : null;
        }

        const activeTarget = agent.detourWaypoint ?? { x: slotX, z: slotZ };
        const rx = activeTarget.x - sim.x;
        const rz = activeTarget.z - sim.z;
        const rDist = Math.hypot(rx, rz) || 1;
        desX = rx / rDist;
        desZ = rz / rDist;

        const windDot = desX * wind.dirX + desZ * wind.dirZ;
        if (windDot < -0.82 && rDist > 95) {
            enterTackState(agent, 'RETURN_TO_FORMATION', wind, desX, desZ);
        }
    } else if (agent.state === 'FLEE_AND_REPAIR') {
        sim.sailLevel = 1.0;
        triggerEmergencyRepair(sim, combat);
        const awayX = -dxPlayer / (distToPlayer || 1);
        const awayZ = -dzPlayer / (distToPlayer || 1);
        desX = awayX + wind.dirX * 0.45;
        desZ = awayZ + wind.dirZ * 0.45;
    } else if (agent.state === 'INTERCEPT') {
        sim.sailLevel = 1.0;
        // Chase live player if nearby or shared convoy threat location
        const useSharedThreat = sharedThreatActive && distToPlayer > aggroRange;
        const targetX = useSharedThreat && convoy ? convoy.threatX : playerSim.x;
        const targetZ = useSharedThreat && convoy ? convoy.threatZ : playerSim.z;
        const tdx = targetX - sim.x;
        const tdz = targetZ - sim.z;
        const tDist = Math.hypot(tdx, tdz) || 1;
        desX = tdx / tDist;
        desZ = tdz / tDist;

        // If desired chase heading goes dead into headwind ("In Irons"), tack ~55 deg!
        const windDot = desX * wind.dirX + desZ * wind.dirZ;
        if (windDot < -0.78) {
            enterTackState(agent, 'INTERCEPT', wind, desX, desZ);
        }
    } else if (agent.state === 'TACK_INTO_WIND') {
        sim.sailLevel = 1.0;
        agent.tackTimer = Math.max(0, agent.tackTimer - dt);

        // Compute current desired target direction for VMG progress evaluation
        let refTargetX = playerSim.x;
        let refTargetZ = playerSim.z;
        if (agent.tackReturnState === 'PATROL') {
            const wp = agent.waypoints[agent.waypointIndex];
            refTargetX = wp.x;
            refTargetZ = wp.z;
        } else if (agent.tackReturnState === 'RETURN_TO_FORMATION' && hasLivingLeader) {
            refTargetX = slotX;
            refTargetZ = slotZ;
        }
        const toTargetX = refTargetX - sim.x;
        const toTargetZ = refTargetZ - sim.z;
        const toTargetLen = Math.hypot(toTargetX, toTargetZ) || 1;
        const targetDirX = toTargetX / toTargetLen;
        const targetDirZ = toTargetZ / toTargetLen;
        const targetWindDot = targetDirX * wind.dirX + targetDirZ * wind.dirZ;

        // Exit tack early once target bearing opens out of irons
        if (targetWindDot > -0.42) {
            agent.tackTimer = 0;
        } else {
            // Check actual movement progress (VMG toward target) every 1.6s
            agent.tackCheckTimer -= dt;
            if (agent.tackCheckTimer <= 0) {
                agent.tackCheckTimer = TACK_PROGRESS_INTERVAL_SEC;
                const dMovedX = sim.x - agent.tackRefX;
                const dMovedZ = sim.z - agent.tackRefZ;
                const movedDist = Math.hypot(dMovedX, dMovedZ);
                const vmgTowardTarget = dMovedX * targetDirX + dMovedZ * targetDirZ;
                agent.tackRefX = sim.x;
                agent.tackRefZ = sim.z;

                const tackAngle = wind.angleRad + Math.PI + agent.tackSide * 0.95;
                const probeX = sim.x - Math.sin(tackAngle) * 52;
                const probeZ = sim.z - Math.cos(tackAngle) * 52;
                const tackBlocked = world.getWaterDepthAt(probeX, probeZ) < spec.draftMeters + 2.0;

                if (vmgTowardTarget < MIN_TACK_VMG_METERS || movedDist < 4.5 || tackBlocked) {
                    agent.tackSide = agent.tackSide === 1 ? -1 : 1;
                    agent.tackStallCount += 1;
                    if (agent.tackStallCount >= 3) {
                        agent.tackTimer = 0;
                    } else {
                        agent.tackTimer = Math.max(agent.tackTimer, 3.2);
                    }
                } else {
                    agent.tackStallCount = 0;
                }
            }
        }

        const tackAngle = wind.angleRad + Math.PI + agent.tackSide * 0.95; // ~55 deg off headwind
        desX = -Math.sin(tackAngle);
        desZ = -Math.cos(tackAngle);
    } else if (agent.state === 'BROADSIDE_ORBIT') {
        sim.sailLevel = 0.5; // Battle Sails = tightest turn radius!
        const toPX = dxPlayer / (distToPlayer || 1);
        const toPZ = dzPlayer / (distToPlayer || 1);

        // Choose orbit direction keeping whichever broadside faces player
        const rightDot = toPX * rightX + toPZ * rightZ;
        const orbitSign = rightDot >= 0 ? 1 : -1;
        // Perpendicular tangent around player + gentle range correction toward 65m
        const tanX = -toPZ * orbitSign;
        const tanZ = toPX * orbitSign;
        const rangeErr = clamp((distToPlayer - 65) / 40, -0.6, 0.6);
        desX = tanX + toPX * rangeErr;
        desZ = tanZ + toPZ * rangeErr;

        // Fire Port (-1) or Starboard (+1) when lined up in 70-110 deg broadside arc!
        const fwdDot = toPX * fwdX + toPZ * fwdZ;
        if (distToPlayer < 125 && Math.abs(fwdDot) < 0.38) {
            const side: Broadside = rightDot >= 0 ? 1 : -1;
            fireBroadside(sim, combat, side, agentRoll, agentY, pool, events);
        }
    }

    // Normalize desired direction
    const desLen = Math.hypot(desX, desZ) || 1;
    desX /= desLen;
    desZ /= desLen;

    // Keep inside 4000m x 4000m map boundary
    if (Math.abs(sim.x) > 1750 || Math.abs(sim.z) > 1750) {
        const cLen = Math.hypot(sim.x, sim.z) || 1;
        desX = -sim.x / cLen;
        desZ = -sim.z / cLen;
    }

    // Desired steering toward (desX, desZ)
    const steerRightDot = desX * rightX + desZ * rightZ;
    const steerFwdDot = desX * fwdX + desZ * fwdZ;
    const desiredSteer =
        steerFwdDot < -0.25
            ? steerRightDot >= 0
                ? -1
                : 1
            : clamp(-steerRightDot * 1.85, -1, 1);

    // 3. Multi-Ray Look-Ahead + Curved Turning-Path Depth Sweep
    const minSafeDepth = spec.draftMeters + 2.0;
    const lookDist = clamp(34 + Math.abs(sim.forwardSpeed) * 3.6 + spec.halfLength * 2.4, 38, 96);
    const nearDist = lookDist * 0.52;

    // 5-ray dual-ring fan probes (center, ±0.38 rad, ±0.84 rad)
    const fanAngles = [0, 0.38, -0.38, 0.84, -0.84];
    let minRayDepth = Infinity;
    let portScore = 0;
    let stbdScore = 0;

    for (let i = 0; i < fanAngles.length; i++) {
        const a = fanAngles[i];
        const rx = -Math.sin(sim.yaw + a);
        const rz = -Math.cos(sim.yaw + a);
        const dNear = world.getWaterDepthAt(sim.x + rx * nearDist, sim.z + rz * nearDist);
        const dFar = world.getWaterDepthAt(sim.x + rx * lookDist, sim.z + rz * lookDist);
        const dMin = Math.min(dNear, dFar);
        if (i <= 2 && dMin < minRayDepth) minRayDepth = dMin;
        if (a > 0) portScore += dNear + dFar;
        if (a < 0) stbdScore += dNear + dFar;
    }

    // Predict curved turning arcs (Port +1, Straight 0, Starboard -1)
    const estTurnRate = (spec.rudderTorque / Math.max(1.5, spec.angularDrag)) * 0.62;
    const arcHorizonSec = lookDist / Math.max(6.5, Math.abs(sim.forwardSpeed));
    const straightArcDepth = sampleCurvedTurnPathDepth(
        world, sim.x, sim.z, sim.yaw, sim.forwardSpeed, 0, estTurnRate, arcHorizonSec
    );
    const portArcDepth = sampleCurvedTurnPathDepth(
        world, sim.x, sim.z, sim.yaw, sim.forwardSpeed, 1, estTurnRate, arcHorizonSec
    );
    const stbdArcDepth = sampleCurvedTurnPathDepth(
        world, sim.x, sim.z, sim.yaw, sim.forwardSpeed, -1, estTurnRate, arcHorizonSec
    );

    const chosenArcDepth =
        desiredSteer > 0.35
            ? portArcDepth
            : desiredSteer < -0.35
              ? stbdArcDepth
              : straightArcDepth;

    let steer: number;
    if (minRayDepth < minSafeDepth || chosenArcDepth < minSafeDepth) {
        // Choose turning path that stays deepest while considering goal bias
        const goalBiasPort = steerRightDot < 0 ? 1.5 : 0;
        const goalBiasStbd = steerRightDot > 0 ? 1.5 : 0;
        const portTotal = portArcDepth * 2.0 + portScore * 0.25 + goalBiasPort;
        const stbdTotal = stbdArcDepth * 2.0 + stbdScore * 0.25 + goalBiasStbd;

        if (straightArcDepth >= minSafeDepth + 1.5 && Math.abs(desiredSteer) < 0.35 && minRayDepth >= minSafeDepth) {
            steer = 0;
        } else {
            steer = portTotal >= stbdTotal ? 1 : -1;
        }
        sim.sailLevel = 0.5;
    } else {
        steer = desiredSteer;
    }

    void playerY;
    return { steer };
}
