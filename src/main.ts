import './style.css'
import * as THREE from "three"
import { OrbitControls } from 'three/examples/jsm/Addons.js'
import { Engine } from './engine/Engine'
import { DebugOverlay } from './engine/DebugOverLay'
import { ShipView } from './world/ShipView'
import { OceanMesh } from './world/OceanMesh'
import { compute4PointBuoyancy, createBuoyancyPose } from './sim/math/WaveSystem'

const app = document.getElementById("app")
if (!app) throw new Error("Missing #app container")

let simTime = 0
let debugOverlay: DebugOverlay
const ship = new ShipView()
const buoyancyPose = createBuoyancyPose()
ship.root.rotation.order = 'YXZ';

const sphereGeo = new THREE.SphereGeometry(0.35, 12, 12);
const sphereMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
const bowSphere = new THREE.Mesh(sphereGeo, sphereMat);
const sternSphere = new THREE.Mesh(sphereGeo, sphereMat);
const portSphere = new THREE.Mesh(sphereGeo, sphereMat);
const starboardSphere = new THREE.Mesh(sphereGeo, sphereMat);

const buoyancyGroup = new THREE.Group();
buoyancyGroup.add(bowSphere, sternSphere, portSphere, starboardSphere);

const engine = new Engine(app, {
  onBeforeFrame: () => debugOverlay.stats.begin(),
  onFixedUpdate: (dt) => {
    simTime += dt;

    if (debugOverlay.state.autoTurn) {
      ship.root.rotation.y += 0.15 * dt;
    }
    if (debugOverlay.state.forwardSpeed > 0) {
      ship.root.translateZ(-debugOverlay.state.forwardSpeed * dt);
    }

    compute4PointBuoyancy(
      ship.root.position.x,
      ship.root.position.z,
      ship.root.rotation.y,
      5.5,
      2.0,
      0.1,
      simTime,
      debugOverlay.state.waveScale,
      buoyancyPose
    );

    ship.root.position.y = buoyancyPose.y;
    ship.root.rotation.x = buoyancyPose.pitch;
    ship.root.rotation.z = buoyancyPose.roll;

    buoyancyGroup.visible = debugOverlay.state.showBuoyancySpheres;
    bowSphere.position.set(buoyancyPose.bowX, buoyancyPose.bowY, buoyancyPose.bowZ);
    sternSphere.position.set(buoyancyPose.sternX, buoyancyPose.sternY, buoyancyPose.sternZ);
    portSphere.position.set(buoyancyPose.portX, buoyancyPose.portY, buoyancyPose.portZ);
    starboardSphere.position.set(buoyancyPose.starboardX, buoyancyPose.starboardY, buoyancyPose.starboardZ);
  },
  onRender: (_alpha) => {
    ocean.update(simTime, debugOverlay.state.waveScale, debugOverlay.state.oceanWireframe);
    controls.update();
  },
  onAfterFrame: () => debugOverlay.stats.end()
})

// Lighting (Sun + Sky/Sea bounce)  
const hemiLight = new THREE.HemisphereLight(0x87ceeb, 0x0b3954, 0.85)
engine.scene.add(hemiLight)

const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2)
sunLight.position.set(35, 50, 25)
sunLight.castShadow = true
sunLight.shadow.mapSize.set(1024, 1024)
engine.scene.add(sunLight)

const ocean = new OceanMesh(400, 160)
engine.scene.add(ocean.mesh)

engine.scene.add(ship.root)
// OrbitControls for Lesson 1 inspection 
const controls = new OrbitControls(engine.camera, engine.renderer.domElement)
controls.enableDamping = true
controls.target.set(0, 2, 0)

debugOverlay = new DebugOverlay(engine, ship)
engine.start()
