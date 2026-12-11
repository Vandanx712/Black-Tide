import { SHIP_SPECS, type ShipClassId } from '../constants/ShipSpecs';

export type LootRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface LootRaritySpec {
    rarity: LootRarity;
    label: string;
    minGold: number;
    maxGold: number;
    massKg: number;
    colorHex: number;
}

export const LOOT_RARITY_SPECS: Record<LootRarity, LootRaritySpec> = {
    common: {
        rarity: 'common',
        label: 'Castaway Chest',
        minGold: 80,
        maxGold: 130,
        massKg: 300,
        colorHex: 0xc98a3b,
    },
    rare: {
        rarity: 'rare',
        label: 'Merchant Coffer',
        minGold: 180,
        maxGold: 260,
        massKg: 350,
        colorHex: 0xffcf40,
    },
    epic: {
        rarity: 'epic',
        label: 'Royal Paychest',
        minGold: 360,
        maxGold: 500,
        massKg: 420,
        colorHex: 0x3ae8b5,
    },
    legendary: {
        rarity: 'legendary',
        label: 'Black-Tide Relic',
        minGold: 720,
        maxGold: 980,
        massKg: 500,
        colorHex: 0xd966ff,
    },
};

export interface LootDropProfile {
    common: number;
    rare: number;
    epic: number;
    legendary: number;
}

export const DEFAULT_LOOT_PROFILE: LootDropProfile = {
    common: 0.55,
    rare: 0.30,
    epic: 0.12,
    legendary: 0.03,
};

export interface FloatingChest {
    id: number;
    x: number;
    z: number;
    rarity: LootRarity;
    goldValue: number;
    massKg: number;
    bobPhase: number;
    ttlSeconds: number;
    maxTtlSeconds: number;
    collected: boolean;
}

export interface CarriedChestItem {
    rarity: LootRarity;
    goldValue: number;
    massKg: number;
}

export interface PlayerCargoState {
    carriedChests: number;
    carriedGold: number;
    carriedMassKg: number;
    bankedGold: number;
    chests: CarriedChestItem[];
    lastActionMessage: string;
}

export const CHEST_MASS_KG = 350;
export const CHEST_DESPAWN_SECONDS = 90;
export const HARPOON_RADIUS = 30;

export const SHIP_CARGO_CAPACITY: Record<ShipClassId, number> = {
    sloop: 5,
    brigantine: 9,
    galleon: 16,
};

export function createPlayerCargoState(): PlayerCargoState {
    return {
        carriedChests: 0,
        carriedGold: 0,
        carriedMassKg: 0,
        bankedGold: 0,
        chests: [],
        lastActionMessage: 'Sail & hunt convoys! Press F near chests or Ports.',
    };
}

let nextChestId = 1;

function rollRarity(profile: LootDropProfile): LootRarity {
    const total = profile.common + profile.rare + profile.epic + profile.legendary;
    let r = Math.random() * (total > 0 ? total : 1);
    if ((r -= profile.common) < 0) return 'common';
    if ((r -= profile.rare) < 0) return 'rare';
    if ((r -= profile.epic) < 0) return 'epic';
    return 'legendary';
}

function rollGoldForRarity(rarity: LootRarity, baseGoldHint?: number): number {
    const spec = LOOT_RARITY_SPECS[rarity];
    const rolled = Math.round(spec.minGold + Math.random() * (spec.maxGold - spec.minGold));
    if (baseGoldHint !== undefined && baseGoldHint > 0) {
        const rarityMul =
            rarity === 'common' ? 0.85 : rarity === 'rare' ? 1.15 : rarity === 'epic' ? 1.85 : 3.1;
        return Math.round((rolled + baseGoldHint * rarityMul) * 0.5);
    }
    return rolled;
}

export function spawnLootFromShip(
    chests: FloatingChest[],
    x: number,
    z: number,
    count: number,
    goldEach?: number,
    profile: LootDropProfile = DEFAULT_LOOT_PROFILE,
    ttlSeconds = CHEST_DESPAWN_SECONDS
): void {
    for (let i = 0; i < count; i++) {
        const angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
        const dist = 4 + Math.random() * 8;
        const rarity = rollRarity(profile);
        const spec = LOOT_RARITY_SPECS[rarity];
        chests.push({
            id: nextChestId++,
            x: x + Math.cos(angle) * dist,
            z: z + Math.sin(angle) * dist,
            rarity,
            goldValue: rollGoldForRarity(rarity, goldEach),
            massKg: spec.massKg,
            bobPhase: Math.random() * Math.PI * 2,
            ttlSeconds,
            maxTtlSeconds: ttlSeconds,
            collected: false,
        });
    }
}

/**
 * Drops all carried chests back into the ocean when the player's ship sinks,
 * preserving exact rarity, gold value, and mass.
 */
export function dropPlayerCargoOnSink(
    cargo: PlayerCargoState,
    chests: FloatingChest[],
    shipX: number,
    shipZ: number,
    ttlSeconds = CHEST_DESPAWN_SECONDS
): number {
    const count = cargo.chests.length;
    if (count === 0) {
        cargo.carriedChests = 0;
        cargo.carriedGold = 0;
        cargo.carriedMassKg = 0;
        cargo.lastActionMessage = 'Ship sunk! Reach a Port (F) to repair.';
        return 0;
    }

    for (let i = 0; i < count; i++) {
        const item = cargo.chests[i];
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const dist = 5 + Math.random() * 9;
        chests.push({
            id: nextChestId++,
            x: shipX + Math.cos(angle) * dist,
            z: shipZ + Math.sin(angle) * dist,
            rarity: item.rarity,
            goldValue: item.goldValue,
            massKg: item.massKg,
            bobPhase: Math.random() * Math.PI * 2,
            ttlSeconds,
            maxTtlSeconds: ttlSeconds,
            collected: false,
        });
    }

    const droppedGold = cargo.carriedGold;
    cargo.chests.length = 0;
    cargo.carriedChests = 0;
    cargo.carriedGold = 0;
    cargo.carriedMassKg = 0;
    cargo.lastActionMessage = `Ship sunk! Dropped ${count} chest(s) (${droppedGold}g) into the sea!`;
    return count;
}

/**
 * Advances floating chest despawn timers and prunes collected or expired chests in-place.
 */
export function stepFloatingChests(chests: FloatingChest[], dt: number): number {
    let expiredCount = 0;
    for (let i = chests.length - 1; i >= 0; i--) {
        const c = chests[i];
        if (c.collected) {
            chests.splice(i, 1);
            continue;
        }
        c.ttlSeconds -= dt;
        if (c.ttlSeconds <= 0) {
            chests.splice(i, 1);
            expiredCount++;
        }
    }
    return expiredCount;
}

/** Scoops nearby chests aboard (respecting ShipClass cargo cap) */
export function tryHarpoonChests(
    cargo: PlayerCargoState,
    chests: FloatingChest[],
    shipX: number,
    shipZ: number,
    shipClass: ShipClassId
): number {
    const maxCap = SHIP_CARGO_CAPACITY[shipClass];
    if (cargo.carriedChests >= maxCap) {
        cargo.lastActionMessage = `Deck full (${maxCap}/${maxCap} chests)! Dock at a Port (F).`;
        return 0;
    }

    let scooped = 0;
    let scoopedGold = 0;
    let scoopedMass = 0;
    let highestRarity: LootRarity = 'common';
    const rank: Record<LootRarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 };

    for (const c of chests) {
        if (c.collected) continue;
        if (cargo.carriedChests >= maxCap) break;
        if (Math.hypot(c.x - shipX, c.z - shipZ) <= HARPOON_RADIUS) {
            c.collected = true;
            cargo.chests.push({
                rarity: c.rarity,
                goldValue: c.goldValue,
                massKg: c.massKg,
            });
            cargo.carriedChests += 1;
            cargo.carriedGold += c.goldValue;
            cargo.carriedMassKg += c.massKg;
            scooped++;
            scoopedGold += c.goldValue;
            scoopedMass += c.massKg;
            if (rank[c.rarity] > rank[highestRarity]) {
                highestRarity = c.rarity;
            }
        }
    }

    if (scooped > 0) {
        const spec = SHIP_SPECS[shipClass];
        const topLabel = LOOT_RARITY_SPECS[highestRarity].label;
        cargo.lastActionMessage = `Hauled ${scooped} chest(s) (${topLabel}, +${scoopedGold}g, +${scoopedMass}kg) onto ${spec.name}!`;
    }
    return scooped;
}

/** Banks carried gold permanently at a Friendly Port */
export function extractAtPort(cargo: PlayerCargoState, portName: string): number {
    const bankedNow = cargo.carriedGold;
    cargo.bankedGold += bankedNow;
    cargo.carriedGold = 0;
    cargo.carriedChests = 0;
    cargo.carriedMassKg = 0;
    cargo.chests.length = 0;
    cargo.lastActionMessage = bankedNow > 0
        ? `Extracted +${bankedNow} Gold at ${portName}! Ship repaired.`
        : `Docked at ${portName} — Ship repaired & Timber restocked.`;
    return bankedNow;
}
