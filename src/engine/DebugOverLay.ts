import GUI from "lil-gui";
import Stats from "stats.js";
import type { Engine } from "./Engine";
import type { ShipView } from "../world/ShipView";
import type { ShipSimState } from "../sim/entities/ShipPhysics";
import { setWindAngle, type WindState } from "../sim/math/WindSystem";

export interface DebugOverlayState {
    showAxes: boolean;
    waveScale: number;
    oceanWireframe: boolean;
    showBuoyancySpheres: boolean;
}

export class DebugOverlay {
    public readonly stats: Stats;
    public readonly gui: GUI;
    public readonly state: DebugOverlayState = {
        showAxes: true,
        waveScale: 0.35,
        oceanWireframe: false,
        showBuoyancySpheres: true,
    };

    constructor(
        engine: Engine,
        ship: ShipView,
        shipSim: ShipSimState,
        wind: WindState
    ) {
        this.stats = new Stats();
        this.stats.showPanel(0);
        this.stats.dom.style.position = "fixed";
        this.stats.dom.style.top = "0px";
        this.stats.dom.style.left = "0px";
        document.body.appendChild(this.stats.dom);

        this.gui = new GUI({ title: "Black Tide - Lesson 3" });

        const loopFolder = this.gui.addFolder("Engine Loop");
        loopFolder.add(engine, "timeScale", 0, 2, 0.05).name("Time Scale");
        loopFolder.add(engine, "paused").name("Paused");
        loopFolder.add(engine, "fixedTickCount").name("Fixed Ticks (60Hz)").listen();

        const shipFolder = this.gui.addFolder("Ship Debug");
        shipFolder
            .add(this.state, "showAxes")
            .name("AxesHelper (-Z Bow)")
            .onChange((val: boolean) => {
                ship.axesHelper.visible = val;
            });

        const oceanFolder = this.gui.addFolder("Ocean & Buoyancy");
        oceanFolder.add(this.state, "waveScale", 0, 1.6, 0.05).name("Wave Scale");
        oceanFolder.add(this.state, "oceanWireframe").name("Ocean Wireframe");
        oceanFolder.add(this.state, "showBuoyancySpheres").name("Debug Gizmos (F3)").listen();

        const navalFolder = this.gui.addFolder("Naval Physics");
        navalFolder.add(shipSim, "shipClass", ["sloop", "brigantine", "galleon"]).name("Ship Class");
        navalFolder.add(shipSim, "sailLevel").name("Sail (0 / 0.5 / 1)").listen();
        navalFolder.add(shipSim, "forwardSpeed").name("Speed (m/s)").listen();
        navalFolder.add(shipSim, "pointOfSailFactor").name("Wind Eff.").listen();
        navalFolder.add(shipSim, "anchorDropped").name("Anchor Dropped").listen();

        const windProxy = { angleDeg: (wind.angleRad * 180) / Math.PI };
        navalFolder
            .add(windProxy, "angleDeg", -180, 180, 5)
            .name("Wind Angle (°)")
            .onChange((deg: number) => setWindAngle(wind, (deg * Math.PI) / 180));
        navalFolder.add(wind, "strength", 0.2, 2.0, 0.05).name("Wind Strength");

        window.addEventListener("keydown", this.handleKeyDown);
    }

    private readonly handleKeyDown = (e: KeyboardEvent): void => {
        if (e.code === "F3") {
            e.preventDefault();
            this.state.showBuoyancySpheres = !this.state.showBuoyancySpheres;
        }
    };

    public dispose(): void {
        window.removeEventListener("keydown", this.handleKeyDown);
        this.gui.destroy();
        this.stats.dom.remove();
    }
}