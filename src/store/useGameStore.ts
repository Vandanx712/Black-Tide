import { create } from 'zustand';
import { SHIP_SPECS, type ShipClassId } from '../sim/constants/ShipSpecs';
import type {
  GameScreen,
  HudSnapshot,
  PauseTab,
  UpgradeCategory,
  WorldIslandInfo,
} from '../engine/EventBus';
import type { EnvironmentQualityLevel } from '../world/environment/QualitySettings';

export interface SaveProfile {
  captainName: string;
  shipName: string;
  bankedGold: number;
  shipClass: ShipClassId;
  unlockedShips: ShipClassId[];
  upgrades: Record<UpgradeCategory, number>;
  quality: EnvironmentQualityLevel;
  muted: boolean;
  masterVolume: number;
  oceanVolume: number;
  weatherVolume: number;
  sfxVolume: number;
  musicVolume: number;
  lastPlayedIso: string | null;
  discoveredIslandIds: number[];
}

export type ConnectionStatus = 'offline' | 'connecting' | 'connected' | 'disconnected' | 'unavailable';

export interface MultiplayerLobbyState {
  status: ConnectionStatus;
  serverUrl: string;
  statusDetail: string;
  localReady: boolean;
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

export function createDefaultProfile(): SaveProfile {
  return {
    captainName: 'Capt. Blacktide',
    shipName: 'HMS Sea Rover',
    bankedGold: 0,
    shipClass: 'sloop',
    unlockedShips: ['sloop'],
    upgrades: { hull: 0, sails: 0, cannons: 0 },
    quality: 'Medium',
    muted: false,
    masterVolume: 0.75,
    oceanVolume: 0.65,
    weatherVolume: 0.75,
    sfxVolume: 0.85,
    musicVolume: 0.45,
    lastPlayedIso: null,
    discoveredIslandIds: [0],
  };
}

export function getShipLevel(upgrades: Record<UpgradeCategory, number>): number {
  return 1 + (upgrades.hull ?? 0) + (upgrades.sails ?? 0) + (upgrades.cannons ?? 0);
}

export function getDefaultShipName(shipClass: ShipClassId): string {
  return `HMS ${SHIP_SPECS[shipClass].name}`;
}

export function loadSaveProfile(): SaveProfile {
  const def = createDefaultProfile();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveProfile>;
      return {
        ...def,
        ...parsed,
        upgrades: { ...def.upgrades, ...parsed.upgrades },
        unlockedShips: Array.isArray(parsed.unlockedShips) && parsed.unlockedShips.length > 0
          ? parsed.unlockedShips
          : def.unlockedShips,
        discoveredIslandIds: Array.isArray(parsed.discoveredIslandIds)
          ? parsed.discoveredIslandIds
          : def.discoveredIslandIds,
      };
    }
  } catch {
    // Ignore corrupted save
  }
  return def;
}

export function persistSaveProfile(profile: SaveProfile): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function hasSavedVoyage(): boolean {
  try {
    return localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

interface GameStoreState {
  screen: GameScreen;
  pauseTab: PauseTab;
  snapshot: HudSnapshot | null;
  worldIslands: WorldIslandInfo[];
  drydockOpen: boolean;
  tabHidden: boolean;
  profile: SaveProfile;
  lobby: MultiplayerLobbyState;
  setScreen: (screen: GameScreen) => void;
  setPauseTab: (tab: PauseTab) => void;
  setSnapshot: (snap: HudSnapshot) => void;
  setWorldIslands: (islands: WorldIslandInfo[]) => void;
  setDrydockOpen: (open: boolean) => void;
  setTabHidden: (hidden: boolean) => void;
  updateProfile: (updater: (prev: SaveProfile) => SaveProfile) => void;
  resetProfileForNewVoyage: () => void;
  updateLobby: (patch: Partial<MultiplayerLobbyState>) => void;
}

export const useGameStore = create<GameStoreState>((set) => ({
  screen: 'MAIN_MENU',
  pauseTab: 'overview',
  snapshot: null,
  worldIslands: [],
  drydockOpen: false,
  tabHidden: false,
  profile: loadSaveProfile(),
  lobby: {
    status: 'offline',
    serverUrl: 'wss://localhost:8080',
    statusDetail: 'No multiplayer server connected — local solo shard available.',
    localReady: false,
  },
  setScreen: (screen) => set({ screen }),
  setPauseTab: (pauseTab) => set({ pauseTab }),
  setSnapshot: (snapshot) => set({ snapshot }),
  setWorldIslands: (worldIslands) => set({ worldIslands }),
  setDrydockOpen: (drydockOpen) => set({ drydockOpen }),
  setTabHidden: (tabHidden) => set({ tabHidden }),
  updateProfile: (updater) =>
    set((state) => {
      const next = updater(state.profile);
      persistSaveProfile(next);
      return { profile: next };
    }),
  resetProfileForNewVoyage: () =>
    set((state) => {
      const fresh = {
        ...createDefaultProfile(),
        captainName: state.profile.captainName,
        quality: state.profile.quality,
        muted: state.profile.muted,
        masterVolume: state.profile.masterVolume,
        oceanVolume: state.profile.oceanVolume,
        weatherVolume: state.profile.weatherVolume,
        sfxVolume: state.profile.sfxVolume,
        musicVolume: state.profile.musicVolume,
        lastPlayedIso: new Date().toISOString(),
      };
      persistSaveProfile(fresh);
      return { profile: fresh };
    }),
  updateLobby: (patch) =>
    set((state) => ({ lobby: { ...state.lobby, ...patch } })),
}));
