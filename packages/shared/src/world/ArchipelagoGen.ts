import { createNoise2D } from "simplex-noise";

export const WORLD_SIZE = 4000;
export const WORLD_HALF = WORLD_SIZE / 2; // -2000m .. +2000m   

export interface IslandSeed {
    id: number;
    name: string;
    x: number;
    z: number;
    radius: number;     // land radius (meters)                                                                                                                            
    reefRadius: number; // outer shallow sandbar radius                                                                                                                    
    maxHeight: number;  // peak elevation (meters)                                                                                                                         
    hasPort: boolean;
    portX: number;
    portZ: number;
    portDockRadius: number;
}

export interface SafeRespawnPoint {
    x: number;
    z: number;
    yaw: number;
    portName: string;
}

export interface ArchipelagoWorld {
    seed: number;
    islands: readonly IslandSeed[];
    getSeabedHeightAt(x: number, z: number): number;
    getWaterDepthAt(x: number, z: number): number;
}

/** Deterministic PRNG (same seed => identical Caribbean map on client & server) */
function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

const ISLAND_NAMES = [
    'Port Royal', 'Tortuga Cay', 'Rumrunner Shoal', 'Smuggler Cove',
    'Deadman Reef', 'Emerald Atoll', 'Cutlass Key', 'Siren Bay',
    'Galleon Grave', 'Nassau Haven', 'Crosswind Isle', 'Blackrock Bastion',
    'Coral Crown', 'Pelican Spit',
];

export function createArchipelago(seed = 1715): ArchipelagoWorld {
    const rng = mulberry32(seed);
    const noise2D = createNoise2D(rng);
    const islands: IslandSeed[] = [];

    // 1. Guaranteed Starter Port Island nearby so the player can spot & dock early!                                                                                       
    islands.push({
        id: 0,
        name: 'Port Haven',
        x: 190,
        z: -240,
        radius: 85,
        reefRadius: 135,
        maxHeight: 28,
        hasPort: true,
        portX: 112,
        portZ: -175,
        portDockRadius: 34,
    });

    // 2. Scatter procedural islands across 4000m x 4000m with minimum spacing                                                                                             
    let attempts = 0;
    while (islands.length < 14 && attempts < 250) {
        attempts++;
        const x = (rng() * 2 - 1) * (WORLD_HALF - 260);
        const z = (rng() * 2 - 1) * (WORLD_HALF - 260);

        // Keep player spawn (0, 0) safely open deep water                                                                                                                   
        if (Math.hypot(x, z) < 175) continue;

        const radius = 55 + rng() * 95;
        const reefRadius = radius + 35 + rng() * 45;

        // Prevent overlapping islands                                                                                                                                       
        let tooClose = false;
        for (const other of islands) {
            if (Math.hypot(x - other.x, z - other.z) < reefRadius + other.reefRadius + 90) {
                tooClose = true;
                break;
            }
        }
        if (tooClose) continue;

        const id = islands.length;
        const hasPort = id <= 4; // 5 Friendly/Trade Ports across the map                                                                                                    
        const portAngle = rng() * Math.PI * 2;
        const portDist = radius + 24;

        islands.push({
            id,
            name: ISLAND_NAMES[id % ISLAND_NAMES.length],
            x,
            z,
            radius,
            reefRadius,
            maxHeight: 18 + rng() * 34,
            hasPort,
            portX: x + Math.cos(portAngle) * portDist,
            portZ: z + Math.sin(portAngle) * portDist,
            portDockRadius: 34,
        });
    }

    const DEEP_SEA_Y = -14;

    const getSeabedHeightAt = (x: number, z: number): number => {
        // Organic coastline & terrain noise                                                                                                                                 
        const coastWarp = noise2D(x * 0.008, z * 0.008) * 18 + noise2D(x * 0.022, z * 0.022) * 7;
        const ridgeNoise = 0.55 + 0.45 * noise2D(x * 0.015 + 11.3, z * 0.015 - 4.7);

        let bestY = DEEP_SEA_Y;

        for (let i = 0; i < islands.length; i++) {
            const isl = islands[i];
            const dx = x - isl.x;
            const dz = z - isl.z;
            const maxCheck = isl.reefRadius + 30;
            if (Math.abs(dx) > maxCheck || Math.abs(dz) > maxCheck) continue;

            const dist = Math.hypot(dx, dz) + coastWarp;

            if (dist >= isl.reefRadius) continue;

            let y: number;
            if (dist <= isl.radius) {
                // Above water: smooth slope from beach (0m) up to jagged peak                                                                                                   
                const t = 1 - dist / isl.radius;
                const slope = smoothstep(0, 1, t);
                y = slope * isl.maxHeight * (0.45 + 0.55 * ridgeNoise);
            } else {
                // Shallow reef shelf: gently drops from 0m shoreline -> -5m -> -14m deep sea                                                                                    
                const shelfT = (dist - isl.radius) / (isl.reefRadius - isl.radius);
                y = -smoothstep(0, 1, shelfT) * 7.5;
                // Blend smoothly toward DEEP_SEA_Y near outer reef rim                                                                                                          
                const outerFade = smoothstep(0.6, 1.0, shelfT);
                y = y + (DEEP_SEA_Y - y) * outerFade;
            }

            if (y > bestY) bestY = y;
        }

        return bestY;
    };

    const getWaterDepthAt = (x: number, z: number): number => {
        return -getSeabedHeightAt(x, z); // >0 underwater, <=0 on land
    };

    return {
        seed,
        islands,
        getSeabedHeightAt,
        getWaterDepthAt,
    };
}

export function pickSafeRespawnPort(
    world: ArchipelagoWorld,
    threatPositions: readonly { x: number; z: number }[]
): SafeRespawnPoint {
    const ports = world.islands.filter((isl) => isl.hasPort);
    if (ports.length === 0) {
        return { x: 0, z: 0, yaw: 0, portName: 'Open Sea' };
    }

    // Pick the port whose nearest enemy is furthest away                                                                                                                                 
    let bestPort = ports[0];
    let bestMinDistSq = -1;

    for (const port of ports) {
        let minDistSq = Infinity;
        for (const threat of threatPositions) {
            const dx = port.portX - threat.x;
            const dz = port.portZ - threat.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < minDistSq) minDistSq = dSq;
        }
        if (minDistSq > bestMinDistSq) {
            bestMinDistSq = minDistSq;
            bestPort = port;
        }
    }

    // Push spawn just outside the port ring into >= 7.0m deep water, bow facing out to sea                                                                                               
    const baseAngle = Math.atan2(bestPort.portZ - bestPort.z, bestPort.portX - bestPort.x);
    const candidateOffsets = [0, 0.45, -0.45, 0.9, -0.9];
    const spawnDist = Math.hypot(bestPort.portX - bestPort.x, bestPort.portZ - bestPort.z) + 32;

    for (const off of candidateOffsets) {
        const a = baseAngle + off;
        const sx = bestPort.x + Math.cos(a) * spawnDist;
        const sz = bestPort.z + Math.sin(a) * spawnDist;
        if (world.getWaterDepthAt(sx, sz) >= 7.0) {
            // Ship bow is -Z at yaw=0 -> yaw = atan2(-dirX, -dirZ) faces outward along (cos(a), sin(a))                                                                                      
            const yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
            return { x: sx, z: sz, yaw, portName: bestPort.name };
        }
    }

    const yaw = Math.atan2(-Math.cos(baseAngle), -Math.sin(baseAngle));
    return { x: bestPort.portX, z: bestPort.portZ, yaw, portName: bestPort.name };
}          