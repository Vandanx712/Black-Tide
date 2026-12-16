import GUI from "lil-gui";
import Stats from "stats.js";
import {
    SHIP_SPECS,
    setWindAngle,
    type AIShipAgent,
    type PlayerCargoState,
    type ProjectilePool,
    type ShipClassId,
    type ShipCombatState,
    type ShipSimState,
    type WindState,
} from "@black-tide/shared";
import type { Engine } from "./Engine";
import type { ShipView } from "../world/ShipView";
import type { SkyWeatherSystem } from "../world/SkyWeatherSystem";
import type { OceanMesh } from "../world/OceanMesh";
import type { EnvironmentQualityLevel } from "../world/environment/QualitySettings";
import type { AudioSystem } from "./AudioSystem";
import type { NetworkClient } from "../net/NetworkClient";

export interface DebugOverlayState {
    showAxes: boolean;
    overrideWaveScale: boolean;
    waveScale: number;
    overrideWindStrength: boolean;
    windStrength: number;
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
        overrideWindStrength: false,
        windStrength: 1.0,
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
        audio?: AudioSystem,
        lootFleetDebug?: { cargo: PlayerCargoState; fleet: readonly AIShipAgent[] },
        netClient?: NetworkClient
    ) {
        this.stats = new Stats();
        this.stats.showPanel(0);
        this.stats.dom.style.position = "fixed";
        this.stats.dom.style.top = "0px";
        this.stats.dom.style.left = "0px";
        document.body.appendChild(this.stats.dom);

        this.gui = new GUI({ title: "Black Tide - Debug" });
        this.gui.close();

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
        let prevShipClass: ShipClassId = shipSim.shipClass;
        navalFolder
            .add(shipSim, "shipClass", ["sloop", "brigantine", "galleon"])
            .name("Ship Class")
            .onChange((nextClass: ShipClassId) => {
                ship.setShipClass(nextClass);
                if (combatDebug) {
                    const prevSpec = SHIP_SPECS[prevShipClass];
                    const nextSpec = SHIP_SPECS[nextClass];
                    const hullRatio = prevSpec.maxHullHp > 0
                        ? Math.max(0, Math.min(1, combatDebug.player.hullHp / prevSpec.maxHullHp))
                        : 1;
                    const sailRatio = prevSpec.maxSailHp > 0
                        ? Math.max(0, Math.min(1, combatDebug.player.sailHp / prevSpec.maxSailHp))
                        : 1;
                    combatDebug.player.hullHp = combatDebug.player.sunk
                        ? 0
                        : Math.round(hullRatio * nextSpec.maxHullHp);
                    combatDebug.player.sailHp = Math.round(sailRatio * nextSpec.maxSailHp);
                }
                prevShipClass = nextClass;
            });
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
        navalFolder.add(this.state, "overrideWindStrength").name("Override Wind");
        navalFolder.add(this.state, "windStrength", 0.2, 2.0, 0.05).name("Manual Wind Strength");
        navalFolder.add(wind, "strength").name("Wind Strength").listen();

        if (netClient) {
            const netFolder = this.gui.addFolder("Netcode (Lesson 12)");
            netFolder.add(netClient, "fakeLagEnabled").name("Fake 150ms + 5% Loss");
            netFolder.add(netClient, "fakeOneWayMs", 0, 250, 5).name("One-Way Ping (ms)");
            netFolder.add(netClient, "fakePacketLoss", 0, 0.25, 0.01).name("Packet Loss");
            netFolder.add(netClient, "pendingCount").name("Pending Inputs").listen();
        }

        if (combatDebug) {
            const combatFolder = this.gui.addFolder("Combat & Pool");
            combatFolder.add(combatDebug.player, "selectedAmmo", ["roundshot", "chainshot", "grapeshot"]).name("Ammo (1/2/3)").listen();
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

        if (lootFleetDebug) {
            const lootFolder = this.gui.addFolder("Plunder & Fleet");
            lootFolder.add(lootFleetDebug.cargo, "carriedChests").name("Deck Chests").listen();
            lootFolder.add(lootFleetDebug.cargo, "carriedMassKg").name("Cargo Mass (kg)").listen();
            lootFolder.add(lootFleetDebug.cargo, "carriedGold").name("Carried Gold").listen();
            lootFolder.add(lootFleetDebug.cargo, "bankedGold").name("Banked Gold").listen();
            lootFolder.add(lootFleetDebug.cargo, "lastActionMessage").name("Status").listen();
            for (const ai of lootFleetDebug.fleet) {
                lootFolder.add(ai, "state").name(`${ai.id} State`).listen();
                lootFolder.add(ai.combat, "hullHp").name(`${ai.id} HP`).listen();
            }
        }

        this.gui.close();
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