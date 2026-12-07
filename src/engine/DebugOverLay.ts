import GUI from "lil-gui";
import Stats from "stats.js";
import type { Engine } from "./Engine";
import type { ShipView } from "../world/ShipView";
import * as THREE from "three"

export interface Lesson2DebugState {
    showAxes: boolean;
    wireframe: boolean;
    autoTurn: boolean;
    sailAngle: number;
    rudderAngle: number;
    forwardSpeed: number;
    waveScale: number;
    oceanWireframe: boolean;
    showBuoyancySpheres: boolean;
}

export class DebugOverlay {
    public readonly stats: Stats
    public readonly gui: GUI
    public readonly state: Lesson2DebugState = {
        showAxes: true,
        wireframe: false,
        autoTurn: true,
        sailAngle: 0,
        rudderAngle: 0,
        forwardSpeed: 0,
        waveScale: 1.0,
        oceanWireframe: false,
        showBuoyancySpheres: true,
    };


    constructor(engine: Engine, ship: ShipView, buoyancyGroup?: THREE.Group) {
        this.stats = new Stats()
        this.stats.showPanel(0) //0:fps
        this.stats.dom.style.position = "fixed"
        this.stats.dom.style.top = "0px"
        this.stats.dom.style.left = "0px"
        document.body.appendChild(this.stats.dom)

        this.gui = new GUI({ title: "Black Tide - Lesson 1" })
        const loopFolder = this.gui.addFolder("Engine Loop")
        loopFolder.add(engine, 'timeScale', 0, 2, 0.05).name('Time Scale');
        loopFolder.add(engine, 'paused').name('Paused');
        loopFolder.add(engine, 'fixedTickCount').name('Fixed Ticks (60Hz)').listen();

        const shipFolder = this.gui.addFolder('Ship Hierarchy');
        shipFolder
            .add(this.state, 'showAxes')
            .name('AxesHelper (-Z Bow)')
            .onChange((val: boolean) => {
                ship.axesHelper.visible = val;
            });
        shipFolder.add(this.state, 'sailAngle', -0.7, 0.7, 0.02)
            .name('Sail Trim')
            .onChange((val: number) => { ship.sailRig.rotation.y = val; });

        shipFolder.add(this.state, 'rudderAngle', -0.6, 0.6, 0.02)
            .name('Rudder Angle')
            .onChange((val: number) => { ship.rudderPivot.rotation.y = val; });

        shipFolder.add(this.state, 'forwardSpeed', 0, 12, 0.5).name('Forward Speed (m/s)');
        shipFolder.add(this.state, 'autoTurn').name('Auto Yaw Spin');

        const oceanFolder = this.gui.addFolder('Ocean & Buoyancy');
        oceanFolder.add(this.state, 'waveScale', 0, 1.6, 0.05).name('Wave Steepness');
        oceanFolder.add(this.state, 'oceanWireframe').name('Ocean Wireframe');
        oceanFolder.add(this.state, 'showBuoyancySpheres').name('Buoyancy Spheres (F3)').listen();

        window.addEventListener('keydown', this.handleKeyDown);
    }

    private readonly handleKeyDown = (e: KeyboardEvent): void => {
        if (e.code === 'F3') {
            e.preventDefault();
            this.state.showBuoyancySpheres = !this.state.showBuoyancySpheres;
        }
    };

    public dispose(): void {
        window.removeEventListener('keydown', this.handleKeyDown);
        this.gui.destroy();
        this.stats.dom.remove();
    }
}