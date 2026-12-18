import { and, eq, gte, sql } from 'drizzle-orm';
import type { ShipClassId } from '@black-tide/shared';
import type { AppDb } from '../db';
import { captainProfiles } from '../db/schema';

export type UpgradeCategory = 'hull' | 'sails' | 'cannons';

export const UPGRADE_COSTS: Record<UpgradeCategory, readonly number[]> = {
    hull: [0, 450, 1100],
    sails: [0, 400, 950],
    cannons: [0, 500, 1200],
};
export const SHIP_COSTS: Record<ShipClassId, number> = {
    sloop: 0,
    brigantine: 1200,
    galleon: 3200,
};

export interface CaptainProfileRecord {
    userId: string;
    bankedGold: number;
    shipClass: ShipClassId;
    unlockedShips: ShipClassId[];
    hullTier: number;
    sailsTier: number;
    cannonsTier: number;
    infamy: number;
}

export type DrydockResult =
    | { ok: true; profile: CaptainProfileRecord }
    | { ok: false; status: 400 | 404 | 409; error: string };

export interface ProfileStore {
    getByUserId(userId: string): Promise<CaptainProfileRecord | null>;
    buyUpgrade(userId: string, category: UpgradeCategory): Promise<DrydockResult>;
    buyOrSelectShip(userId: string, shipClass: ShipClassId): Promise<DrydockResult>;
    bankPlunder(userId: string, goldDelta: number, infamyDelta: number): Promise<CaptainProfileRecord | null>;
}

export class PostgresProfileStore implements ProfileStore {
    private readonly db: AppDb
    constructor(db: AppDb) { this.db = db }

    public async getByUserId(userId: string): Promise<CaptainProfileRecord | null> {
        const [row] = await this.db
            .select()
            .from(captainProfiles)
            .where(eq(captainProfiles.userId, userId))
            .limit(1);
        return row ?? null;
    }

    public async buyUpgrade(userId: string, category: UpgradeCategory): Promise<DrydockResult> {
        return this.db.transaction(async (tx) => {
            const [current] = await tx
                .select()
                .from(captainProfiles)
                .where(eq(captainProfiles.userId, userId));
            if (!current) return { ok: false, status: 404, error: 'Profile not found' };

            const tierCol = category === 'hull' ? 'hullTier' : category === 'sails' ? 'sailsTier' : 'cannonsTier';
            const currentTier = current[tierCol];
            const cost = UPGRADE_COSTS[category][currentTier + 1];
            if (cost === undefined) return { ok: false, status: 400, error: 'Max tier reached' };

            const [updated] = await tx
                .update(captainProfiles)
                .set({
                    bankedGold: sql`${captainProfiles.bankedGold} - ${cost}`,
                    [tierCol]: currentTier + 1,
                    updatedAt: new Date(),
                })
                .where(
                    and(
                        eq(captainProfiles.userId, userId),
                        gte(captainProfiles.bankedGold, cost),
                        eq(captainProfiles[tierCol], currentTier)
                    )
                )
                .returning();

            if (!updated) return { ok: false, status: 409, error: 'Insufficient gold or concurrent update' };
            return { ok: true, profile: updated };
        });
    }

    public async buyOrSelectShip(userId: string, shipClass: ShipClassId): Promise<DrydockResult> {
        return this.db.transaction(async (tx) => {
            const [current] = await tx
                .select()
                .from(captainProfiles)
                .where(eq(captainProfiles.userId, userId));
            if (!current) return { ok: false, status: 404, error: 'Profile not found' };

            const alreadyOwned = current.unlockedShips.includes(shipClass);
            const cost = alreadyOwned ? 0 : SHIP_COSTS[shipClass];
            const nextUnlocked = alreadyOwned ? current.unlockedShips : [...current.unlockedShips, shipClass];

            const [updated] = await tx
                .update(captainProfiles)
                .set({
                    bankedGold: sql`${captainProfiles.bankedGold} - ${cost}`,
                    shipClass,
                    unlockedShips: nextUnlocked,
                    updatedAt: new Date(),
                })
                .where(and(eq(captainProfiles.userId, userId), gte(captainProfiles.bankedGold, cost)))
                .returning();

            if (!updated) return { ok: false, status: 409, error: 'Insufficient gold for ship' };
            return { ok: true, profile: updated };
        });
    }

    public async bankPlunder(userId: string, goldDelta: number, infamyDelta: number): Promise<CaptainProfileRecord | null> {
        const [updated] = await this.db
            .update(captainProfiles)
            .set({
                bankedGold: sql`${captainProfiles.bankedGold} + ${Math.max(0, goldDelta)}`,
                infamy: sql`${captainProfiles.infamy} + ${Math.max(0, infamyDelta)}`,
                updatedAt: new Date(),
            })
            .where(eq(captainProfiles.userId, userId))
            .returning();
        return updated ?? null;
    }
}

export class InMemoryProfileStore implements ProfileStore {
    private readonly profiles = new Map<string, CaptainProfileRecord>();

    private getOrCreate(userId: string): CaptainProfileRecord {
        let p = this.profiles.get(userId);
        if (!p) {
            p = {
                userId,
                bankedGold: 250,
                shipClass: 'sloop',
                unlockedShips: ['sloop'],
                hullTier: 0,
                sailsTier: 0,
                cannonsTier: 0,
                infamy: 0,
            };
            this.profiles.set(userId, p);
        }
        return p;
    }

    public async getByUserId(userId: string) { return this.getOrCreate(userId); }

    public async buyUpgrade(userId: string, category: UpgradeCategory): Promise<DrydockResult> {
        const p = this.getOrCreate(userId);
        const tierCol = category === 'hull' ? 'hullTier' : category === 'sails' ? 'sailsTier' : 'cannonsTier';
        const cost = UPGRADE_COSTS[category][p[tierCol] + 1];
        if (cost === undefined) return { ok: false, status: 400, error: 'Max tier reached' };
        if (p.bankedGold < cost) return { ok: false, status: 409, error: 'Insufficient gold' };
        p.bankedGold -= cost;
        p[tierCol] += 1;
        return { ok: true, profile: p };
    }

    public async buyOrSelectShip(userId: string, shipClass: ShipClassId): Promise<DrydockResult> {
        const p = this.getOrCreate(userId);
        const owned = p.unlockedShips.includes(shipClass);
        const cost = owned ? 0 : SHIP_COSTS[shipClass];
        if (p.bankedGold < cost) return { ok: false, status: 409, error: 'Insufficient gold' };
        p.bankedGold -= cost;
        p.shipClass = shipClass;
        if (!owned) p.unlockedShips.push(shipClass);
        return { ok: true, profile: p };
    }

    public async bankPlunder(userId: string, goldDelta: number, infamyDelta: number) {
        const p = this.getOrCreate(userId);
        p.bankedGold += Math.max(0, goldDelta);
        p.infamy += Math.max(0, infamyDelta);
        return p;
    }
}                 