import { create } from 'zustand';
import type { ShipClassId } from '../sim/constants/ShipSpecs';
import type { HudSnapshot, UpgradeCategory } from '../engine/EventBus';

export interface SaveProfile {
    bankedGold: number;
    shipClass: ShipClassId;
    unlockedShips: ShipClassId[];
    upgrades: Record<UpgradeCategory, number>; // tier 0 -> 2 (e.g. Oak -> Ironwood -> Copper)                                                                            
}

const SAVE_KEY = 'black_tide_save_v1';

export const SHIP_PRICES: Record<ShipClassId, number> = {
    sloop: 0,
    brigantine: 1200,
    galleon: 3200,
};

export const UPGRADE_TIERS: Record<UpgradeCategory, readonly { name: string; cost: number; bonus: string }[]> = {
    hull: [
        { name: 'Oak Planking', cost: 0, bonus: 'Base Hull' },
        { name: 'Ironwood Ribs', cost: 450, bonus: '+25% Max Hull HP' },
        { name: 'Copper Sheathing', cost: 1100, bonus: '+55% Max Hull HP' },
    ],
    sails: [
        { name: 'Linen Canvas', cost: 0, bonus: 'Base Rigging' },
        { name: 'Heavy Canvas', cost: 400, bonus: '+15% Wind Thrust' },
        { name: 'Storm-Silk', cost: 950, bonus: '+30% Wind Thrust' },
    ],
    cannons: [
        { name: 'Cast Iron', cost: 0, bonus: 'Base Reload' },
        { name: 'Bronze Culverins', cost: 500, bonus: '-15% Reload' },
        { name: 'Royal Battery', cost: 1200, bonus: '-28% Reload' },
    ],
};

export function loadSaveProfile(): SaveProfile {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (raw) return JSON.parse(raw) as SaveProfile;
    } catch {
        // ignore corrupted save                                                                                                                                            
    }
    return {
        bankedGold: 0,
        shipClass: 'sloop',
        unlockedShips: ['sloop'],
        upgrades: { hull: 0, sails: 0, cannons: 0 },
    };
}

export function persistSaveProfile(profile: SaveProfile): void {
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(profile));
    } catch {
        // ignore quota errors                                                                                                                                              
    }
}

interface GameStoreState {
    snapshot: HudSnapshot | null;
    drydockOpen: boolean;
    profile: SaveProfile;
    setSnapshot: (snap: HudSnapshot) => void;
    setDrydockOpen: (open: boolean) => void;
    updateProfile: (updater: (prev: SaveProfile) => SaveProfile) => void;
}

export const useGameStore = create<GameStoreState>((set) => ({
    snapshot: null,
    drydockOpen: false,
    profile: loadSaveProfile(),
    setSnapshot: (snapshot) => set({ snapshot }),
    setDrydockOpen: (drydockOpen) => set({ drydockOpen }),
    updateProfile: (updater) =>
        set((state) => {
            const next = updater(state.profile);
            persistSaveProfile(next);
            return { profile: next };
        }),
}));