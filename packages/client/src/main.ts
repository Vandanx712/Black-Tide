import './style.css'
import * as THREE from "three"
import { Engine } from './engine/Engine'
import { assetManager } from './engine/AssetManager'
import { DebugOverlay } from './engine/DebugOverLay'
import { ShipView } from './world/ShipView'
import { OceanMesh } from './world/OceanMesh'
import { InputManager } from './engine/InputManager'
import {
  SHIP_SPECS,
  type ShipClassId,
  createWindState,
  createShipSimState,
  stepSailLevel,
  stepShipPhysics,
  toggleAnchor,
  type ShipInput,
  createArchipelago,
  createEnvironmentState,
  stepEnvironmentSimulation,
  createShipBuoyancyState,
  stepShipBuoyancy,
  createProjectilePool,
  createShipCombatState,
  fireBroadside,
  resolveShipRamming,
  stepCombatSimulation,
  triggerEmergencyRepair,
  type Broadside,
  type CombatEventCallbacks,
  type CombatTarget,
  createPlayerCargoState,
  dropPlayerCargoOnSink,
  extractAtPort,
  spawnLootFromShip,
  stepFloatingChests,
  tryHarpoonChests,
  type FloatingChest,
  type LootDropProfile,
  buildPatrolRoute,
  createAIShipAgent,
  createConvoyState,
  stepAIShip,
  updateConvoySharedThreats,
  applyAuthoritativeEnvironmentSnapshot,
  GRAVITY,
  type AIRole,
  type AIShipAgent,
  type ConvoyState,
  type FormationOffset,
  SIM_FIXED_DT,
  type ShipLifeState,
} from '@black-tide/shared'
import { CameraDirector } from './engine/CameraDirector'
import { ArchipelagoView } from './world/ArchipelagoView'
import { SkyWeatherSystem } from './world/SkyWeatherSystem'
import { OceanSimulation } from './world/environment/ocean/OceanSimulation'
import { BallisticsPool } from './world/BallisticsPool'
import { AudioSystem } from './engine/AudioSystem'
import { LootView } from './world/LootView'
import { mountGameUI } from './ui/mountUI'
import { gameBus } from './engine/EventBus';
import { getDefaultShipName, SHIP_PRICES, UPGRADE_TIERS, useGameStore } from './store/useGameStore';
import { GameStateAdapter } from './ui/core/GameStateAdapter';
import { NetworkClient, normalizeWsUrl } from './net/NetworkClient'
import { RemoteShipsManager } from './net/RemoteShipsManager'
import { apiBuyOrSelectShip, apiBuyUpgrade, fetchMyProfile } from './net/apiClient'
import { pushKillFeed, triggerDamageFlash, triggerHitmarker } from './ui/hud/CombatFeedback'

const app = document.getElementById("app")
if (!app) throw new Error("Missing #app container")

const urlParams = new URLSearchParams(window.location.search);
const shardFromUrl = urlParams.get('ws') ?? urlParams.get('shard');
let isMultiplayer = urlParams.get('mp') === '1' || Boolean(urlParams.get('shard'));
const playerName = urlParams.get('name') ?? `Captain-${Math.floor(Math.random() * 900 + 100)}`;
const netClient = new NetworkClient();
let localLifeState: ShipLifeState = 'alive';
let spectatingKiller = false;
let localRespawnSec = 0;
let localSpawnShieldSec = 0;
let localSunkBy: string | null = null;
let lastSnapshotTick = -1;
let hasInitialNetShip = false;

if (shardFromUrl) {
  useGameStore.getState().updateLobby({ serverUrl: shardFromUrl });
}

function clearOfflineAiFleet(): void {
  for (const entry of aiFleet) {
    engine.scene.remove(entry.view.root);
    entry.view.dispose();
  }
  aiFleet.length = 0;
  aiAgents.length = 0;
  agentById.clear();
  convoys.clear();
  combatTargets.length = 1;
}

function connectToMultiplayer(rawWsUrl: string): void {
  const wsUrl = normalizeWsUrl(rawWsUrl);
  isMultiplayer = true;
  clearOfflineAiFleet();
  lastSnapshotTick = -1;
  hasInitialNetShip = false;

  const st = useGameStore.getState();
  const displayName = st.auth.user?.username ?? (urlParams.get('name') ?? st.profile.captainName ?? playerName);
  st.updateLobby({
    status: 'connecting',
    serverUrl: wsUrl,
    statusDetail: `Dialing ${wsUrl}...`,
    peers: [],
  });

  netClient.connect(wsUrl, displayName, st.profile.shipClass, st.auth.token, {
    onWelcome: (id, seed) => {
      useGameStore.getState().updateLobby({
        status: 'connected',
        statusDetail: `Connected as ${displayName} (${id}, seed ${seed}).`,
      });
    },
    onError: (msg) => {
      useGameStore.getState().updateLobby({
        status: 'unavailable',
        statusDetail: `Server error: ${msg}`,
      });
    },
    onEvent: (ev) => {
      const myName = displayName;
      if (ev.kind === 'sink' && ev.targetName) {
        pushKillFeed(ev.actorName, ev.targetName, ev.cause ?? 'broadside');
      } else if (ev.kind === 'hit') {
        if (ev.actorName === myName) triggerHitmarker();
        if (ev.targetName === myName) triggerDamageFlash();
      } else if (ev.kind === 'respawn' && ev.portName) {
        gameBus.emit('ui:notify', {
          dedupeKey: 'player:respawn',
          category: 'success',
          title: `RESPAWNED AT ${ev.portName.toUpperCase()}`,
          detail: '5s Safe Harbor Shield active.',
        });
      }
    },
    onClose: () => {
      if (useGameStore.getState().lobby.status === 'connected' || useGameStore.getState().lobby.status === 'connecting') {
        useGameStore.getState().updateLobby({
          status: 'unavailable',
          statusDetail: 'Multiplayer server unavailable or disconnected.',
          peers: [],
        });
      }
    },
  });
}

function disconnectFromMultiplayer(): void {
  netClient.dispose();
  remoteShips.dispose();
  isMultiplayer = false;
  lastSnapshotTick = -1;
  hasInitialNetShip = false;
  useGameStore.getState().updateLobby({
    status: 'disconnected',
    statusDetail: 'Disconnected from server.',
    peers: [],
  });
}

let debugOverlay: DebugOverlay
void assetManager.preload(['/assets/models/shp_sloop.glb'])
const ship = new ShipView(useGameStore.getState().profile.shipClass)
const shipBuoyancy = createShipBuoyancyState()
ship.root.rotation.order = 'YXZ';

const input = new InputManager()
const mouseNdc = new THREE.Vector2(0, 0);
const sphereGeo = new THREE.SphereGeometry(0.35, 12, 12);
const sphereMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
const bowSphere = new THREE.Mesh(sphereGeo, sphereMat);
const sternSphere = new THREE.Mesh(sphereGeo, sphereMat);
const portSphere = new THREE.Mesh(sphereGeo, sphereMat);
const starboardSphere = new THREE.Mesh(sphereGeo, sphereMat);

const buoyancyGroup = new THREE.Group();
buoyancyGroup.add(bowSphere, sternSphere, portSphere, starboardSphere);

const wind = createWindState(Math.PI * 0.25, 1.0);
const envSim = createEnvironmentState('TradeWind', 0.38);
const oceanSim = new OceanSimulation();
const shipSim = createShipSimState('sloop');
const world = createArchipelago(1715)
const shipInput: ShipInput = { steer: 0 };
const playerCargo = createPlayerCargoState();
const floatingChests: FloatingChest[] = [];
const reconcileSim = createShipSimState(shipSim.shipClass);
let pendingSailDelta: -1 | 0 | 1 | undefined;
let pendingAnchorToggle = false;
let aimedBroadside: Broadside = 1;
let prevLightningFlash = 0;
let playerCargoDroppedOnSink = false;
let playerRespawnTimer = 0;

function isPlayingUnlocked(): boolean {
  const st = useGameStore.getState();
  return st.screen === 'PLAYING' && !st.drydockOpen && !playerCombat.sunk;
}

function firePlayerBroadside(side: Broadside): void {
  if (!isPlayingUnlocked() || cameraDirector.mode === 'CUTSCENE') return;
  if (isMultiplayer) {
    netClient.sendInput({ fireSide: side });
    return;
  }
  const fired = fireBroadside(
    shipSim,
    playerCombat,
    side,
    shipBuoyancy.roll,
    shipBuoyancy.y,
    projectilePool,
    combatEvents
  );
  if (fired) {
    cameraDirector.addTrauma(0.28);
  }
}

window.addEventListener('mousemove', (e) => {
  mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && isMultiplayer && localLifeState !== 'alive' && localSunkBy) {
    e.preventDefault()
    spectatingKiller = !spectatingKiller
  }
})

// 2. Register discrete one-shot actions (W / S sails, Space anchor)
input.onPress('KeyW', () => {
  if (!isPlayingUnlocked()) return;
  stepSailLevel(shipSim, 1);
  if (isMultiplayer) pendingSailDelta = 1
});
input.onPress('KeyS', () => {
  if (!isPlayingUnlocked()) return;
  stepSailLevel(shipSim, -1);
  if (isMultiplayer) pendingSailDelta = -1
});
input.onPress('Space', () => {
  if (!isPlayingUnlocked()) return;
  toggleAnchor(shipSim);
  if (isMultiplayer) pendingAnchorToggle = true
  audio.playAnchorChain(shipSim.anchorDropped && !shipSim.anchorRaising);
});
input.onPress('KeyC', () => { if (useGameStore.getState().screen === 'PLAYING') cameraDirector.togglePreset(); });
input.onPress('KeyP', () => { if (isPlayingUnlocked()) cameraDirector.playIntroCutscene(shipSim.x, shipSim.z, shipSim.yaw); });
input.onPress('KeyQ', () => firePlayerBroadside(-1));
input.onPress('KeyE', () => firePlayerBroadside(1));
input.onPress('Digit1', () => {
  if (!isPlayingUnlocked()) return;
  if (isMultiplayer) netClient.sendInput({ ammoType: "roundshot" });
  else playerCombat.selectedAmmo = 'roundshot';
});
input.onPress('Digit2', () => {
  if (!isPlayingUnlocked()) return;
  if (isMultiplayer) netClient.sendInput({ ammoType: "chainshot" });
  else playerCombat.selectedAmmo = 'chainshot';
});
input.onPress('Digit3', () => {
  if (!isPlayingUnlocked()) return;
  if (isMultiplayer) netClient.sendInput({ ammoType: "grapeshot" });
  else playerCombat.selectedAmmo = 'grapeshot';
});
input.onPress('KeyR', () => {
  if (!isPlayingUnlocked()) return;
  if (isMultiplayer) netClient.sendInput({ repair: true });
  else triggerEmergencyRepair(shipSim, playerCombat);
});
input.onPress('Escape', () => {
  const st = useGameStore.getState();
  if (st.drydockOpen) {
    gameBus.emit('ui:toggleDrydock', false);
  } else if (st.screen === 'SHIPYARD') {
    gameBus.emit('ui:setScreen', 'MAIN_MENU');
  } else if (st.screen === 'PLAYING') {
    gameBus.emit('ui:openPauseTab', 'overview');
    gameBus.emit('ui:setScreen', 'PAUSED');
  } else if (st.screen === 'PAUSED') {
    gameBus.emit('ui:setScreen', 'PLAYING');
  }
});
input.onPress('KeyM', () => {
  const st = useGameStore.getState();
  if (st.drydockOpen) return;
  if (st.screen === 'PLAYING') {
    gameBus.emit('ui:openPauseTab', 'map');
    gameBus.emit('ui:setScreen', 'PAUSED');
  } else if (st.screen === 'PAUSED' && st.pauseTab === 'map') {
    gameBus.emit('ui:setScreen', 'PLAYING');
  } else if (st.screen === 'PAUSED') {
    gameBus.emit('ui:openPauseTab', 'map');
  }
});

function resetPlayerAtSafeWater(): void {
  const spec = SHIP_SPECS[shipSim.shipClass];
  const hullMul = [1, 1.25, 1.55][useGameStore.getState().profile.upgrades.hull] ?? 1;
  playerCombat.hullHp = Math.round(spec.maxHullHp * hullMul);
  playerCombat.sailHp = spec.maxSailHp;
  playerCombat.leakRateKgPerSec = 0;
  playerCombat.floodWaterKg = 0;
  playerCombat.timber = 6;
  playerCombat.sunk = false;
  playerCombat.sinkProgress = 0;
  playerCargoDroppedOnSink = false;
  playerRespawnTimer = 0;
}

input.onPress('KeyF', () => {
  if (!isPlayingUnlocked()) return;
  if (isMultiplayer) {
    if (!playerCombat.sunk) netClient.sendInput({ harpoon: true })
    return
  }
  const port = ArchipelagoView.findPortAt(world, shipSim.x, shipSim.z);
  if (port) {
    const banked = extractAtPort(playerCargo, port.name);
    if (banked > 0) {
      useGameStore.getState().updateProfile((p) => ({
        ...p,
        bankedGold: playerCargo.bankedGold,
      }));
    }
    resetPlayerAtSafeWater();
    gameBus.emit('ui:notify', {
      dedupeKey: `port:repair:${port.id}`,
      category: 'success',
      title: banked > 0 ? 'PLUNDER EXTRACTED' : 'SHIP REPAIRED',
      detail: banked > 0 ? `+${banked.toLocaleString()}g banked at ${port.name}.` : `Hull & timber restored at ${port.name}.`,
    });
  } else if (!playerCombat.sunk) {
    const prevGold = playerCargo.carriedGold;
    const scooped = tryHarpoonChests(playerCargo, floatingChests, shipSim.x, shipSim.z, shipSim.shipClass);
    if (scooped > 0) {
      gameBus.emit('ui:notify', {
        dedupeKey: 'loot:harpoon',
        category: 'success',
        title: `HAULED ${scooped} CHEST${scooped > 1 ? 'S' : ''}`,
        detail: `+${(playerCargo.carriedGold - prevGold).toLocaleString()}g added to hold.`,
      });
    }
  }
});

const tmpArrowDir = new THREE.Vector3(0, 0, -1);

const vectorsGroup = new THREE.Group();
const headingArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 10, 0xffffff, 1.4, 0.8);
const velocityArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 1, 0x22ff66, 1.4, 0.8);
const windArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 8, 0xffdd33, 1.4, 0.8);
const keelArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, 0xff3344, 1.2, 0.7);


const engine = new Engine(app, {
  onBeforeFrame: () => debugOverlay.stats.begin(),
  onFixedUpdate: (dt) => {
    // 1. Authoritative environment & wind step (shared between physics, buoyancy & ocean)
    stepEnvironmentSimulation(envSim, wind, dt);
    if (debugOverlay.state.overrideWindStrength) {
      wind.strength = debugOverlay.state.windStrength;
    }
    const activeWaveScale = debugOverlay.state.overrideWaveScale
      ? debugOverlay.state.waveScale
      : envSim.waveScale;
    oceanSim.syncParameters(wind.angleRad, wind.strength, activeWaveScale, envSim.stormIntensity);

    // 2. Read continuous steering input (+1 Left / -1 Right)
    if (isPlayingUnlocked()) {
      const steerLeft = input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0;
      const steerRight = input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0;
      shipInput.steer = steerLeft - steerRight;
    } else {
      shipInput.steer = 0;
    }

    if (isMultiplayer) {
      if (!playerCombat.sunk) {
        const spec = SHIP_SPECS[shipSim.shipClass];
        stepShipPhysics(
          shipSim, shipInput, wind, dt,
          playerCombat.floodWaterKg,
          playerCombat.sailHp / spec.maxSailHp,
          world
        );
        netClient.pushFrameInput(shipInput.steer, {
          sailDelta: pendingSailDelta,
          toggleAnchor: pendingAnchorToggle || undefined,
        });
      }
      pendingSailDelta = undefined;
      pendingAnchorToggle = false;
      const snap = netClient.latestSnapshot;
      if (snap) {
        const isNewSnapshot = snap.tick !== lastSnapshotTick;
        if (isNewSnapshot) {
          lastSnapshotTick = snap.tick;
          if (useGameStore.getState().screen === 'LOBBY') {
            const peers = snap.ships
              .filter((s) => s.id !== netClient.playerId)
              .map((s) => ({ id: s.id, name: s.name, shipClass: s.shipClass }));
            useGameStore.getState().updateLobby({ peers });
          }
          const clientSimTime = envSim.simTime;
          applyAuthoritativeEnvironmentSnapshot(envSim, wind, snap.env);
          const timeDiff = snap.env.timestamp - clientSimTime;
          envSim.simTime = Math.abs(timeDiff) > 0.25
            ? snap.env.timestamp
            : clientSimTime + timeDiff * 0.15;
          const syncedWaveScale = debugOverlay.state.overrideWaveScale
            ? debugOverlay.state.waveScale
            : envSim.waveScale;
          oceanSim.syncParameters(wind.angleRad, wind.strength, syncedWaveScale, envSim.stormIntensity);
        }

        const myNet = snap.ships.find((s) => s.id === netClient.playerId);
        if (isNewSnapshot && myNet) {
          netClient.acknowledgeSeq(myNet.lastProcessedSeq);

          // Start reconcileSim from authoritative server state
          reconcileSim.shipClass = myNet.shipClass;
          reconcileSim.x = myNet.x;
          reconcileSim.z = myNet.z;
          reconcileSim.yaw = myNet.yaw;
          reconcileSim.vx = myNet.vx;
          reconcileSim.vz = myNet.vz;
          reconcileSim.angularVel = myNet.angularVel;
          reconcileSim.sailLevel = myNet.sailLevel;
          reconcileSim.rudderAngle = myNet.rudderAngle;
          reconcileSim.anchorDropped = myNet.anchorDropped;
          reconcileSim.anchorRaising = myNet.anchorRaising;

          const justSank = localLifeState === 'alive' && myNet.lifeState !== 'alive';
          const justRespawned = localLifeState !== 'alive' && myNet.lifeState === 'alive';

          localLifeState = myNet.lifeState;
          localRespawnSec = myNet.respawnSec;
          localSpawnShieldSec = myNet.spawnProtectionSec;
          localSunkBy = myNet.sunkBy ?? null;

          if (justSank) {
            spectatingKiller = false;
            cameraDirector.setDeathMode(true);
            cameraDirector.addTrauma(0.95);
            engine.triggerHitStop(0.55, 0.4);
            gameBus.emit('ui:notify', {
              dedupeKey: 'player:sunk',
              category: 'critical',
              title: 'VESSEL SUNK',
              detail: localSunkBy ? `Sunk by ${localSunkBy}!` : 'All hands lost at sea.',
            });
            audio.setSubmergedMuffle(true)
            audio.playShipSunk()
          } else if (justRespawned) {
            spectatingKiller = false
            shipSim.x = myNet.x;
            shipSim.z = myNet.z;
            shipSim.yaw = myNet.yaw;
            shipSim.vx = 0;
            shipSim.vz = 0;
            shipSim.sailLevel = myNet.sailLevel;
            shipBuoyancy.initialized = false;
            cameraDirector.setDeathMode(false);
            cameraDirector.snapTo(myNet.x, 0, myNet.z, myNet.yaw);
            ocean.follow(myNet.x, myNet.z);
            gameBus.emit('ui:notify', {
              dedupeKey: 'player:respawn',
              category: 'success',
              title: 'VESSEL RECOMMISSIONED',
              detail: '5s Safe Harbor Shield active.',
            });
            audio.setSubmergedMuffle(false)
            audio.playRespawnHorn()
          }

          // Replay unacknowledged inputs on top of server state
          const sailRatio = myNet.sailHp / myNet.maxSailHp;
          for (let i = 0; i < netClient.pendingInputs.length; i++) {
            const inp = netClient.pendingInputs[i];
            if (inp.sailDelta === 1 || inp.sailDelta === -1) stepSailLevel(reconcileSim, inp.sailDelta);
            if (inp.toggleAnchor) toggleAnchor(reconcileSim);
            stepShipPhysics(reconcileSim, { steer: inp.steer }, wind, SIM_FIXED_DT, 0, sailRatio, world);
          }

          // Sync authoritative velocities/rigging, and smoothly blend any small positional error
          shipSim.vx = reconcileSim.vx;
          shipSim.vz = reconcileSim.vz;
          shipSim.angularVel = reconcileSim.angularVel;
          shipSim.sailLevel = reconcileSim.sailLevel;
          shipSim.rudderAngle = reconcileSim.rudderAngle;
          shipSim.anchorDropped = reconcileSim.anchorDropped;
          shipSim.anchorRaising = reconcileSim.anchorRaising;
          shipSim.forwardSpeed = reconcileSim.forwardSpeed;

          const err = Math.hypot(reconcileSim.x - shipSim.x, reconcileSim.z - shipSim.z);
          const corr = err > 8 || !hasInitialNetShip ? 1.0 : 0.25;
          hasInitialNetShip = true;
          shipSim.x += (reconcileSim.x - shipSim.x) * corr;
          shipSim.z += (reconcileSim.z - shipSim.z) * corr;
          let dYaw = ((reconcileSim.yaw - shipSim.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (dYaw < -Math.PI) dYaw += Math.PI * 2;
          shipSim.yaw += dYaw * corr;
        }

        if (myNet) {
          if (snap.self) {
            playerCombat.portCooldown = snap.self.portCooldown;
            playerCombat.starboardCooldown = snap.self.starboardCooldown;
            playerCombat.timber = snap.self.timber;
            playerCombat.floodWaterKg = snap.self.floodKg;
            playerCargo.carriedChests = snap.self.carriedChests;
            playerCargo.carriedGold = snap.self.carriedGold;
            playerCargo.bankedGold = useGameStore.getState().profile.bankedGold;
          }

          playerCombat.hullHp = myNet.hullHp;
          playerCombat.sailHp = myNet.sailHp;
          playerCombat.sunk = myNet.sunk;
          playerCombat.selectedAmmo = myNet.ammoType;
          playerCombat.sinkProgress = myNet.sunk
            ? Math.min(1, playerCombat.sinkProgress + dt * 0.25)
            : 0;

          const spec = SHIP_SPECS[shipSim.shipClass];
          stepShipBuoyancy(
            shipBuoyancy, shipSim, spec, wind,
            envSim.simTime, oceanSim.waveScale, dt, oceanSim.waves,
            0
          );
          ocean.follow(shipSim.x, shipSim.z);
          ship.root.position.set(shipSim.x, shipBuoyancy.y, shipSim.z);
          ship.root.rotation.set(
            shipBuoyancy.pitch,
            shipSim.yaw,
            shipBuoyancy.roll + shipSim.turnHeel + playerCombat.recoilRollOffset
          );
          ship.setRudderAngle(shipSim.rudderAngle);
          ship.setSailDeployment(shipSim.sailLevel, dt);
          ship.setDamageVisuals(playerCombat.sailHp / spec.maxSailHp, playerCombat.sinkProgress);
          ship.setSpawnShield(localSpawnShieldSec, dt);
          ship.updateSailingVfx(
            shipSim.forwardSpeed,
            shipSim.yaw,
            wind.angleRad,
            wind.strength,
            shipSim.pointOfSailFactor,
            dt,
            playerCombat.sunk
          );
          cameraDirector.setSpeedMs(playerCombat.sunk ? 0 : Math.abs(shipSim.forwardSpeed));

        }

        const lanternFactor = Math.max(skyWeather.nightFactor, skyWeather.weather === 'StormSquall' ? 0.8 : 0);
        remoteShips.syncFromSnapshot(
          snap.ships, netClient.playerId, snap.tick, wind,
          envSim.simTime, oceanSim.waveScale, oceanSim.waves, lanternFactor, dt
        );

        // Fix 2b: Sync projectiles on new snapshot; integrate ballistic arc smoothly at 60Hz between snapshots
        if (isNewSnapshot) {
          for (let i = 0; i < projectilePool.items.length; i++) {
            const src = snap.projectiles[i];
            const dst = projectilePool.items[i];
            if (src) {
              dst.active = true;
              dst.ownerId = src.ownerId;
              dst.ammoType = src.ammoType;
              dst.x = src.x;
              dst.y = src.y;
              dst.z = src.z;
              dst.vx = src.vx;
              dst.vy = src.vy;
              dst.vz = src.vz;
            } else {
              dst.active = false;
            }
          }
          projectilePool.activeCount = Math.min(snap.projectiles.length, projectilePool.items.length);
        } else {
          for (let i = 0; i < projectilePool.items.length; i++) {
            const p = projectilePool.items[i];
            if (!p.active) continue;
            p.vy -= GRAVITY * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.z += p.vz * dt;
          }
        }
      }
      return;
    }

    const spec = SHIP_SPECS[shipSim.shipClass];
    stepShipPhysics(
      shipSim,
      shipInput,
      wind,
      dt,
      playerCombat.floodWaterKg + playerCargo.carriedMassKg,
      playerCombat.sailHp / spec.maxSailHp,
      world
    );

    // 3. Synchronized 4-point wave buoyancy with ship inertia, flood & cargo draft
    stepShipBuoyancy(
      shipBuoyancy,
      shipSim,
      spec,
      wind,
      envSim.simTime,
      oceanSim.waveScale,
      dt,
      oceanSim.waves,
      ((playerCombat.floodWaterKg + playerCargo.carriedMassKg * 0.65) / 24_000) * 1.5
    );

    ocean.follow(shipSim.x, shipSim.z);

    ship.root.position.set(shipSim.x, shipBuoyancy.y, shipSim.z);
    ship.root.rotation.set(
      shipBuoyancy.pitch,
      shipSim.yaw,
      shipBuoyancy.roll + shipSim.turnHeel + playerCombat.recoilRollOffset
    );
    ship.setDamageVisuals(playerCombat.sailHp / spec.maxSailHp, playerCombat.sinkProgress);
    ship.setSpawnShield(playerCombat.spawnProtectionSec, dt);
    ship.setDeckChestCount(playerCargo.carriedChests);
    ship.updateSailingVfx(
      shipSim.forwardSpeed,
      shipSim.yaw,
      wind.angleRad,
      wind.strength,
      shipSim.pointOfSailFactor,
      dt,
      playerCombat.sunk
    );
    cameraDirector.setSpeedMs(playerCombat.sunk ? 0 : Math.abs(shipSim.forwardSpeed));

    // Drop carried cargo into sea when player sinks & respawn at open water after sink animation
    if (playerCombat.sunk && !playerCargoDroppedOnSink) {
      playerCargoDroppedOnSink = true;
      const dropped = dropPlayerCargoOnSink(playerCargo, floatingChests, shipSim.x, shipSim.z);
      gameBus.emit('ui:notify', {
        dedupeKey: 'player:sunk',
        category: 'critical',
        title: 'VESSEL SUNK',
        detail: dropped > 0 ? `${dropped} cargo chest(s) cast adrift at wreck site.` : 'Limping back to open sea...',
      });
    }
    if (playerCombat.sunk && playerCombat.sinkProgress >= 1) {
      playerRespawnTimer += dt;
      if (playerRespawnTimer >= 5.0) {
        shipSim.x = 0;
        shipSim.z = 0;
        shipSim.vx = 0;
        shipSim.vz = 0;
        shipSim.angularVel = 0;
        resetPlayerAtSafeWater();
        playerCombat.spawnProtectionSec = 5.0;
      }
    }

    // Advance floating chest despawn timers
    stepFloatingChests(floatingChests, dt);

    // 4. Visual feedback on ship rig (rudder swing + sail furled/battle/full)
    ship.setRudderAngle(shipSim.rudderAngle);
    ship.setSailDeployment(shipSim.sailLevel, dt);

    // 5. Convoy Threat Sharing + AI Fleet FSM + Physics + Loot Drops + Ramming + Swept Ballistics
    for (const convoy of convoys.values()) {
      updateConvoySharedThreats(convoy, aiAgents, shipSim, playerCombat, dt);
    }

    combatTargets[0].y = shipBuoyancy.y;
    for (let i = 0; i < aiFleet.length; i++) {
      const entry = aiFleet[i];
      const ai = entry.agent;
      const aiSpec = SHIP_SPECS[ai.sim.shipClass];
      const convoy = ai.convoyId ? convoys.get(ai.convoyId) : undefined;
      const leader = ai.leaderId ? agentById.get(ai.leaderId) : undefined;

      const prevHull = ai.combat.hullHp;
      const aiInput = stepAIShip(
        ai,
        shipSim,
        playerCombat,
        shipBuoyancy.y,
        entry.buoyancy.y,
        entry.buoyancy.roll,
        wind,
        world,
        projectilePool,
        dt,
        combatEvents,
        { convoy, leader }
      );
      if (ai.combat.hullHp < prevHull) ai.alertTimer = 20;

      stepShipPhysics(
        ai.sim,
        aiInput,
        wind,
        dt,
        ai.combat.floodWaterKg,
        ai.combat.sailHp / aiSpec.maxSailHp,
        world
      );
      stepShipBuoyancy(
        entry.buoyancy,
        ai.sim,
        aiSpec,
        wind,
        envSim.simTime,
        oceanSim.waveScale,
        dt,
        oceanSim.waves,
        (ai.combat.floodWaterKg / 24_000) * 1.6
      );
      entry.view.root.position.set(ai.sim.x, entry.buoyancy.y, ai.sim.z);
      entry.view.root.rotation.set(
        entry.buoyancy.pitch,
        ai.sim.yaw,
        entry.buoyancy.roll + ai.sim.turnHeel + ai.combat.recoilRollOffset
      );
      entry.view.setDamageVisuals(ai.combat.sailHp / aiSpec.maxSailHp, ai.combat.sinkProgress);
      entry.view.setRudderAngle(ai.sim.rudderAngle);
      entry.view.setSailDeployment(ai.sim.sailLevel, dt);
      entry.view.updateSailingVfx(
        ai.sim.forwardSpeed,
        ai.sim.yaw,
        wind.angleRad,
        wind.strength,
        ai.sim.pointOfSailFactor,
        dt,
        ai.combat.sunk
      );
      combatTargets[i + 1].y = entry.buoyancy.y;

      if (ai.combat.sunk && !entry.lootSpawned) {
        entry.lootSpawned = true;
        spawnLootFromShip(
          floatingChests,
          ai.sim.x,
          ai.sim.z,
          entry.lootCount,
          entry.lootGold,
          entry.lootProfile
        );
        cameraDirector.addTrauma(0.55);
        engine.triggerHitStop(0.08, 0.2);
      } else if (ai.combat.sunk && ai.combat.sinkProgress >= 1) {
        entry.respawnTimer += dt;
        if (entry.respawnTimer >= 14) {
          entry.respawnTimer = 0;
          entry.lootSpawned = false;
          ai.sim.x = entry.spawnX;
          ai.sim.z = entry.spawnZ;
          ai.sim.vx = 0;
          ai.sim.vz = 0;
          ai.sim.angularVel = 0;
          ai.combat.hullHp = aiSpec.maxHullHp;
          ai.combat.sailHp = aiSpec.maxSailHp;
          ai.combat.floodWaterKg = 0;
          ai.combat.leakRateKgPerSec = 0;
          ai.combat.sunk = false;
          ai.combat.sinkProgress = 0;
          ai.alertTimer = 0;
          ai.detourWaypoint = null;
        }
      }
    }

    for (let i = 0; i < combatTargets.length; i++) {
      for (let j = i + 1; j < combatTargets.length; j++) {
        const ramSpeed = resolveShipRamming(combatTargets[i], combatTargets[j]);
        if (ramSpeed > 3.5 && (i === 0 || j === 0)) {
          cameraDirector.addTrauma(Math.min(0.9, 0.45 + ramSpeed * 0.04));
          engine.triggerHitStop(0.07, 0.2);
          audio.playWoodHit(
            engine.camera,
            (combatTargets[i].ship.x + combatTargets[j].ship.x) * 0.5,
            shipBuoyancy.y + 1.5,
            (combatTargets[i].ship.z + combatTargets[j].ship.z) * 0.5
          );
        }
      }
    }

    const prevHulls = aiFleet.map((e) => e.agent.combat.hullHp);
    stepCombatSimulation(projectilePool, combatTargets, dt, combatEvents);
    for (let i = 0; i < aiFleet.length; i++) {
      if (aiFleet[i].agent.combat.hullHp < prevHulls[i]) {
        aiFleet[i].agent.alertTimer = 20;
      }
    }

    const pose = shipBuoyancy.pose;
    buoyancyGroup.visible = debugOverlay.state.showBuoyancySpheres;
    bowSphere.position.set(pose.bowX, pose.bowY, pose.bowZ);
    sternSphere.position.set(pose.sternX, pose.sternY, pose.sternZ);
    portSphere.position.set(pose.portX, pose.portY, pose.portZ);
    starboardSphere.position.set(pose.starboardX, pose.starboardY, pose.starboardZ);

    vectorsGroup.visible = debugOverlay.state.showBuoyancySpheres;
    if (vectorsGroup.visible) {
      const originY = shipBuoyancy.y + 2.5;
      vectorsGroup.position.set(shipSim.x, originY, shipSim.z);

      // 1. White = Bow Heading (-Z rotated by yaw)
      tmpArrowDir.set(-Math.sin(shipSim.yaw), 0, -Math.cos(shipSim.yaw)).normalize();
      headingArrow.setDirection(tmpArrowDir);

      // 2. Green = Actual Velocity Vector
      const speed = Math.hypot(shipSim.vx, shipSim.vz);
      velocityArrow.visible = speed > 0.15;
      if (velocityArrow.visible) {
        tmpArrowDir.set(shipSim.vx / speed, 0, shipSim.vz / speed);
        velocityArrow.setDirection(tmpArrowDir);
        velocityArrow.setLength(Math.min(18, speed * 0.9), 1.4, 0.8);
      }

      // 3. Yellow = Wind Direction (placed slightly above mast)
      windArrow.position.set(0, 6, 0);
      tmpArrowDir.set(wind.dirX, 0, wind.dirZ).normalize();
      windArrow.setDirection(tmpArrowDir);
      windArrow.setLength(7 * wind.strength, 1.4, 0.8);

      // 4. Red = Lateral Keel Resistance
      const keelMag = Math.hypot(shipSim.keelForceX, shipSim.keelForceZ);
      keelArrow.visible = keelMag > 0.1;
      if (keelArrow.visible) {
        tmpArrowDir.set(shipSim.keelForceX / keelMag, 0, shipSim.keelForceZ / keelMag);
        keelArrow.setDirection(tmpArrowDir);
        keelArrow.setLength(Math.min(12, keelMag * 0.6), 1.2, 0.7);
      }
    }
  },
  onRender: (_alpha, frameDt) => {
    skyWeather.update(frameDt, shipSim.x, shipSim.z, engine.camera.position, engine.camera);
    const lanternFactor = Math.max(skyWeather.nightFactor, skyWeather.weather === 'StormSquall' ? 0.8 : 0);
    ship.setNightLantern(lanternFactor, true);
    for (let i = 0; i < aiFleet.length; i++) {
      aiFleet[i].view.setNightLantern(lanternFactor, false);
    }
    ocean.syncAtmosphere(skyWeather, wind, oceanSim.waves);
    ocean.update(envSim.simTime, oceanSim.waveScale, debugOverlay.state.oceanWireframe);

    const flash = skyWeather.lightningSystem.flashIntensity;
    if (prevLightningFlash < 0.5 && flash >= 0.85) {
      const lx = skyWeather.lightningSystem.flashLight.position.x;
      const lz = skyWeather.lightningSystem.flashLight.position.z;
      audio.playThunder(
        Math.hypot(lx - shipSim.x, lz - shipSim.z),
        lx,
        lz,
        engine.camera
      );
    }
    prevLightningFlash = flash;
    const killerPose =
      isMultiplayer && localLifeState !== 'alive' && spectatingKiller && localSunkBy
        ? remoteShips.getShipPoseByName(localSunkBy)
        : null;

    cameraDirector.update(
      ship.root,
      killerPose ? killerPose.x : shipSim.x,
      killerPose ? killerPose.y : shipBuoyancy.y,
      killerPose ? killerPose.z : shipSim.z,
      killerPose ? killerPose.yaw : shipSim.yaw,
      envSim.simTime,
      oceanSim.waveScale,
      frameDt,
      oceanSim.waves
    );

    audio.update(
      frameDt,
      wind.strength,
      Math.abs(shipSim.forwardSpeed),
      shipBuoyancy.rollVel,
      envSim.stormIntensity,
      projectilePool.activeCount > 0,
      envSim.rainIntensity,
      engine.camera
    );

    lootView.update(floatingChests, envSim.simTime, oceanSim.waveScale, oceanSim.waves);

    ballisticsPool.updateAimArc(
      useGameStore.getState().screen === 'PLAYING' &&
      !useGameStore.getState().drydockOpen &&
      cameraDirector.mode !== 'CUTSCENE' &&
      !playerCombat.sunk,
      shipSim.x,
      shipBuoyancy.y,
      shipSim.z,
      shipSim.yaw,
      shipSim.vx,
      shipSim.vz,
      shipBuoyancy.roll,
      shipSim.shipClass,
      playerCombat.selectedAmmo,
      aimedBroadside
    );
    ballisticsPool.updateVisuals(projectilePool, frameDt);
    gameStateAdapter.update(frameDt);
  },
  onAfterFrame: () => debugOverlay.stats.end()
})

const cameraDirector = new CameraDirector(engine.camera, engine.renderer.domElement, (active) => {
  engine.timeScale = active ? 0.65 : 1.0
  document.body.classList.toggle("cutscene-active", active)
})

vectorsGroup.add(headingArrow, velocityArrow, windArrow, keelArrow);
engine.scene.add(vectorsGroup);

const archipelagoView = new ArchipelagoView(world);
engine.scene.add(archipelagoView.root);

const savedProfile = useGameStore.getState().profile;
const ocean = new OceanMesh(2600, world, savedProfile.quality)
engine.scene.add(ocean.mesh)

const skyWeather = new SkyWeatherSystem(engine.scene, envSim, wind)
skyWeather.setQuality(savedProfile.quality);
oceanSim.syncFromEnvironment(envSim, wind)
ocean.syncAtmosphere(skyWeather, wind, oceanSim.waves)
ocean.update(envSim.simTime, oceanSim.waveScale)

const audio = new AudioSystem(engine.camera);
audio.volumes.muted = savedProfile.muted;
audio.volumes.master = savedProfile.masterVolume;
audio.volumes.ocean = savedProfile.oceanVolume;
audio.volumes.weather = savedProfile.weatherVolume;
audio.volumes.sfx = savedProfile.sfxVolume;
audio.volumes.music = savedProfile.musicVolume;
audio.syncVolumes();
const projectilePool = createProjectilePool();
const ballisticsPool = new BallisticsPool();
engine.scene.add(ballisticsPool.root);

const combatEvents: CombatEventCallbacks = {
  onMuzzleFire: (x, y, z, dx, dz) => {
    ballisticsPool.spawnMuzzleBurst(x, y, z, dx, dz);
    audio.playCannon(engine.camera, x, y, z);
  },
  onWaterSplash: (x, z) => {
    ballisticsPool.spawnWaterSplash(x, z);
    audio.playSplash(engine.camera, x, z);
  },
  onHullHit: (x, y, z, _ammo, region) => {
    ballisticsPool.spawnHitBurst(x, y, z, region);
    audio.playWoodHit(engine.camera, x, y, z);
    cameraDirector.addTrauma(0.2);
  },
};

engine.renderer.domElement.addEventListener('mousedown', (e) => {
  if (e.button === 0 && cameraDirector.mode !== 'CUTSCENE' && !useGameStore.getState().drydockOpen) {
    firePlayerBroadside(aimedBroadside);
  }
});

const playerCombat = createShipCombatState('player', shipSim.shipClass);
function applySavedUpgradesToPlayer(): void {
  const prof = useGameStore.getState().profile;
  shipSim.shipClass = prof.shipClass;
  ship.setShipClass(prof.shipClass);
  const spec = SHIP_SPECS[prof.shipClass];
  const hullMul = [1, 1.25, 1.55][prof.upgrades.hull] ?? 1;
  playerCombat.hullHp = Math.round(spec.maxHullHp * hullMul);
  playerCombat.sailHp = spec.maxSailHp;
  playerCargo.bankedGold = prof.bankedGold;
}
applySavedUpgradesToPlayer();
const lootView = new LootView();
engine.scene.add(lootView.mesh);

interface FleetEntry {
  agent: AIShipAgent;
  view: ShipView;
  buoyancy: ReturnType<typeof createShipBuoyancyState>;
  lootSpawned: boolean;
  respawnTimer: number;
  lootCount: number;
  lootGold: number;
  lootProfile: LootDropProfile;
  spawnX: number;
  spawnZ: number;
}

const aiFleet: FleetEntry[] = [];
const aiAgents: AIShipAgent[] = [];
const agentById = new Map<string, AIShipAgent>();
const convoys = new Map<string, ConvoyState>();
const combatTargets: CombatTarget[] = [{ ship: shipSim, combat: playerCombat, y: 0 }];

const MERCHANT_LOOT: LootDropProfile = { common: 0.5, rare: 0.38, epic: 0.1, legendary: 0.02 };
const ESCORT_LOOT: LootDropProfile = { common: 0.35, rare: 0.45, epic: 0.18, legendary: 0.02 };
const HUNTER_LOOT: LootDropProfile = { common: 0.2, rare: 0.45, epic: 0.28, legendary: 0.07 };
const GALLEON_LOOT: LootDropProfile = { common: 0.1, rare: 0.3, epic: 0.4, legendary: 0.2 };

function spawnAIShip(
  id: string,
  role: AIRole,
  shipClass: ShipClassId,
  x: number,
  z: number,
  yaw: number,
  sailColorHex: number,
  startIslandIdx: number,
  lootCount: number,
  lootGold: number,
  lootProfile: LootDropProfile,
  convoyId?: string,
  leaderId?: string,
  formationOffset?: FormationOffset
): void {
  const view = new ShipView(shipClass);
  view.root.rotation.order = 'YXZ';
  view.setFactionSailColor(sailColorHex);
  engine.scene.add(view.root);

  const sim = createShipSimState(shipClass);
  sim.x = x;
  sim.z = z;
  sim.yaw = yaw;

  const combat = createShipCombatState(id, shipClass);
  const agent = createAIShipAgent({
    id,
    role,
    sim,
    combat,
    waypoints: buildPatrolRoute(world, startIslandIdx),
    convoyId,
    leaderId,
    formationOffset,
  });

  aiFleet.push({
    agent,
    view,
    buoyancy: createShipBuoyancyState(),
    lootSpawned: false,
    respawnTimer: 0,
    lootCount,
    lootGold,
    lootProfile,
    spawnX: x,
    spawnZ: z,
  });
  aiAgents.push(agent);
  agentById.set(id, agent);
  combatTargets.push({ ship: sim, combat, y: 0 });
}

if (!isMultiplayer) {
  // Convoy 1: Merchant Brigantine + Sloop Escort
  convoys.set('convoy-1', createConvoyState('convoy-1', 'merchant-1', ['escort-1']));
  spawnAIShip('merchant-1', 'merchant', 'brigantine', -60, -95, Math.PI * 0.25, 0xffe8a3, 1, 4, 150, MERCHANT_LOOT, 'convoy-1');
  spawnAIShip('escort-1', 'escort', 'sloop', -95, -115, Math.PI * 0.25, 0x8ec5ff, 1, 2, 120, ESCORT_LOOT, 'convoy-1', 'merchant-1', { right: -36, back: 24 });

  // Convoy 2: Treasure Galleon + Brigantine Escort
  convoys.set('convoy-2', createConvoyState('convoy-2', 'galleon-1', ['escort-2']));
  spawnAIShip('galleon-1', 'merchant', 'galleon', 280, -320, Math.PI * 0.8, 0xffd166, 4, 6, 250, GALLEON_LOOT, 'convoy-2');
  spawnAIShip('escort-2', 'escort', 'brigantine', 245, -295, Math.PI * 0.8, 0x8ec5ff, 4, 3, 160, ESCORT_LOOT, 'convoy-2', 'galleon-1', { right: 44, back: 30 });

  // Independent Pirate Hunter
  spawnAIShip('hunter-1', 'hunter', 'brigantine', 155, 125, -Math.PI * 0.6, 0x4a202a, 3, 3, 200, HUNTER_LOOT);
}

engine.scene.add(ship.root)
engine.scene.add(buoyancyGroup)
const remoteShips = new RemoteShipsManager(engine.scene);

debugOverlay = new DebugOverlay(
  engine,
  ship,
  shipSim,
  wind,
  skyWeather,
  ocean,
  {
    player: playerCombat,
    target: aiFleet[0]?.agent.combat ?? playerCombat,
    pool: projectilePool,
  },
  audio,
  {
    cargo: playerCargo,
    fleet: aiAgents,
  },
  isMultiplayer ? netClient : undefined
)
const gameStateAdapter = new GameStateAdapter({
  world,
  shipSim,
  playerCombat,
  playerCargo,
  wind,
  envSim,
  aiAgents,
  convoys,
  floatingChests,
  cameraDirector,
  projectilePool,
  getLifeState: () =>
    isMultiplayer
      ? {
        lifeState: localLifeState,
        respawnSec: localRespawnSec,
        spawnProtectionSec: localSpawnShieldSec,
        sunkBy: localSunkBy,
      }
      : playerCombat.sunk
        ? {
          lifeState: playerCombat.sinkProgress >= 1 ? 'dead' : 'sinking',
          respawnSec:
            playerCombat.sinkProgress >= 1
              ? Math.max(0, 5.0 - playerRespawnTimer)
              : Math.max(0, (1 - playerCombat.sinkProgress) / 0.25 + 5.0),
          spawnProtectionSec: playerCombat.spawnProtectionSec,
          sunkBy: null,
        }
        : {
          lifeState: 'alive',
          respawnSec: 0,
          spawnProtectionSec: playerCombat.spawnProtectionSec,
          sunkBy: null,
        },
  getRemoteShips: () =>
    isMultiplayer && netClient.latestSnapshot
      ? netClient.latestSnapshot.ships.filter((s) => s.id !== netClient.playerId && !s.sunk)
      : []
});

gameStateAdapter.initWorld();

input.onPress('KeyB', () => {
  if (useGameStore.getState().screen !== 'PLAYING') return;
  const next = !useGameStore.getState().drydockOpen;
  gameBus.emit('ui:toggleDrydock', next);
});

gameBus.on('ui:connectLobby', (url) => {
  connectToMultiplayer(url);
});

gameBus.on('ui:disconnectLobby', () => {
  disconnectFromMultiplayer();
});

gameBus.on('ui:setSail', ({ mode }) => {
  audio.unlock();
  engine.paused = false;

  const st = useGameStore.getState();
  if (mode === 'multiplayer' && !netClient.connected) {
    connectToMultiplayer(st.lobby.serverUrl);
  }

  if (mode === 'new' && !isMultiplayer) {
    shipSim.x = 0;
    shipSim.z = 0;
    shipSim.vx = 0;
    shipSim.vz = 0;
    shipSim.yaw = 0;
    shipSim.angularVel = 0;
    shipSim.sailLevel = 0.5;
    floatingChests.length = 0;
    playerCargo.carriedChests = 0;
    playerCargo.carriedGold = 0;
    playerCargo.carriedMassKg = 0;
    playerCargo.chests.length = 0;
    playerCargo.bankedGold = 0;
    resetPlayerAtSafeWater();
  }
  useGameStore.getState().updateProfile((p) => ({
    ...p,
    lastPlayedIso: new Date().toISOString(),
  }));
  applySavedUpgradesToPlayer();
  gameBus.emit('ui:setScreen', 'PLAYING');
  cameraDirector.playIntroCutscene(shipSim.x, shipSim.z, shipSim.yaw, 2.0);
});

gameBus.on('ui:setScreen', (nextScreen) => {
  engine.paused = nextScreen === 'PAUSED';
  if (nextScreen === 'LOBBY' || nextScreen === 'MAIN_MENU') {
    gameBus.emit('ui:toggleDrydock', false);
    cameraDirector.setLobbyMode(true);
  } else if (nextScreen === 'SHIPYARD') {
    cameraDirector.setDrydockMode(true);
  } else if (nextScreen === 'PLAYING' && cameraDirector.mode === 'LOBBY') {
    cameraDirector.setLobbyMode(false);
  }
});

gameBus.on('ui:setQuality', (q) => {
  skyWeather.setQuality(q);
  ocean.setQuality(q);
});

gameBus.on('ui:setAudio', (cfg) => {
  if (cfg.muted !== undefined) audio.volumes.muted = cfg.muted;
  if (cfg.master !== undefined) audio.volumes.master = cfg.master;
  if (cfg.ocean !== undefined) audio.volumes.ocean = cfg.ocean;
  if (cfg.weather !== undefined) audio.volumes.weather = cfg.weather;
  if (cfg.sfx !== undefined) audio.volumes.sfx = cfg.sfx;
  if (cfg.music !== undefined) audio.volumes.music = cfg.music;
  audio.syncVolumes();
});

gameBus.on('ui:toggleDrydock', (open) => {
  cameraDirector.setDrydockMode(open);
});

gameBus.on('ui:setAmmo', (ammo) => {
  playerCombat.selectedAmmo = ammo;
});

gameBus.on('ui:toggleCamera', () => {
  cameraDirector.togglePreset();
});

gameBus.on('ui:repairInPort', () => {
  const port = ArchipelagoView.findPortAt(world, shipSim.x, shipSim.z);
  const portName = port?.name ?? 'Port Haven';
  const banked = extractAtPort(playerCargo, portName);
  if (banked > 0) {
    useGameStore.getState().updateProfile((p) => ({
      ...p,
      bankedGold: playerCargo.bankedGold,
    }));
  }
  resetPlayerAtSafeWater();
  applySavedUpgradesToPlayer();
  gameBus.emit('ui:notify', {
    dedupeKey: `port:repair:${port?.id ?? 0}`,
    category: 'success',
    title: banked > 0 ? 'PLUNDER EXTRACTED' : 'SHIP REPAIRED',
    detail: banked > 0 ? `+${banked.toLocaleString()}g banked at ${portName}.` : `All hull & timber restored at ${portName}.`,
  });
});

gameBus.on('ui:selectShip', (shipId) => {
  const store = useGameStore.getState();
  const prof = store.profile;
  const owned = prof.unlockedShips.includes(shipId);
  const price = SHIP_PRICES[shipId];
  if (!owned && prof.bankedGold < price) return;

  const token = store.auth.token;
  if (token) {
    void apiBuyOrSelectShip(token, shipId)
      .then((serverProf) => {
        useGameStore.getState().applyServerProfile(serverProf);
        applySavedUpgradesToPlayer();
        gameBus.emit('ui:notify', {
          dedupeKey: `ship:select:${shipId}`,
          category: 'success',
          title: owned ? 'VESSEL COMMANDED' : 'VESSEL COMMISSIONED',
          detail: `Now commanding ${SHIP_SPECS[shipId].name}.`,
        });
      })
      .catch((err) => {
        gameBus.emit('ui:notify', {
          dedupeKey: 'ship:select:err',
          category: 'critical',
          title: 'DRY-DOCK ERROR',
          detail: err instanceof Error ? err.message : 'Unable to update vessel.',
        });
      });
    return;
  }

  store.updateProfile((p) => ({
    ...p,
    bankedGold: owned ? p.bankedGold : p.bankedGold - price,
    shipClass: shipId,
    shipName: getDefaultShipName(shipId),
    unlockedShips: owned ? p.unlockedShips : [...p.unlockedShips, shipId],
  }));
  applySavedUpgradesToPlayer();
  gameBus.emit('ui:notify', {
    dedupeKey: `ship:select:${shipId}`,
    category: 'success',
    title: owned ? 'VESSEL COMMANDED' : 'VESSEL COMMISSIONED',
    detail: `Now commanding ${SHIP_SPECS[shipId].name}.`,
  });
});

gameBus.on('ui:buyUpgrade', (cat) => {
  const store = useGameStore.getState();
  const prof = store.profile;
  const tier = prof.upgrades[cat];
  const next = UPGRADE_TIERS[cat][tier + 1];
  if (!next || prof.bankedGold < next.cost) return;

  const token = store.auth.token;
  if (token) {
    void apiBuyUpgrade(token, cat)
      .then((serverProf) => {
        useGameStore.getState().applyServerProfile(serverProf);
        applySavedUpgradesToPlayer();
        gameBus.emit('ui:notify', {
          dedupeKey: `upgrade:${cat}`,
          category: 'success',
          title: 'UPGRADE INSTALLED',
          detail: `${next.name} (${next.bonus})`,
        });
      })
      .catch((err) => {
        gameBus.emit('ui:notify', {
          dedupeKey: 'upgrade:err',
          category: 'critical',
          title: 'UPGRADE FAILED',
          detail: err instanceof Error ? err.message : 'Unable to purchase upgrade.',
        });
      });
    return;
  }

  store.updateProfile((p) => ({
    ...p,
    bankedGold: p.bankedGold - next.cost,
    upgrades: { ...p.upgrades, [cat]: tier + 1 },
  }));
  applySavedUpgradesToPlayer();
  gameBus.emit('ui:notify', {
    dedupeKey: `upgrade:${cat}`,
    category: 'success',
    title: 'UPGRADE INSTALLED',
    detail: `${next.name} (${next.bonus})`,
  });
});

const savedToken = useGameStore.getState().auth.token;
if (savedToken) {
  void fetchMyProfile(savedToken)
    .then((serverProf) => {
      useGameStore.getState().applyServerProfile(serverProf);
      applySavedUpgradesToPlayer();
    })
    .catch(() => {
      useGameStore.getState().logout();
    });
}

if (isMultiplayer) {
  connectToMultiplayer(shardFromUrl ?? useGameStore.getState().lobby.serverUrl);
}

engine.start()
mountGameUI()
