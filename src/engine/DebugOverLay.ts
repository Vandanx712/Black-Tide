import GUI from "lil-gui";
import Stats from "stats.js";
import type { Engine } from "./Engine";
import type { ShipView } from "../world/ShipView";

export interface Lesson1DebugState {
    showAxes: boolean,
    wireframe: boolean,
    autoTestMotion: boolean
}

export class DebugOverlay {
    public readonly stats: Stats
    public readonly gui: GUI
    public readonly state: Lesson1DebugState = {
        showAxes: true,
        wireframe: false,
        autoTestMotion: true
    }

    constructor(engine: Engine, ship: ShipView) {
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
        shipFolder
            .add(this.state, 'wireframe')
            .name('Wireframe')
            .onChange((val: boolean) => {
                ship.setWireframe(val);
            });
        shipFolder.add(this.state, 'autoTestMotion').name('Test Bob & Yaw');
    }

    public dispose(): void {
        this.gui.destroy();
        this.stats.dom.remove();
    }
}