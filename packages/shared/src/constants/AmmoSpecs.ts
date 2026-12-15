export type AmmoType = 'roundshot' | 'chainshot' | 'grapeshot';

export interface AmmoSpec {
    id: AmmoType;
    name: string;
    muzzleSpeed: number;
    hullDamage: number;
    sailDamage: number;
    leakPerHitKgSec: number; // triggers rising floodWaterKg on Roundshot! 
    reloadSlowSec: number;   // Grapeshot disrupts enemy crew reload
    colorHex: number;
}

export const AMMO_SPECS: Record<AmmoType, AmmoSpec> = {
    roundshot: {
        id: 'roundshot',
        name: 'Roundshot',
        muzzleSpeed: 58,
        hullDamage: 38,
        sailDamage: 6,
        leakPerHitKgSec: 180,
        reloadSlowSec: 0,
        colorHex: 0x22262e,
    },
    chainshot: {
        id: 'chainshot',
        name: 'Chain-shot',
        muzzleSpeed: 52,
        hullDamage: 10,
        sailDamage: 42,
        leakPerHitKgSec: 0,
        reloadSlowSec: 0,
        colorHex: 0xffb703,
    },
    grapeshot: {
        id: 'grapeshot',
        name: 'Grapeshot',
        muzzleSpeed: 64,
        hullDamage: 16,
        sailDamage: 10,
        leakPerHitKgSec: 0,
        reloadSlowSec: 3.5,
        colorHex: 0xe63946,
    },
};