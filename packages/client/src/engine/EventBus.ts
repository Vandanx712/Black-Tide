import type {
  AIRole,
  AmmoType,
  CarriedChestItem,
  ShipClassId,
  ShipLifeState,
  WeatherStateId,
} from '@black-tide/shared';
import type { EnvironmentQualityLevel } from '../world/environment/QualitySettings';
import type { CameraPreset } from './CameraDirector';

export type UpgradeCategory = 'hull' | 'sails' | 'cannons';
export type GameScreen = 'MAIN_MENU' | 'LOBBY' | 'SHIPYARD' | 'PLAYING' | 'PAUSED';
export type PauseTab = 'overview' | 'map' | 'inventory' | 'cargo' | 'shipyard' | 'trading' | 'settings';
export type IslandTier = 'major' | 'medium' | 'small';
export type NotificationCategory = 'info' | 'success' | 'warning' | 'critical' | 'combat';

export interface NotificationPayload {
  dedupeKey?: string;
  category: NotificationCategory;
  title: string;
  detail?: string;
  durationMs?: number;
  persistent?: boolean;
  priority?: number;
}

export interface WorldIslandInfo {
  id: number;
  name: string;
  x: number;
  z: number;
  radius: number;
  reefRadius: number;
  tier: IslandTier;
  hasPort: boolean;
  portX: number;
  portZ: number;
  portDockRadius: number;
}

export interface EnemyTargetInfo {
  id: string;
  role: AIRole;
  label?: string;
  shipClass: ShipClassId;
  hullHp: number;
  maxHullHp: number;
  distanceM: number;
  state: string;
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'merchant' | 'escort' | 'hunter' | 'chest' | 'player';
}

export interface HudSnapshot {
  shipName: string;
  shipClass: ShipClassId;
  shipLevel: number;
  hullHp: number;
  maxHullHp: number;
  sailHp: number;
  maxSailHp: number;
  floodKg: number;
  timber: number;
  speedMs: number;
  sailLevel: 0 | 0.5 | 1;
  anchorDropped: boolean;
  anchorRaising: boolean;
  selectedAmmo: AmmoType;
  portCooldown: number;
  starboardCooldown: number;
  reloadTimeSec: number;
  shipX: number;
  shipZ: number;
  shipYaw: number;
  headingDeg: number;
  windAngleRad: number;
  windStrength: number;
  pointOfSailFactor: number;
  waterDepth: number;
  isDraftDanger: boolean;
  carriedChests: number;
  maxCargo: number;
  carriedGold: number;
  carriedMassKg: number;
  bankedGold: number;
  carriedItems: readonly CarriedChestItem[];
  nearbyChestCount: number;
  nearPortName: string | null;
  nearIslandName: string | null;
  nearIslandTier: IslandTier | null;
  inSafeZone: boolean;
  convoyUnderAttack: boolean;
  nearestEnemy: EnemyTargetInfo | null;
  statusMessage: string;
  weather: WeatherStateId;
  timeOfDay: number;
  cameraPreset: CameraPreset;
  blips: MinimapBlip[];
  lifeState: ShipLifeState;
  respawnSec: number;
  spawnProtectionSec: number;
  sunkBy: string | null;
}

export interface AudioUpdatePayload {
  muted?: boolean;
  master?: number;
  ocean?: number;
  weather?: number;
  sfx?: number;
  music?: number;
}

export interface EngineEvents {
  'world:init': WorldIslandInfo[];
  'hud:snapshot': HudSnapshot;
  'ui:notify': NotificationPayload;
  'ui:setSail': { mode: 'continue' | 'new' | 'multiplayer' };
  'ui:connectLobby': string;
  'ui:disconnectLobby': void;
  'ui:setScreen': GameScreen;
  'ui:openPauseTab': PauseTab;
  'ui:toggleDrydock': boolean;
  'ui:selectShip': ShipClassId;
  'ui:buyUpgrade': UpgradeCategory;
  'ui:setAmmo': AmmoType;
  'ui:toggleCamera': void;
  'ui:repairInPort': void;
  'ui:setQuality': EnvironmentQualityLevel;
  'ui:setAudio': AudioUpdatePayload;
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private readonly listeners = new Map<keyof EngineEvents, Set<Listener<unknown>>>();

  public on<K extends keyof EngineEvents>(
    event: K,
    listener: Listener<EngineEvents[K]>
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => {
      set?.delete(listener as Listener<unknown>);
    };
  }

  public emit<K extends keyof EngineEvents>(event: K, payload: EngineEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<EngineEvents[K]>)(payload);
    }
  }
}

export const gameBus = new EventBus();
