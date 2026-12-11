import './style.css'
import * as THREE from "three"
import { Engine } from './engine/Engine'
import { DebugOverlay } from './engine/DebugOverLay'
import { ShipView } from './world/ShipView'
import { OceanMesh } from './world/OceanMesh'
import { InputManager } from './engine/InputManager'
import { createWindState } from './sim/math/WindSystem'
import { SHIP_SPECS } from './sim/constants/ShipSpecs'
import { createShipSimState, stepSailLevel, stepShipPhysics, toggleAnchor, type ShipInput } from './sim/entities/ShipPhysics'
import { CameraDirector } from './engine/CameraDirector'
import { ArchipelagoView } from './world/ArchipelagoView'
import { createArchipelago } from './sim/world/ArchipelagoGen'
import { SkyWeatherSystem } from './world/SkyWeatherSystem'
import { createEnvironmentState, stepEnvironmentSimulation } from './sim/world/EnvironmentState'
import { OceanSimulation } from './world/environment/ocean/OceanSimulation'
import { createShipBuoyancyState, stepShipBuoyancy } from './sim/physics/ShipBuoyancy'
import {
  createProjectilePool,
  createShipCombatState,
  fireBroadside,
  resolveShipRamming,
  stepCombatSimulation,
  triggerEmergencyRepair,
  type Broadside,
  type CombatEventCallbacks,
  type CombatTarget,
} from './sim/combat/CombatSystem'
import { BallisticsPool } from './world/BallisticsPool'
import { AudioSystem } from './engine/AudioSystem'

const app = document.getElementById("app")
if (!app) throw new Error("Missing #app container")

let debugOverlay: DebugOverlay
const ship = new ShipView()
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
let aimedBroadside: Broadside = 1;
let prevLightningFlash = 0;

function firePlayerBroadside(side: Broadside): void {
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

// 2. Register discrete one-shot actions (W / S sails, Space anchor)
input.onPress('KeyW', () => stepSailLevel(shipSim, 1));
input.onPress('KeyS', () => stepSailLevel(shipSim, -1));
input.onPress('Space', () => {
  toggleAnchor(shipSim);
  audio.playAnchorChain(shipSim.anchorDropped && !shipSim.anchorRaising);
});
input.onPress('KeyC', () => cameraDirector.togglePreset());
input.onPress('KeyP', () => cameraDirector.playIntroCutscene(shipSim.x, shipSim.z, shipSim.yaw));
input.onPress('KeyQ', () => firePlayerBroadside(-1));
input.onPress('KeyE', () => firePlayerBroadside(1));
input.onPress('Digit1', () => { playerCombat.selectedAmmo = 'roundshot'; });
input.onPress('Digit2', () => { playerCombat.selectedAmmo = 'chainshot'; });
input.onPress('Digit3', () => { playerCombat.selectedAmmo = 'grapeshot'; });
input.onPress('KeyR', () => triggerEmergencyRepair(shipSim, playerCombat));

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
    const activeWaveScale = debugOverlay.state.overrideWaveScale
      ? debugOverlay.state.waveScale
      : envSim.waveScale;
    oceanSim.syncParameters(wind.angleRad, wind.strength, activeWaveScale, envSim.stormIntensity);

    // 2. Read continuous steering input (+1 Left / -1 Right)
    const steerLeft = input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0;
    const steerRight = input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0;
    shipInput.steer = steerLeft - steerRight;

    const spec = SHIP_SPECS[shipSim.shipClass];
    stepShipPhysics(
      shipSim,
      shipInput,
      wind,
      dt,
      playerCombat.floodWaterKg,
      playerCombat.sailHp / spec.maxSailHp,
      world
    );

    // 3. Synchronized 4-point wave buoyancy with ship inertia & crosswind heel
    stepShipBuoyancy(
      shipBuoyancy,
      shipSim,
      spec,
      wind,
      envSim.simTime,
      oceanSim.waveScale,
      dt,
      oceanSim.waves,
      (playerCombat.floodWaterKg / 24_000) * 1.6
    );

    ocean.follow(shipSim.x, shipSim.z);

    ship.root.position.set(shipSim.x, shipBuoyancy.y, shipSim.z);
    ship.root.rotation.set(
      shipBuoyancy.pitch,
      shipSim.yaw,
      shipBuoyancy.roll + shipSim.turnHeel + playerCombat.recoilRollOffset
    );
    ship.setDamageVisuals(playerCombat.sailHp / spec.maxSailHp, playerCombat.sinkProgress);

    // 4. Visual feedback on ship rig (rudder swing + sail furled/battle/full)
    ship.rudderPivot.rotation.y = shipSim.rudderAngle * 0.55;
    const targetSailScaleY = shipSim.sailLevel === 0 ? 0.15 : shipSim.sailLevel === 0.5 ? 0.65 : 1.0;
    ship.sailRig.scale.y += (targetSailScaleY - ship.sailRig.scale.y) * (1 - Math.exp(-8 * dt));

    // 5. Practice Target Ship + Ramming + Swept Projectile Simulation
    const targetSpec = SHIP_SPECS[targetSim.shipClass];
    stepShipPhysics(
      targetSim,
      { steer: 0 },
      wind,
      dt,
      targetCombat.floodWaterKg,
      targetCombat.sailHp / targetSpec.maxSailHp,
      world
    );
    stepShipBuoyancy(
      targetBuoyancy,
      targetSim,
      targetSpec,
      wind,
      envSim.simTime,
      oceanSim.waveScale,
      dt,
      oceanSim.waves,
      (targetCombat.floodWaterKg / 24_000) * 1.6
    );
    targetView.root.position.set(targetSim.x, targetBuoyancy.y, targetSim.z);
    targetView.root.rotation.set(
      targetBuoyancy.pitch,
      targetSim.yaw,
      targetBuoyancy.roll + targetSim.turnHeel + targetCombat.recoilRollOffset
    );
    targetView.setDamageVisuals(targetCombat.sailHp / targetSpec.maxSailHp, targetCombat.sinkProgress);

    combatTargets[0].y = shipBuoyancy.y;
    combatTargets[1].y = targetBuoyancy.y;
    const ramSpeed = resolveShipRamming(combatTargets[0], combatTargets[1]);
    if (ramSpeed > 3.5) {
      cameraDirector.addTrauma(Math.min(0.9, 0.45 + ramSpeed * 0.04));
      engine.triggerHitStop(0.07, 0.2);
      audio.playWoodHit(engine.camera, (shipSim.x + targetSim.x) * 0.5, shipBuoyancy.y + 1.5, (shipSim.z + targetSim.z) * 0.5);
    }
    stepCombatSimulation(projectilePool, combatTargets, dt, combatEvents);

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
    ship.setNightLantern(Math.max(skyWeather.nightFactor, skyWeather.weather === 'StormSquall' ? 0.8 : 0));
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

    cameraDirector.update(
      ship.root,
      shipSim.x,
      shipBuoyancy.y,
      shipSim.z,
      shipSim.yaw,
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

    ballisticsPool.updateAimArc(
      cameraDirector.mode !== 'CUTSCENE' && !playerCombat.sunk,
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

const ocean = new OceanMesh(2600, world, 'Medium')
engine.scene.add(ocean.mesh)

const skyWeather = new SkyWeatherSystem(engine.scene, envSim, wind)
oceanSim.syncFromEnvironment(envSim, wind)
ocean.syncAtmosphere(skyWeather, wind, oceanSim.waves)
ocean.update(envSim.simTime, oceanSim.waveScale)

const audio = new AudioSystem(engine.camera);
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
  if (e.button === 0 && cameraDirector.mode !== 'CUTSCENE') {
    firePlayerBroadside(aimedBroadside);
  }
});

const playerCombat = createShipCombatState('player', shipSim.shipClass);

// Practice Target Brigantine to test Roundshot leaks, Chainshot sails, Grapeshot & Ramming!                                                                            
const targetView = new ShipView();
targetView.root.rotation.order = 'YXZ';
engine.scene.add(targetView.root);
const targetSim = createShipSimState('brigantine');
targetSim.x = -50;
targetSim.z = -85;
targetSim.yaw = Math.PI * 0.3;
targetSim.sailLevel = 0;
const targetCombat = createShipCombatState('target-brig', 'brigantine');
const targetBuoyancy = createShipBuoyancyState();

const combatTargets: CombatTarget[] = [
  { ship: shipSim, combat: playerCombat, y: 0 },
  { ship: targetSim, combat: targetCombat, y: 0 },
];

engine.scene.add(ship.root)
engine.scene.add(buoyancyGroup)

debugOverlay = new DebugOverlay(engine, ship, shipSim, wind, skyWeather, ocean, {
  player: playerCombat,
  target: targetCombat,
  pool: projectilePool,
}, audio)
engine.start()