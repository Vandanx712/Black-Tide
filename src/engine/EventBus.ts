import type { AmmoType } from '../sim/constants/AmmoSpecs';
import type { ShipClassId } from '../sim/constants/ShipSpecs';
import type { WeatherStateId } from '../sim/world/EnvironmentState';
import type { CameraPreset } from './CameraDirector';

export type UpgradeCategory = 'hull' | 'sails' | 'cannons';

export interface MinimapBlip {
    x: number;
    z: number;
    kind: 'island' | 'port' | 'merchant' | 'escort' | 'hunter' | 'chest';
    radius?: number;
    name?: string;
}

export interface HudSnapshot {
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
    shipClass: ShipClassId;
    shipX: number;
    shipZ: number;
    shipYaw: number;
    windAngleRad: number;
    windStrength: number;
    pointOfSailFactor: number;
    waterDepth: number;
    carriedChests: number;
    maxCargo: number;
    carriedGold: number;
    bankedGold: number;
    nearPortName: string | null;
    statusMessage: string;
    weather: WeatherStateId;
    timeOfDay: number;
    cameraPreset: CameraPreset;
    blips: MinimapBlip[];
}

export interface EngineEvents {
    'hud:snapshot': HudSnapshot;
    'ui:toggleDrydock': boolean;
    'ui:selectShip': ShipClassId;
    'ui:buyUpgrade': UpgradeCategory;
    'ui:setAmmo': AmmoType;
    'ui:toggleCamera': void;
    'ui:repairInPort': void;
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