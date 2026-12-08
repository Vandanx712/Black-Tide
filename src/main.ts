import './style.css'
import * as THREE from "three"
import { OrbitControls } from 'three/examples/jsm/Addons.js'
import { Engine } from './engine/Engine'
import { DebugOverlay } from './engine/DebugOverLay'
import { ShipView } from './world/ShipView'
import { OceanMesh } from './world/OceanMesh'
import { compute4PointBuoyancy, createBuoyancyPose } from './sim/math/WaveSystem'
import { InputManager } from './engine/InputManager'
import { createWindState } from './sim/math/WindSystem'
import { SHIP_SPECS } from './sim/constants/ShipSpecs'
import { createShipSimState, stepSailLevel, stepShipPhysics, toggleAnchor, type ShipInput } from './sim/entities/ShipPhysics'

const app = document.getElementById("app")
if (!app) throw new Error("Missing #app container")

let simTime = 0
let debugOverlay: DebugOverlay
const ship = new ShipView()
const buoyancyPose = createBuoyancyPose()
ship.root.rotation.order = 'YXZ';

const input = new InputManager()
const sphereGeo = new THREE.SphereGeometry(0.35, 12, 12);
const sphereMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
const bowSphere = new THREE.Mesh(sphereGeo, sphereMat);
const sternSphere = new THREE.Mesh(sphereGeo, sphereMat);
const portSphere = new THREE.Mesh(sphereGeo, sphereMat);
const starboardSphere = new THREE.Mesh(sphereGeo, sphereMat);

const buoyancyGroup = new THREE.Group();
buoyancyGroup.add(bowSphere, sternSphere, portSphere, starboardSphere);

const wind = createWindState(Math.PI * 0.25, 1.0);
const shipSim = createShipSimState('sloop');
const shipInput: ShipInput = { steer: 0 };

// 2. Register discrete one-shot actions (W / S sails, Space anchor)                                                                                                       
input.onPress('KeyW', () => stepSailLevel(shipSim, 1));
input.onPress('KeyS', () => stepSailLevel(shipSim, -1));
input.onPress('Space', () => toggleAnchor(shipSim));

const tmpArrowDir = new THREE.Vector3(0, 0, -1);

const vectorsGroup = new THREE.Group();
const headingArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 10, 0xffffff, 1.4, 0.8);
const velocityArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 1, 0x22ff66, 1.4, 0.8);
const windArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 8, 0xffdd33, 1.4, 0.8);
const keelArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, 0xff3344, 1.2, 0.7);



const engine = new Engine(app, {
  onBeforeFrame: () => debugOverlay.stats.begin(),
  onFixedUpdate: (dt) => {
    simTime += dt;

    // 1. Read continuous steering input (+1 Left / -1 Right)                                                                                                              
    const steerLeft = input.isDown('KeyA') || input.isDown('ArrowLeft') ? 1 : 0;
    const steerRight = input.isDown('KeyD') || input.isDown('ArrowRight') ? 1 : 0;
    shipInput.steer = steerLeft - steerRight;

    // 2. Step naval physics & track displacement for camera follow                                                                                                        
    const prevX = shipSim.x;
    const prevZ = shipSim.z;
    stepShipPhysics(shipSim, shipInput, wind, dt);
    const deltaX = shipSim.x - prevX;
    const deltaZ = shipSim.z - prevZ;

    // Keep OrbitControls & Ocean centered with the sailing ship                                                                                                           
    controls.target.x += deltaX;
    controls.target.z += deltaZ;
    engine.camera.position.x += deltaX;
    engine.camera.position.z += deltaZ;
    ocean.mesh.position.set(shipSim.x, 0, shipSim.z);

    // 3. Apply horizontal physics + 4-point wave buoyancy                                                                                                                 
    const spec = SHIP_SPECS[shipSim.shipClass];
    compute4PointBuoyancy(
      shipSim.x,
      shipSim.z,
      shipSim.yaw,
      spec.halfLength,
      spec.halfWidth,
      0.1,
      simTime,
      debugOverlay.state.waveScale,
      buoyancyPose
    );

    ship.root.position.set(shipSim.x, buoyancyPose.y, shipSim.z);
    ship.root.rotation.set(
      buoyancyPose.pitch,
      shipSim.yaw,
      buoyancyPose.roll + shipSim.turnHeel
    );

    // 4. Visual feedback on ship rig (rudder swing + sail furled/battle/full)
    ship.rudderPivot.rotation.y = shipSim.rudderAngle * 0.55;
    const targetSailScaleY = shipSim.sailLevel === 0 ? 0.15 : shipSim.sailLevel === 0.5 ? 0.65 : 1.0;
    ship.sailRig.scale.y += (targetSailScaleY - ship.sailRig.scale.y) * (1 - Math.exp(-8 * dt));


    buoyancyGroup.visible = debugOverlay.state.showBuoyancySpheres;
    bowSphere.position.set(buoyancyPose.bowX, buoyancyPose.bowY, buoyancyPose.bowZ);
    sternSphere.position.set(buoyancyPose.sternX, buoyancyPose.sternY, buoyancyPose.sternZ);
    portSphere.position.set(buoyancyPose.portX, buoyancyPose.portY, buoyancyPose.portZ);
    starboardSphere.position.set(buoyancyPose.starboardX, buoyancyPose.starboardY, buoyancyPose.starboardZ);

    vectorsGroup.visible = debugOverlay.state.showBuoyancySpheres;
    if (vectorsGroup.visible) {
      const originY = buoyancyPose.y + 2.5;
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

      // 4. Red = Lateral Keel Resistance (notice it spikes sideways during turns!)                                                                                        
      const keelMag = Math.hypot(shipSim.keelForceX, shipSim.keelForceZ);
      keelArrow.visible = keelMag > 0.1;
      if (keelArrow.visible) {
        tmpArrowDir.set(shipSim.keelForceX / keelMag, 0, shipSim.keelForceZ / keelMag);
        keelArrow.setDirection(tmpArrowDir);
        keelArrow.setLength(Math.min(12, keelMag * 0.6), 1.2, 0.7);
      }
    }
  },
  onRender: (_alpha) => {
    ocean.update(simTime, debugOverlay.state.waveScale, debugOverlay.state.oceanWireframe);
    controls.update();
  },
  onAfterFrame: () => debugOverlay.stats.end()
})


vectorsGroup.add(headingArrow, velocityArrow, windArrow, keelArrow);
engine.scene.add(vectorsGroup);

// Lighting (Sun + Sky/Sea bounce)  
const hemiLight = new THREE.HemisphereLight(0x87ceeb, 0x0b3954, 0.85)
engine.scene.add(hemiLight)

const sunLight = new THREE.DirectionalLight(0xffe6b8, 2.5);
sunLight.position.set(60, 28, -45);
sunLight.castShadow = true
sunLight.shadow.mapSize.set(1024, 1024)
engine.scene.add(sunLight)

const ocean = new OceanMesh(2600)
engine.scene.add(ocean.mesh)

engine.scene.add(ship.root)
engine.scene.add(buoyancyGroup)
// OrbitControls for Lesson 1 inspection 
const controls = new OrbitControls(engine.camera, engine.renderer.domElement)
controls.enableDamping = true
controls.target.set(0, 2, 0)

debugOverlay = new DebugOverlay(engine, ship, shipSim, wind)
engine.start()
