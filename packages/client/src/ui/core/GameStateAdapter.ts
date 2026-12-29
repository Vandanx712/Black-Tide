import type { CameraDirector } from '../../engine/CameraDirector';
import {
  gameBus,
  type EnemyTargetInfo,
  type IslandTier,
  type MinimapBlip,
  type WorldIslandInfo,
} from '../../engine/EventBus';
import {
  HARPOON_RADIUS,
  SHIP_CARGO_CAPACITY,
  SHIP_SPECS,
  type AIShipAgent,
  type ArchipelagoWorld,
  type ConvoyState,
  type FloatingChest,
  type IslandSeed,
  type PlayerCargoState,
  type ProjectilePool,
  type ShipCombatState,
  type ShipLifeState,
  type ShipSimState,
  type WindState,
  type NetShipState
} from '@black-tide/shared';
import type { EnvironmentStateSnapshot } from './UIState';
import { getDefaultShipName, getShipLevel, useGameStore } from '../../store/useGameStore';
import { notificationManager } from '../notifications/NotificationManager';

export function classifyIslandTier(island: IslandSeed): IslandTier {
  if (island.hasPort) return 'major';
  if (island.radius >= 95) return 'medium';
  return 'small';
}

export function buildWorldIslandsInfo(world: ArchipelagoWorld): WorldIslandInfo[] {
  return world.islands.map((isl) => ({
    id: isl.id,
    name: isl.name,
    x: isl.x,
    z: isl.z,
    radius: isl.radius,
    reefRadius: isl.reefRadius,
    tier: classifyIslandTier(isl),
    hasPort: isl.hasPort,
    portX: isl.portX,
    portZ: isl.portZ,
    portDockRadius: isl.portDockRadius,
  }));
}

export interface AdapterSources {
  world: ArchipelagoWorld;
  shipSim: ShipSimState;
  playerCombat: ShipCombatState;
  playerCargo: PlayerCargoState;
  wind: WindState;
  envSim: EnvironmentStateSnapshot;
  aiAgents: readonly AIShipAgent[];
  convoys: ReadonlyMap<string, ConvoyState>;
  floatingChests: readonly FloatingChest[];
  cameraDirector: CameraDirector;
  projectilePool: ProjectilePool;
  getLifeState?: () => {
    lifeState: ShipLifeState;
    respawnSec: number;
    spawnProtectionSec: number;
    sunkBy: string | null
  },
  getRemoteShips?:() => readonly NetShipState[]
}

const HUD_INTERVAL_SEC = 1 / 8; // 8 Hz throttled continuous telemetry

/**
 * Throttled, zero-bloat adapter bridging simulation state -> EventBus -> React HUD.
 * Emits at ~8 Hz for motion telemetry, immediately on discrete combat/cargo events,
 * and pauses non-essential UI snapshots when the browser tab is hidden.
 */
export class GameStateAdapter {
  private readonly sources: AdapterSources;
  private readonly blipsBuffer: MinimapBlip[] = [];
  private elapsedSinceEmit = HUD_INTERVAL_SEC;
  private tabHidden = typeof document !== 'undefined' ? document.hidden : false;

  // Change detection state for immediate event-driven notifications & snapshots
  private prevHull = -1;
  private prevCargoCount = -1;
  private prevAmmo = '';
  private prevSailLevel = -1;
  private prevAnchored = false;
  private prevPortCooling = false;
  private prevStbdCooling = false;
  private prevSafeZonePort: string | null = null;
  private prevConvoyAttack = false;
  private prevEnemyId: string | null = null;
  private prevCritical = false;
  private prevCargoFull = false;

  constructor(sources: AdapterSources) {
    this.sources = sources;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  public initWorld(): void {
    const info = buildWorldIslandsInfo(this.sources.world);
    useGameStore.getState().setWorldIslands(info);
    gameBus.emit('world:init', info);
  }

  private readonly handleVisibilityChange = (): void => {
    this.tabHidden = document.hidden;
    useGameStore.getState().setTabHidden(this.tabHidden);
    if (!this.tabHidden) {
      this.elapsedSinceEmit = HUD_INTERVAL_SEC;
    }
  };

  public update(frameDt: number): void {
    if (this.tabHidden) return;

    const {
      shipSim,
      playerCombat,
      playerCargo,
      wind,
      envSim,
      world,
      aiAgents,
      convoys,
      floatingChests,
      cameraDirector,
    } = this.sources;

    const store = useGameStore.getState();
    const prof = store.profile;
    const spec = SHIP_SPECS[shipSim.shipClass];
    const hullMul = [1, 1.25, 1.55][prof.upgrades.hull] ?? 1;
    const maxHullHp = Math.round(spec.maxHullHp * hullMul);

    const portCooling = playerCombat.portCooldown > 0.01;
    const stbdCooling = playerCombat.starboardCooldown > 0.01;

    // Detect meaningful discrete state changes that warrant immediate HUD updates
    const stateChanged =
      Math.abs(playerCombat.hullHp - this.prevHull) >= 1 ||
      playerCargo.carriedChests !== this.prevCargoCount ||
      playerCombat.selectedAmmo !== this.prevAmmo ||
      shipSim.sailLevel !== this.prevSailLevel ||
      shipSim.anchorDropped !== this.prevAnchored ||
      portCooling !== this.prevPortCooling ||
      stbdCooling !== this.prevStbdCooling;

    this.elapsedSinceEmit += frameDt;
    if (!stateChanged && this.elapsedSinceEmit < HUD_INTERVAL_SEC) {
      return;
    }
    this.elapsedSinceEmit = 0;

    this.prevHull = playerCombat.hullHp;
    this.prevCargoCount = playerCargo.carriedChests;
    this.prevAmmo = playerCombat.selectedAmmo;
    this.prevSailLevel = shipSim.sailLevel;
    this.prevAnchored = shipSim.anchorDropped;
    this.prevPortCooling = portCooling;
    this.prevStbdCooling = stbdCooling;

    // 1. Proximity checks: Ports, Safe Zones, Islands & Discovery
    let nearPortName: string | null = null;
    let inSafeZone = false;
    let nearIslandName: string | null = null;
    let nearIslandTier: IslandTier | null = null;

    const canNotify = store.screen === 'PLAYING' && cameraDirector.mode !== 'CUTSCENE';

    for (let i = 0; i < world.islands.length; i++) {
      const isl = world.islands[i];
      const distCenter = Math.hypot(shipSim.x - isl.x, shipSim.z - isl.z);

      if (distCenter <= isl.reefRadius + 90) {
        nearIslandName = isl.name;
        nearIslandTier = classifyIslandTier(isl);
        if (canNotify && !prof.discoveredIslandIds.includes(isl.id)) {
          store.updateProfile((p) => ({
            ...p,
            discoveredIslandIds: p.discoveredIslandIds.includes(isl.id)
              ? p.discoveredIslandIds
              : [...p.discoveredIslandIds, isl.id],
          }));
          gameBus.emit('ui:notify', {
            dedupeKey: `discover:${isl.id}`,
            category: 'success',
            title: 'ISLAND DISCOVERED',
            detail: `${isl.name} (${nearIslandTier.toUpperCase()} ISLE)`,
          });
        }
      }

      if (isl.hasPort) {
        const distPort = Math.hypot(shipSim.x - isl.portX, shipSim.z - isl.portZ);
        if (distPort <= isl.portDockRadius) {
          nearPortName = isl.name;
        }
        if (distPort <= isl.portDockRadius * 1.45) {
          inSafeZone = true;
        }
      }
    }

    if (canNotify) {
      if (inSafeZone && nearPortName && this.prevSafeZonePort !== nearPortName) {
        gameBus.emit('ui:notify', {
          dedupeKey: `safezone:${nearPortName}`,
          category: 'info',
          title: 'ENTERED SAFE ZONE',
          detail: `${nearPortName} harbor — press [F] to extract gold & repair.`,
        });
      }
    }
    this.prevSafeZonePort = inSafeZone ? nearPortName : null;

    // 2. Enemy target & Convoy threat checks + dynamic minimap blips
    let nearestEnemy: EnemyTargetInfo | null = null;
    let bestEnemyDist = 340;
    this.blipsBuffer.length = 0;

    for (let i = 0; i < aiAgents.length; i++) {
      const ai = aiAgents[i];
      if (ai.combat.sunk) continue;
      this.blipsBuffer.push({ x: ai.sim.x, z: ai.sim.z, kind: ai.role });

      const dist = Math.hypot(ai.sim.x - shipSim.x, ai.sim.z - shipSim.z);
      const isHostileOrEngaged = ai.role !== 'merchant' || ai.alertTimer > 0;
      if (isHostileOrEngaged && dist < bestEnemyDist) {
        bestEnemyDist = dist;
        const aiSpec = SHIP_SPECS[ai.sim.shipClass];
        nearestEnemy = {
          id: ai.id,
          role: ai.role,
          shipClass: ai.sim.shipClass,
          hullHp: ai.combat.hullHp,
          maxHullHp: aiSpec.maxHullHp,
          distanceM: dist,
          state: ai.state,
        };
      }
    }

    const remotes = this.sources.getRemoteShips?.() ?? [];
    for (let i = 0; i < remotes.length; i++) {
      const r = remotes[i];
      this.blipsBuffer.push({ x: r.x, z: r.z, kind: 'player' });
      const dist = Math.hypot(r.x - shipSim.x, r.z - shipSim.z);
      if (dist < bestEnemyDist) {
        bestEnemyDist = dist;
        nearestEnemy = {
          id: r.id,
          role: 'hunter',
          label: r.name,
          shipClass: r.shipClass,
          hullHp: r.hullHp,
          maxHullHp: r.maxHullHp,
          distanceM: dist,
          state: r.spawnProtectionSec > 0 ? 'SHIELDED' : 'RIVAL',
        };
      }
    }

    let convoyUnderAttack = false;
    for (const c of convoys.values()) {
      if (c.threatActive && c.threatTimer > 0) {
        convoyUnderAttack = true;
        break;
      }
    }

    if (canNotify) {
      if (nearestEnemy && nearestEnemy.distanceM < 220 && this.prevEnemyId !== nearestEnemy.id) {
        gameBus.emit('ui:notify', {
          dedupeKey: `enemy:${nearestEnemy.id}`,
          category: 'combat',
          title: 'ENEMY SHIP SPOTTED',
          detail: `${nearestEnemy.role.toUpperCase()} ${SHIP_SPECS[nearestEnemy.shipClass].name} at ${Math.round(nearestEnemy.distanceM)}m`,
        });
      }
      this.prevEnemyId = nearestEnemy && nearestEnemy.distanceM < 260 ? nearestEnemy.id : null;

      if (convoyUnderAttack && !this.prevConvoyAttack) {
        gameBus.emit('ui:notify', {
          dedupeKey: 'convoy:attack',
          category: 'combat',
          title: 'CONVOY UNDER ATTACK',
          detail: 'Escorts are intercepting the threat.',
        });
      }
      this.prevConvoyAttack = convoyUnderAttack;

      const isCritical = !playerCombat.sunk && playerCombat.hullHp / maxHullHp < 0.28;
      if (isCritical && !this.prevCritical) {
        gameBus.emit('ui:notify', {
          dedupeKey: 'hull:critical',
          category: 'critical',
          title: 'HULL CRITICAL',
          detail: 'Press [R] for emergency repairs or make for port!',
          persistent: true,
        });
      } else if (!isCritical && this.prevCritical) {
        notificationManager.dismiss('hull:critical');
      }
      this.prevCritical = isCritical;

      const maxCargo = SHIP_CARGO_CAPACITY[shipSim.shipClass];
      const isFull = playerCargo.carriedChests >= maxCargo;
      if (isFull && !this.prevCargoFull) {
        gameBus.emit('ui:notify', {
          dedupeKey: 'cargo:full',
          category: 'warning',
          title: 'CARGO HOLD FULL',
          detail: `Deck holds ${maxCargo}/${maxCargo} chests. Extract at a Friendly Port!`,
        });
      }
      this.prevCargoFull = isFull;
    }

    // 3. Chest blips & harpoon range count
    let nearbyChestCount = 0;
    for (let i = 0; i < floatingChests.length; i++) {
      const c = floatingChests[i];
      if (c.collected || c.ttlSeconds <= 0) continue;
      this.blipsBuffer.push({ x: c.x, z: c.z, kind: 'chest' });
      if (Math.hypot(c.x - shipSim.x, c.z - shipSim.z) <= HARPOON_RADIUS) {
        nearbyChestCount++;
      }
    }

    const reloadMul = [1, 0.85, 0.72][prof.upgrades.cannons] ?? 1;
    const rawDeg = (-(shipSim.yaw * 180) / Math.PI) % 360;
    const headingDeg = (rawDeg + 360) % 360;

    const life = this.sources.getLifeState?.() ?? {
      lifeState: playerCombat.sunk ? 'sinking' : 'alive',
      respawnSec: 0,
      spawnProtectionSec: 0,
      sunkBy: null,
    }

    gameBus.emit('hud:snapshot', {
      shipName: prof.shipName || getDefaultShipName(shipSim.shipClass),
      shipClass: shipSim.shipClass,
      shipLevel: getShipLevel(prof.upgrades),
      hullHp: playerCombat.hullHp,
      maxHullHp,
      sailHp: playerCombat.sailHp,
      maxSailHp: spec.maxSailHp,
      floodKg: playerCombat.floodWaterKg,
      timber: playerCombat.timber,
      speedMs: Math.abs(shipSim.forwardSpeed),
      sailLevel: shipSim.sailLevel,
      anchorDropped: shipSim.anchorDropped,
      anchorRaising: shipSim.anchorRaising,
      selectedAmmo: playerCombat.selectedAmmo,
      portCooldown: playerCombat.portCooldown,
      starboardCooldown: playerCombat.starboardCooldown,
      reloadTimeSec: spec.reloadTimeSec * reloadMul,
      shipX: shipSim.x,
      shipZ: shipSim.z,
      shipYaw: shipSim.yaw,
      headingDeg,
      windAngleRad: wind.angleRad,
      windStrength: wind.strength,
      pointOfSailFactor: shipSim.pointOfSailFactor,
      waterDepth: shipSim.waterDepth,
      isDraftDanger: shipSim.waterDepth < spec.draftMeters + 0.5,
      carriedChests: playerCargo.carriedChests,
      maxCargo: SHIP_CARGO_CAPACITY[shipSim.shipClass],
      carriedGold: playerCargo.carriedGold,
      carriedMassKg: playerCargo.carriedMassKg,
      bankedGold: playerCargo.bankedGold,
      carriedItems: playerCargo.chests,
      nearbyChestCount,
      nearPortName,
      nearIslandName,
      nearIslandTier,
      inSafeZone,
      convoyUnderAttack,
      nearestEnemy,
      statusMessage: playerCargo.lastActionMessage,
      weather: envSim.weather,
      timeOfDay: envSim.timeOfDay,
      cameraPreset: cameraDirector.preset,
      blips: this.blipsBuffer,
      ...life
    });
  }

  public dispose(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }
}
