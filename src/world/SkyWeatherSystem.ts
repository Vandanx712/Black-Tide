import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import {
    createEnvironmentState,
    stepEnvironmentSimulation,
    type EnvironmentSimulationState,
    type WeatherStateId,
} from '../sim/world/EnvironmentState';
import { createWindState, type WindState } from '../sim/math/WindSystem';
import {
    QUALITY_PROFILES,
    type EnvironmentQualityLevel,
} from './environment/QualitySettings';
import { SunSystem } from './environment/sky/SunSystem';
import { MoonSystem } from './environment/sky/MoonSystem';
import { StarSystem } from './environment/sky/StarSystem';
import { CloudSystem } from './environment/sky/CloudSystem';
import { RainSystem } from './environment/weather/RainSystem';
import { LightningSystem } from './environment/weather/LightningSystem';

export type { WeatherStateId } from '../sim/world/EnvironmentState';

const SHADOW_HALF = 95;

export class SkyWeatherSystem {
    public nightFactor = 0;
    public qualityLevel: EnvironmentQualityLevel = 'Medium';

    public readonly sky: Sky;
    public readonly sunLight: THREE.DirectionalLight;
    public readonly hemiLight: THREE.HemisphereLight;
    public readonly fog: THREE.FogExp2;

    // Subsystems
    public readonly sunSystem: SunSystem;
    public readonly moonSystem: MoonSystem;
    public readonly starSystem: StarSystem;
    public readonly cloudSystem: CloudSystem;
    public readonly rainSystem: RainSystem;
    public readonly lightningSystem: LightningSystem;

    // Exposed vectors & colors so OceanMesh matches sky/horizon seamlessly
    public readonly activeLightDir = new THREE.Vector3(0.6, 0.5, -0.4).normalize();
    public readonly sunDir = new THREE.Vector3(0.6, 0.5, -0.4).normalize();
    public readonly moonDir = new THREE.Vector3(-0.35, 0.78, 0.4).normalize();
    public readonly currentSkyColor = new THREE.Color(0x8fd6f2);
    public readonly currentHorizonColor = new THREE.Color(0x5eb8e0);
    public readonly currentDeepColor = new THREE.Color(0x073b5c);
    public readonly currentShallowColor = new THREE.Color(0x168aad);
    public readonly currentMoonColor = new THREE.Color(0x9bc4ff);

    private env: EnvironmentSimulationState;
    private wind: WindState;
    private ownsEnvClock: boolean;
    private elapsedVisualTime = 0;
    private shadowTexel = (SHADOW_HALF * 2) / 1024;
    private readonly scene: THREE.Scene;

    // Scratch colors (zero allocation per frame)
    private readonly cDawnSky = new THREE.Color(0xf49d72);
    private readonly cDuskSky = new THREE.Color(0xeb7858);
    private readonly cNoonSky = new THREE.Color(0x6ec3eb);
    private readonly cNightSky = new THREE.Color(0x091326);
    private readonly cHorizonDay = new THREE.Color(0x9ce0f5);
    private readonly cHorizonDawn = new THREE.Color(0xffbe88);
    private readonly cHorizonNight = new THREE.Color(0x0d1a30);
    private readonly cStormTint = new THREE.Color(0x232f3d);
    private readonly cFogTint = new THREE.Color(0x8aa0b0);
    private readonly cDeepDay = new THREE.Color(0x042b4a);
    private readonly cDeepNight = new THREE.Color(0x020b17);
    private readonly cShallowDay = new THREE.Color(0x1185a6);
    private readonly cShallowNight = new THREE.Color(0x062538);
    private readonly cSunNoon = new THREE.Color(0xfff2db);
    private readonly cSunHorizon = new THREE.Color(0xff924c);
    private readonly cMoonLight = new THREE.Color(0x8cb8ff);
    private readonly cLightningTint = new THREE.Color(0xc4dcff);
    private readonly cHemiGroundDay = new THREE.Color(0x0b3a54);
    private readonly cHemiGroundNight = new THREE.Color(0x040f1c);

    constructor(scene: THREE.Scene, sharedEnv?: EnvironmentSimulationState, sharedWind?: WindState) {
        this.scene = scene;
        this.env = sharedEnv ?? createEnvironmentState('TradeWind', 0.38);
        this.wind = sharedWind ?? createWindState(Math.PI * 0.25, 1.0);
        this.ownsEnvClock = !sharedEnv;

        // 1. Procedural Sky Dome (disable built-in pinhole disc; use dedicated SunSystem + storm overcast blend)
        this.sky = new Sky();
        this.sky.scale.setScalar(4500);
        const skyMat = this.sky.material;
        const skyUniforms = skyMat.uniforms;
        if ('showSunDisc' in skyUniforms) skyUniforms['showSunDisc'].value = 0;
        skyUniforms['turbidity'].value = 3.5;
        skyUniforms['rayleigh'].value = 2.0;
        skyUniforms['mieCoefficient'].value = 0.004;
        skyUniforms['mieDirectionalG'].value = 0.82;
        skyUniforms['uOvercastBlend'] = { value: 0 };
        skyUniforms['uOvercastColor'] = { value: new THREE.Color(0x232f3d) };
        skyMat.fragmentShader = skyMat.fragmentShader
            .replace(
                'uniform float mieDirectionalG;',
                'uniform float mieDirectionalG;\n\t\tuniform float uOvercastBlend;\n\t\tuniform vec3 uOvercastColor;'
            )
            .replace(
                'gl_FragColor = vec4( texColor, 1.0 );',
                'texColor = mix( texColor, uOvercastColor, uOvercastBlend );\n\t\t\tgl_FragColor = vec4( texColor, 1.0 );'
            );
        skyMat.needsUpdate = true;
        scene.add(this.sky);

        // 2. Exponential Fog (synced with OceanMesh uFogDensity)
        this.fog = new THREE.FogExp2(0x5eb8e0, this.env.fogDensity);
        scene.fog = this.fog;

        // 3. Hemisphere + Shadow-Casting Sun/Moon Light
        this.hemiLight = new THREE.HemisphereLight(0x87ceeb, 0x0b3954, 0.85);
        scene.add(this.hemiLight);

        this.sunLight = new THREE.DirectionalLight(0xffe6b8, 2.5);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(1024, 1024);
        this.sunLight.shadow.camera.left = -SHADOW_HALF;
        this.sunLight.shadow.camera.right = SHADOW_HALF;
        this.sunLight.shadow.camera.top = SHADOW_HALF;
        this.sunLight.shadow.camera.bottom = -SHADOW_HALF;
        this.sunLight.shadow.camera.near = 10;
        this.sunLight.shadow.camera.far = 320;
        this.sunLight.shadow.bias = -0.0005;
        scene.add(this.sunLight);
        scene.add(this.sunLight.target);

        // 4. Celestial & Weather Visual Subsystems
        this.sunSystem = new SunSystem(scene);
        this.moonSystem = new MoonSystem(scene);
        this.starSystem = new StarSystem(scene);
        this.cloudSystem = new CloudSystem(scene);
        this.rainSystem = new RainSystem(scene);
        this.lightningSystem = new LightningSystem(scene);

        this.setQuality('Medium');
    }

    // Backwards-compatible getters/setters backed by single EnvironmentSimulationState
    public get timeOfDay(): number {
        return this.env.timeOfDay;
    }
    public set timeOfDay(value: number) {
        this.env.timeOfDay = ((value % 1) + 1) % 1;
    }

    public get daySpeedMultiplier(): number {
        return this.env.daySpeedMultiplier;
    }
    public set daySpeedMultiplier(value: number) {
        this.env.daySpeedMultiplier = value;
    }

    public get weather(): WeatherStateId {
        return this.env.weather;
    }
    public set weather(value: WeatherStateId) {
        this.env.weather = value;
    }

    public get currentWindMultiplier(): number {
        return this.env.windMultiplier;
    }

    public get currentWaveScale(): number {
        return this.env.waveScale;
    }

    public get currentStormIntensity(): number {
        return this.env.stormIntensity;
    }

    public get currentFoamIntensity(): number {
        return this.env.foamIntensity;
    }

    public get currentCloudCoverage(): number {
        return this.env.cloudCoverage;
    }

    public get currentVisibility(): number {
        return this.env.visibility;
    }

    public get lightningFlash(): number {
        return this.lightningSystem.flashIntensity;
    }

    /**
     * Binds external authoritative EnvironmentSimulationState & WindState so there is
     * only a single source of truth shared between physics/network and visuals.
     */
    public bindSimulation(env: EnvironmentSimulationState, wind: WindState): void {
        this.env = env;
        this.wind = wind;
        this.ownsEnvClock = false;
    }

    public setQuality(level: EnvironmentQualityLevel): void {
        this.qualityLevel = level;
        const profile = QUALITY_PROFILES[level];
        this.cloudSystem.setCloudCount(profile.cloudCount);
        this.rainSystem.setMaxCount(profile.rainCount);
        this.starSystem.setStarCount(profile.starCount);
        this.lightningSystem.setBoltsEnabled(profile.enableLightningBolts);

        if (this.sunLight.shadow.mapSize.x !== profile.shadowMapSize) {
            this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
            this.sunLight.shadow.map?.dispose();
            this.sunLight.shadow.map = null;
            this.shadowTexel = (SHADOW_HALF * 2) / profile.shadowMapSize;
        }
    }

    public update(
        dt: number,
        shipX: number,
        shipZ: number,
        cameraPos: THREE.Vector3,
        camera?: THREE.Camera
    ): void {
        const clampedDt = Math.min(dt, 0.1);
        this.elapsedVisualTime += clampedDt;

        // Advance simulation only when SkyWeatherSystem owns the clock (standalone usage)
        if (this.ownsEnvClock) {
            stepEnvironmentSimulation(this.env, this.wind, clampedDt);
        }

        // 1. Sun & Moon astronomical arc (moon arcs naturally opposite sun with mild inclination)
        const sunAngle = (this.env.timeOfDay - 0.25) * Math.PI * 2;
        this.sunDir.set(Math.cos(sunAngle), Math.sin(sunAngle), -0.35).normalize();

        const moonAngle = sunAngle + Math.PI + 0.14;
        this.moonDir.set(Math.cos(moonAngle), Math.sin(moonAngle) * 0.92, 0.38).normalize();

        const sunElev = this.sunDir.y; // +1 noon, 0 horizon, -1 midnight
        const dayFactor = THREE.MathUtils.clamp((sunElev + 0.08) / 0.36, 0, 1);
        const horizonFactor = THREE.MathUtils.clamp(1 - Math.abs(sunElev) / 0.28, 0, 1);
        const isDusk = this.env.timeOfDay > 0.5 ? 1 : 0;
        this.nightFactor = 1 - dayFactor;

        const storm = this.env.stormIntensity;
        const fogBankBoost = this.env.weather === 'FogBank' ? 0.35 : 0;

        // 2. Storm Lightning update
        this.lightningSystem.update(clampedDt, storm, shipX, shipZ);
        const flash = this.lightningSystem.flashIntensity;

        // 3. Update Procedural Sky Dome
        const skyUniforms = this.sky.material.uniforms;
        skyUniforms['sunPosition'].value.copy(this.sunDir);
        skyUniforms['turbidity'].value = 3.2 + storm * 12.0 + horizonFactor * 3.8 + fogBankBoost * 6.5;
        skyUniforms['rayleigh'].value = THREE.MathUtils.lerp(2.05, 0.35, storm);
        skyUniforms['mieCoefficient'].value = 0.003 + horizonFactor * 0.006 + storm * 0.005;

        // 4. Sky, Horizon, and Ocean Atmospheric Palette
        const dawnOrDusk = isDusk > 0.5 ? this.cDuskSky : this.cDawnSky;
        this.currentSkyColor.copy(this.cNightSky).lerp(this.cNoonSky, dayFactor);
        this.currentSkyColor.lerp(dawnOrDusk, horizonFactor * 0.68);
        this.currentSkyColor.lerp(this.cStormTint, storm * 0.8);
        if (fogBankBoost > 0) {
            this.currentSkyColor.lerp(this.cFogTint, fogBankBoost * (0.4 + 0.6 * dayFactor));
        }
        if (flash > 0) {
            this.currentSkyColor.lerp(this.cLightningTint, flash * 0.6);
        }

        this.currentHorizonColor.copy(this.cHorizonNight).lerp(this.cHorizonDay, dayFactor);
        this.currentHorizonColor.lerp(this.cHorizonDawn, horizonFactor * 0.72);
        this.currentHorizonColor.lerp(this.cStormTint, storm * 0.78);
        if (fogBankBoost > 0) {
            this.currentHorizonColor.lerp(this.cFogTint, fogBankBoost * (0.5 + 0.5 * dayFactor));
        }
        if (flash > 0) {
            this.currentHorizonColor.lerp(this.cLightningTint, flash * 0.55);
        }

        this.fog.color.copy(this.currentHorizonColor);
        this.fog.density = this.env.fogDensity;
        if (this.scene.background instanceof THREE.Color) {
            this.scene.background.copy(this.currentHorizonColor);
        }

        // Blend procedural sky dome toward moody storm/fog overcast when weather worsens
        const overcastBlend = THREE.MathUtils.clamp(storm * 0.86 + fogBankBoost * 1.45, 0, 0.9);
        skyUniforms['uOvercastBlend'].value = overcastBlend;
        (skyUniforms['uOvercastColor'].value as THREE.Color)
            .copy(this.currentHorizonColor)
            .multiplyScalar(1 - storm * 0.32);

        this.currentDeepColor
            .copy(this.cDeepNight)
            .lerp(this.cDeepDay, dayFactor)
            .lerp(this.cStormTint, storm * 0.52);
        this.currentShallowColor
            .copy(this.cShallowNight)
            .lerp(this.cShallowDay, dayFactor)
            .lerp(this.cStormTint, storm * 0.45);

        // 5. Switch active shadow-casting light between Sun (day) and Moon (night)
        if (sunElev > 0.02) {
            this.activeLightDir.copy(this.sunDir);
            this.sunLight.color
                .copy(this.cSunHorizon)
                .lerp(this.cSunNoon, THREE.MathUtils.clamp(sunElev / 0.35, 0, 1));
            this.sunLight.intensity = (0.55 + 2.25 * dayFactor) * (1 - storm * 0.68);
        } else {
            this.activeLightDir.copy(this.moonDir);
            if (this.activeLightDir.y < 0.14) this.activeLightDir.y = 0.14;
            this.activeLightDir.normalize();
            this.sunLight.color.copy(this.cMoonLight);
            const moonElevFactor = THREE.MathUtils.clamp((this.moonDir.y + 0.1) / 0.6, 0.35, 1.0);
            this.sunLight.intensity = 0.62 * moonElevFactor * (1 - storm * 0.45);
        }

        this.hemiLight.color.copy(this.currentSkyColor);
        this.hemiLight.groundColor.copy(this.cHemiGroundNight).lerp(this.cHemiGroundDay, dayFactor);
        this.hemiLight.intensity =
            (0.3 + 0.68 * dayFactor) * (1 - storm * 0.35) + flash * 2.4;

        // Texel-snapped directional shadow box following the player ship
        const snapX = Math.round(shipX / this.shadowTexel) * this.shadowTexel;
        const snapZ = Math.round(shipZ / this.shadowTexel) * this.shadowTexel;
        this.sunLight.target.position.set(snapX, 0, snapZ);
        this.sunLight.position.set(
            snapX + this.activeLightDir.x * 145,
            Math.max(14, this.activeLightDir.y * 145),
            snapZ + this.activeLightDir.z * 145
        );
        this.sunLight.target.updateMatrixWorld();

        // 6. Update Celestial Bodies & Clouds & Rain
        const camQuat = camera?.quaternion;
        this.sunSystem.update(this.sunDir, cameraPos, storm, this.env.visibility, camQuat);
        this.moonSystem.update(this.moonDir, cameraPos, this.nightFactor, storm, this.env.visibility, camQuat);

        this.starSystem.update(
            this.elapsedVisualTime,
            cameraPos,
            this.nightFactor,
            storm,
            this.env.cloudCoverage,
            this.env.visibility
        );

        this.cloudSystem.update(
            clampedDt,
            cameraPos,
            this.wind.dirX,
            this.wind.dirZ,
            this.wind.strength,
            this.env.cloudCoverage,
            storm,
            dayFactor,
            horizonFactor,
            this.activeLightDir,
            this.currentHorizonColor,
            this.env.fogDensity,
            flash
        );

        this.rainSystem.update(
            clampedDt,
            cameraPos,
            this.env.rainIntensity,
            this.wind.dirX,
            this.wind.dirZ,
            this.wind.strength
        );
    }

    public dispose(): void {
        this.sky.geometry.dispose();
        this.sky.material.dispose();
        this.sunSystem.dispose();
        this.moonSystem.dispose();
        this.starSystem.dispose();
        this.cloudSystem.dispose();
        this.rainSystem.dispose();
        this.lightningSystem.dispose();
        this.sunLight.shadow.map?.dispose();
    }
}
