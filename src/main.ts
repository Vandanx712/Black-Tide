import './style.css'
import * as THREE from "three"
import { OrbitControls } from 'three/examples/jsm/Addons.js'
import { Engine } from './engine/Engine'
import { DebugOverlay } from './engine/DebugOverLay'
import { ShipView } from './world/ShipView'

const app = document.getElementById("app")
if (!app) throw new Error("Missing #app container")

let simTime = 0
let debugOverlay: DebugOverlay
const ship = new ShipView()

const engine = new Engine(app, {
  onBeforeFrame: () => debugOverlay.stats.begin(),
  onFixedUpdate: (dt) => {
    simTime += dt
    if (debugOverlay.state.autoTestMotion) {
      ship.root.position.y = Math.sin(simTime * 1.8) * 0.25;
      ship.root.rotation.z = Math.sin(simTime * 1.3) * 0.05;
      ship.root.rotation.y += 0.25 * dt;
    }
  },
  onRender: (_alpha) => {
    controls.update()
  },
  onAfterFrame: () => debugOverlay.stats.end()
})

// Lighting (Sun + Sky/Sea bounce)  
const hemiLight = new THREE.DirectionalLight(0x0b3954, 0.85)
engine.scene.add(hemiLight)

const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2)
sunLight.position.set(35, 50, 25)
sunLight.castShadow = true
sunLight.shadow.mapSize.set(1024, 1024)
engine.scene.add(sunLight)

// Temporary calm reference sea at y = 0 (replaced by Gerstner Shader in Lesson 2!)   
const seaRef = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ color: 0x0f4c75, roughness: 0.35, metalness: 0.1 })
)
seaRef.rotation.x = -Math.PI / 2
seaRef.receiveShadow = true
engine.scene.add(seaRef)

const grid = new THREE.GridHelper(120,24,0x322b8,0x1b3a57)
grid.position.y = 0.02
engine.scene.add(grid)

engine.scene.add(ship.root)
// OrbitControls for Lesson 1 inspection 
const controls = new OrbitControls(engine.camera,engine.renderer.domElement)
controls.enableDamping = true
controls.target.set(0,2,0)

debugOverlay = new DebugOverlay(engine,ship)
engine.start()
