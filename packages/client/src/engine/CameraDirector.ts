import * as THREE from 'three';
import { getWaveHeightAt, type WaveDefinition } from '@black-tide/shared';

export type CameraPreset = 'TACTICAL' | 'HULL';
export type CameraMode = CameraPreset | 'CUTSCENE' | 'DRYDOCK' | 'LOBBY' | 'DEATH_ORBIT';

interface PresetSpec {
    distance: number;
    pitch: number;
    lookAhead: number;
    lookHeight: number;
}

const PRESETS: Record<CameraPreset, PresetSpec> = {
    // Sid Meier's Pirates! high 3/4 tactical overview
    TACTICAL: { distance: 60, pitch: 0.84, lookAhead: 1.5, lookHeight: 1.6 },
    // Sea of Thieves close low hull chase angle
    HULL: { distance: 21, pitch: 0.26, lookAhead: 6.0, lookHeight: 3.0 },
};

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class CameraDirector {
    public preset: CameraPreset = 'TACTICAL';
    public mode: CameraMode = 'LOBBY';

    public orbitYawOffset = 0;
    public orbitPitchOffset = 0;

    private currentDistance = PRESETS.TACTICAL.distance;
    private currentPitch = PRESETS.TACTICAL.pitch;
    private currentLookAhead = PRESETS.TACTICAL.lookAhead;
    private currentLookHeight = PRESETS.TACTICAL.lookHeight;
    private currentFov = 55;
    private speedMs = 0;

    private drydockAngle = 0.7;

    private readonly camera: THREE.PerspectiveCamera;
    private readonly domElement: HTMLElement;

    // Start on the initial LOBBY 3/4 sea-level orbit so frame 1 renders the hero ship cleanly.
    private readonly smoothedPos = new THREE.Vector3(
        Math.sin(0.7) * Math.cos(0.25) * 32,
        Math.sin(0.25) * 32,
        Math.cos(0.7) * Math.cos(0.25) * 32
    );
    private readonly smoothedTarget = new THREE.Vector3(
        -Math.cos(0.7) * 4.2,
        2.8,
        Math.sin(0.7) * 4.2
    );
    private readonly desiredPos = new THREE.Vector3();
    private readonly desiredTarget = new THREE.Vector3();

    private isRightDragging = false;
    private lastMouseX = 0;
    private lastMouseY = 0;

    private trauma = 0;
    private shakeTime = 0;

    private posCurve: THREE.CatmullRomCurve3 | null = null;
    private lookCurve: THREE.CatmullRomCurve3 | null = null;
    private cutsceneElapsed = 0;
    private cutsceneDuration = 5.5;
    private onCutsceneToggle?: (active: boolean) => void;

    constructor(
        camera: THREE.PerspectiveCamera,
        domElement: HTMLElement,
        onCutsceneToggle?: (active: boolean) => void
    ) {
        this.camera = camera;
        this.domElement = domElement;
        this.onCutsceneToggle = onCutsceneToggle;

        this.domElement.addEventListener('mousedown', this.handleMouseDown);
        window.addEventListener('mousemove', this.handleMouseMove);
        window.addEventListener('mouseup', this.handleMouseUp);
        this.domElement.addEventListener('contextmenu', this.handleContextMenu);
    }

    public setPreset(preset: CameraPreset): void {
        this.preset = preset;
        this.orbitYawOffset = 0;
        this.orbitPitchOffset = 0;
        if (this.mode !== 'CUTSCENE') {
            this.mode = preset;
        }
    }

    public togglePreset(): void {
        this.setPreset(this.preset === 'TACTICAL' ? 'HULL' : 'TACTICAL');
    }

    public addTrauma(amount: number): void {
        this.trauma = Math.min(1, this.trauma + amount);
    }

    public setSpeedMs(speedMs: number): void {
        this.speedMs = Math.max(0, speedMs);
    }

    /** Plays sweeping intro flyover and settles directly into the active preset */
    public playIntroCutscene(shipX: number, shipZ: number, shipYaw: number, duration = 5.5): void {
        const fwdX = -Math.sin(shipYaw);
        const fwdZ = -Math.cos(shipYaw);
        const rightX = Math.cos(shipYaw);
        const rightZ = -Math.sin(shipYaw);

        const worldPt = (right: number, up: number, fwd: number): THREE.Vector3 =>
            new THREE.Vector3(
                shipX + rightX * right + fwdX * fwd,
                up,
                shipZ + rightZ * right + fwdZ * fwd
            );

        // End spline right near the chosen preset so there is no jump cut!                                                                                                    
        const endSpec = PRESETS[this.preset];
        const endBack = Math.cos(endSpec.pitch) * endSpec.distance;
        const endUp = Math.sin(endSpec.pitch) * endSpec.distance;

        this.posCurve = new THREE.CatmullRomCurve3([
            worldPt(-30, 18, 28),
            worldPt(-24, 9, -20),
            worldPt(24, 8, -16),
            worldPt(18, 16, 18),
            worldPt(0, endUp, -endBack), // -fwd = behind stern!                                                                                                                 
        ]);

        this.lookCurve = new THREE.CatmullRomCurve3([
            worldPt(0, 3, 0),
            worldPt(0, 4, -3),
            worldPt(0, 3, -2),
            worldPt(0, endSpec.lookHeight, endSpec.lookAhead),
        ]);

        this.cutsceneElapsed = 0;
        this.cutsceneDuration = duration;
        this.mode = 'CUTSCENE';
        this.onCutsceneToggle?.(true);
    }

    public update(
        _shipRoot: THREE.Object3D,
        shipX: number,
        shipY: number,
        shipZ: number,
        shipYaw: number,
        simTime: number,
        waveScale: number,
        frameDt: number,
        waves?: readonly WaveDefinition[]
    ): void {
        const dt = Math.min(frameDt, 0.1);

        if (this.mode === 'CUTSCENE' && this.posCurve && this.lookCurve) {
            this.cutsceneElapsed += dt;
            const rawT = Math.min(1, this.cutsceneElapsed / this.cutsceneDuration);
            const easedT = easeInOutCubic(rawT);

            this.posCurve.getPoint(easedT, this.desiredPos);
            this.lookCurve.getPoint(easedT, this.desiredTarget);

            const minWaterY = getWaveHeightAt(this.desiredPos.x, this.desiredPos.z, simTime, waves, waveScale) + 1.5;
            this.desiredPos.y = Math.max(this.desiredPos.y, minWaterY);

            this.smoothedPos.copy(this.desiredPos);
            this.smoothedTarget.copy(this.desiredTarget);

            if (rawT >= 1) {
                this.mode = this.preset;
                this.orbitYawOffset = 0;
                this.orbitPitchOffset = 0;
                this.onCutsceneToggle?.(false);
            }
        } else if (this.mode === 'DRYDOCK' || this.mode === 'LOBBY' || this.mode === "DEATH_ORBIT") {
            const isLobby = this.mode === 'LOBBY';
            this.drydockAngle += dt * (isLobby ? 0.14 : 0.28);
            const dist = isLobby ? 32 : 38;
            const pitch = isLobby ? 0.25 : 0.42;
            const horiz = Math.cos(pitch) * dist;
            this.desiredPos.set(
                shipX + Math.sin(shipYaw + this.drydockAngle) * horiz,
                shipY + Math.sin(pitch) * dist,
                shipZ + Math.cos(shipYaw + this.drydockAngle) * horiz
            );
            const rightX = Math.cos(shipYaw + this.drydockAngle);
            const rightZ = -Math.sin(shipYaw + this.drydockAngle);
            const sideShift = isLobby ? -4.2 : 0;
            this.desiredTarget.set(shipX + rightX * sideShift, shipY + 2.8, shipZ + rightZ * sideShift);
            const damp = 1 - Math.exp(-6 * dt);
            this.smoothedPos.lerp(this.desiredPos, damp);
            this.smoothedTarget.lerp(this.desiredTarget, damp);
        }
        else {
            const spec = PRESETS[this.preset];
            const blend = 1 - Math.exp(-6.5 * dt);
            const speedRatio = Math.min(1, this.speedMs / 15);

            this.currentDistance = lerp(this.currentDistance, spec.distance + speedRatio * 4.5, blend);
            this.currentPitch = lerp(this.currentPitch, spec.pitch, blend);
            this.currentLookAhead = lerp(this.currentLookAhead, spec.lookAhead + speedRatio * 2.2, blend);
            this.currentLookHeight = lerp(this.currentLookHeight, spec.lookHeight, blend);

            const pitch = THREE.MathUtils.clamp(this.currentPitch + this.orbitPitchOffset, 0.12, 1.32);
            const totalYaw = shipYaw + this.orbitYawOffset;
            const horizDist = Math.cos(pitch) * this.currentDistance;

            this.desiredPos.set(
                shipX + Math.sin(totalYaw) * horizDist,
                shipY + Math.sin(pitch) * this.currentDistance,
                shipZ + Math.cos(totalYaw) * horizDist
            );

            const minWaterY = getWaveHeightAt(this.desiredPos.x, this.desiredPos.z, simTime, waves, waveScale) + 1.5;
            if (this.desiredPos.y < minWaterY) {
                this.desiredPos.y = minWaterY;
            }

            this.desiredTarget.set(
                shipX - Math.sin(shipYaw) * this.currentLookAhead,
                shipY + this.currentLookHeight,
                shipZ - Math.cos(shipYaw) * this.currentLookAhead
            );

            const posDamp = 1 - Math.exp(-7.5 * dt);
            const targetDamp = 1 - Math.exp(-10.0 * dt);
            this.smoothedPos.lerp(this.desiredPos, posDamp);
            this.smoothedTarget.lerp(this.desiredTarget, targetDamp);
        }

        this.camera.position.copy(this.smoothedPos);
        this.camera.lookAt(this.smoothedTarget);

        // Subtle dynamic FOV sense of speed while actively sailing
        const activeSailing = this.mode === 'TACTICAL' || this.mode === 'HULL';
        const targetFov = activeSailing ? 55 + Math.min(1, this.speedMs / 15) * 6.0 : 55;
        this.currentFov = lerp(this.currentFov, targetFov, 1 - Math.exp(-4.0 * dt));
        if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
            this.camera.fov = this.currentFov;
            this.camera.updateProjectionMatrix();
        }

        this.shakeTime += dt;
        if (this.trauma > 0) {
            const shake = this.trauma * this.trauma;
            this.camera.position.x += Math.sin(this.shakeTime * 47) * shake * 0.55;
            this.camera.position.y += Math.cos(this.shakeTime * 53) * shake * 0.45;
            this.camera.rotation.z += Math.sin(this.shakeTime * 39) * shake * 0.035;
            this.trauma = Math.max(0, this.trauma - dt * 1.85);
        }
    }

    private readonly handleMouseDown = (e: MouseEvent): void => {
        if (e.button === 2 && this.mode !== 'CUTSCENE') {
            this.isRightDragging = true;
            this.lastMouseX = e.clientX;
            this.lastMouseY = e.clientY;
        }
    };

    private readonly handleMouseMove = (e: MouseEvent): void => {
        if (!this.isRightDragging) return;
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;

        this.orbitYawOffset -= dx * 0.006;
        this.orbitPitchOffset = THREE.MathUtils.clamp(this.orbitPitchOffset + dy * 0.005, -0.35, 0.55);
    };

    private readonly handleMouseUp = (e: MouseEvent): void => {
        if (e.button === 2) this.isRightDragging = false;
    };

    private readonly handleContextMenu = (e: MouseEvent): void => {
        e.preventDefault();
    };

    public setDrydockMode(active: boolean): void {
        if (active) {
            this.drydockAngle = 0.6;
            this.mode = 'DRYDOCK';
        } else if (this.mode === 'DRYDOCK') {
            this.mode = this.preset;
        }
    }

    public setLobbyMode(active: boolean): void {
        if (active) {
            this.drydockAngle = 0.7;
            this.mode = 'LOBBY';
        } else if (this.mode === 'LOBBY') {
            this.mode = this.preset;
        }
    }

    public setDeathMode(active: boolean): void {
        if (active) {
            this.drydockAngle = 0.5;
            this.mode = 'DEATH_ORBIT';
        } else if (this.mode === 'DEATH_ORBIT') {
            this.mode = this.preset;
        }
    }

    public snapTo(shipX: number, shipY: number, shipZ: number, shipYaw: number): void {
        const spec = PRESETS[this.preset];
        const horiz = Math.cos(spec.pitch) * spec.distance;
        this.smoothedPos.set(
            shipX + Math.sin(shipYaw) * horiz,
            shipY + Math.sin(spec.pitch) * spec.distance,
            shipZ + Math.cos(shipYaw) * horiz
        );
        this.smoothedTarget.set(
            shipX - Math.sin(shipYaw) * spec.lookAhead,
            shipY + spec.lookHeight,
            shipZ - Math.cos(shipYaw) * spec.lookAhead
        );
    }

    public dispose(): void {
        this.domElement.removeEventListener('mousedown', this.handleMouseDown);
        window.removeEventListener('mousemove', this.handleMouseMove);
        window.removeEventListener('mouseup', this.handleMouseUp);
        this.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    }
}