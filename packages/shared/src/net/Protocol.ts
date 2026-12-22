import { z } from 'zod';
import type { AmmoType } from '../constants/AmmoSpecs';
import type { ShipClassId } from '../constants/ShipSpecs';
import type { SailLevel } from '../entities/ShipPhysics';
import type { LootRarity } from '../entities/LootSystem';
import type { WindState } from '../math/WindSystem';
import type { AuthoritativeEnvironmentSnapshot } from '../world/EnvironmentState';

export const SIM_FIXED_DT = 1 / 60;
export const SERVER_TICK_HZ = 20;
export const SERVER_TICK_MS = 1000 / SERVER_TICK_HZ; // 50ms                                                                                                             
export const SUBSTEPS_PER_TICK = 3;                  // 3 * (1/60) = 1/20s                                                                                               

export const ShipClassSchema = z.enum(['sloop', 'brigantine', 'galleon']);
export const AmmoTypeSchema = z.enum(['roundshot', 'chainshot', 'grapeshot']);

export const ShipLifeStateSchema = z.enum(['alive', 'sinking', 'dead']);
export type ShipLifeState = z.infer<typeof ShipLifeStateSchema>;

export const JoinPacketSchema = z.object({
    type: z.literal('join'),
    name: z.string().trim().min(1).max(20),
    shipClass: ShipClassSchema,
    token: z.string().min(10).max(1024).optional()
});

export const InputPacketSchema = z.object({
    type: z.literal('input'),
    seq: z.number().int().nonnegative(),
    steer: z.number().min(-1).max(1),
    sailDelta: z.union([z.literal(-1), z.literal(0), z.literal(1)]).optional(),
    toggleAnchor: z.boolean().optional(),
    fireSide: z.union([z.literal(-1), z.literal(1)]).optional(),
    ammoType: AmmoTypeSchema.optional(),
    repair: z.boolean().optional(),
    harpoon:z.boolean().optional()
});

export const ClientPacketSchema = z.discriminatedUnion('type', [
    JoinPacketSchema,
    InputPacketSchema,
]);

export type JoinPacket = z.infer<typeof JoinPacketSchema>;
export type InputPacket = z.infer<typeof InputPacketSchema>;
export type ClientPacket = z.infer<typeof ClientPacketSchema>;

export interface NetShipState {
    id: string;
    name: string;
    shipClass: ShipClassId;
    x: number;
    z: number;
    yaw: number;
    vx: number;
    vz: number;
    angularVel: number;
    sailLevel: SailLevel;
    rudderAngle: number;
    anchorDropped: boolean;
    anchorRaising: boolean;
    hullHp: number;
    maxHullHp: number;
    sailHp: number;
    maxSailHp: number;
    sunk: boolean;
    ammoType: AmmoType;
    lastProcessedSeq: number;
    lifeState: ShipLifeState;                                                                                                                                                               
    respawnSec: number;                                                                                                                                                                     
    spawnProtectionSec: number;                                                                                                                                                             
    sunkBy?: string;    
}

export interface NetProjectileState {
    id: number;
    ownerId: string;
    ammoType: AmmoType;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
}

export interface NetChestState {
    id: number;
    x: number;
    z: number;
    goldValue: number;
    rarity: LootRarity;
}

export type ServerPacket =
    | {
        type: 'welcome';
        playerId: string;
        worldSeed: number;
        tick: number;
    }
    | {
        type: 'snapshot';
        tick: number;
        serverTime: number;
        wind: WindState;
        env: AuthoritativeEnvironmentSnapshot;
        ships: NetShipState[];
        projectiles: NetProjectileState[];
        chests: NetChestState[];
    }
    | {
        type: 'error';
        message: string;
    };