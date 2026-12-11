import GUI from "lil-gui";
import Stats from "stats.js";
import type { Engine } from "./Engine";
import type { ShipView } from "../world/ShipView";
import type { ShipSimState } from "../sim/entities/ShipPhysics";
import { setWindAngle, type WindState } from "../sim/math/WindSystem";
import type { SkyWeatherSystem } from "../world/SkyWeatherSystem";
import type { OceanMesh } from "../world/OceanMesh";
import type { EnvironmentQualityLevel } from "../world/environment/QualitySettings";
import type { ProjectilePool, ShipCombatState } from "../sim/combat/CombatSystem";
import type { AudioSystem } from "./AudioSystem";

export interface DebugOverlayState {
    showAxes: boolean;
    overrideWaveScale: boolean;
    waveScale: number;
    oceanWireframe: boolean;
    showBuoyancySpheres: boolean;
    quality: EnvironmentQualityLevel;
}

export class DebugOverlay {
    public readonly stats: Stats;
    public readonly gui: GUI;
    public readonly state: DebugOverlayState = {
        showAxes: true,
        overrideWaveScale: false,
        waveScale: 0.45,
        oceanWireframe: false,
        showBuoyancySpheres: true,
        quality: "Medium",
    };

    constructor(
        engine: Engine,
        ship: ShipView,
        shipSim: ShipSimState,
        wind: WindState,
        skyWeather: SkyWeatherSystem,
        ocean?: OceanMesh,
        combatDebug?: { player: ShipCombatState; target: ShipCombatState; pool: ProjectilePool },
        audio?: AudioSystem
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
        oceanFolder.add(this.state, "overrideWaveScale").name("Override Wave Scale");
        oceanFolder.add(this.state, "waveScale", 0, 1.6, 0.05).name("Manual Wave Scale");
        oceanFolder.add(this.state, "oceanWireframe").name("Ocean Wireframe");
        oceanFolder.add(this.state, "showBuoyancySpheres").name("Debug Gizmos (F3)").listen();

        const navalFolder = this.gui.addFolder("Naval Physics");
        navalFolder.add(shipSim, "shipClass", ["sloop", "brigantine", "galleon"]).name("Ship Class");
        navalFolder.add(shipSim, "sailLevel").name("Sail (0 / 0.5 / 1)").listen();
        navalFolder.add(shipSim, "forwardSpeed").name("Speed (m/s)").listen();
        navalFolder.add(shipSim, "pointOfSailFactor").name("Wind Eff.").listen();
        navalFolder.add(shipSim, "anchorDropped").name("Anchor Dropped").listen();

        navalFolder.add(shipSim, "waterDepth").name("Depth (m)").listen();
        navalFolder.add(shipSim, "groundingFactor").name("Reef Scrape").listen();

        const skyFolder = this.gui.addFolder("Sky & Weather");
        skyFolder.add(skyWeather, "timeOfDay", 0, 1, 0.005).name("Time of Day").listen();
        skyFolder.add(skyWeather, "daySpeedMultiplier", 0, 120, 1).name("Day Speed ×");
        skyFolder.add(skyWeather, "weather", ["Calm", "TradeWind", "FogBank", "StormSquall"]).name("Weather");
        skyFolder
            .add(this.state, "quality", ["Low", "Medium", "High"])
            .name("Env Quality")
            .onChange((level: EnvironmentQualityLevel) => {
                skyWeather.setQuality(level);
                ocean?.setQuality(level);
            });

        const windProxy = { angleDeg: (wind.angleRad * 180) / Math.PI };
        navalFolder
            .add(windProxy, "angleDeg", -180, 180, 5)
            .name("Wind Angle (°)")
            .onChange((deg: number) => setWindAngle(wind, (deg * Math.PI) / 180));
        navalFolder.add(wind, "strength", 0.2, 2.0, 0.05).name("Wind Strength");

        if (combatDebug) {
            const combatFolder = this.gui.addFolder("Combat & Pool");
            combatFolder.add(combatDebug.player, "selectedAmmo").name("Ammo (1/2/3)").listen();
            combatFolder.add(combatDebug.player, "hullHp").name("Player Hull HP").listen();
            combatFolder.add(combatDebug.player, "sailHp").name("Player Sail HP").listen();
            combatFolder.add(combatDebug.player, "floodWaterKg").name("Player Flood (kg)").listen();
            combatFolder.add(combatDebug.target, "hullHp").name("Target Hull HP").listen();
            combatFolder.add(combatDebug.target, "sailHp").name("Target Sail HP").listen();
            combatFolder.add(combatDebug.target, "leakRateKgPerSec").name("Target Leak").listen();
            combatFolder.add(combatDebug.pool, "activeCount").name("Active Shells").listen();
            combatFolder.add(combatDebug.pool, "peakActiveCount").name("Peak Shells").listen();
            combatFolder.add(combatDebug.pool, "evictedCount").name("Pool Evictions").listen();
        }

        if (audio) {
            const audioFolder = this.gui.addFolder("Audio");
            const sync = () => audio.syncVolumes();
            audioFolder.add(audio.volumes, "muted").name("Mute All").onChange(sync);
            audioFolder.add(audio.volumes, "master", 0, 1, 0.05).name("Master").onChange(sync);
            audioFolder.add(audio.volumes, "ocean", 0, 1, 0.05).name("Ocean").onChange(sync);
            audioFolder.add(audio.volumes, "weather", 0, 1, 0.05).name("Weather").onChange(sync);
            audioFolder.add(audio.volumes, "sfx", 0, 1, 0.05).name("Cannons & SFX").onChange(sync);
            audioFolder.add(audio.volumes, "music", 0, 1, 0.05).name("Music").onChange(sync);
        }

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