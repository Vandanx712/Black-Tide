import * as THREE from 'three';

const MAIN_SEGMENTS = 14;
const BRANCH_SEGMENTS = 5;
const TOTAL_SEGMENTS = MAIN_SEGMENTS + BRANCH_SEGMENTS * 2;
const TOTAL_VERTICES = TOTAL_SEGMENTS * 2;

export class LightningSystem {
    public readonly boltLines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    public readonly flashLight: THREE.PointLight;
    public flashIntensity = 0;

    private readonly boltPositions: Float32Array;
    private nextStrikeTimer = 4.2;
    private boltVisibleTimer = 0;
    private pendingDoublePulse = false;
    private doublePulseTimer = 0;
    private boltsEnabled = true;

    constructor(scene: THREE.Scene) {
        this.boltPositions = new Float32Array(TOTAL_VERTICES * 3);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(this.boltPositions, 3));

        const mat = new THREE.LineBasicMaterial({
            color: 0xdbeeff,
            transparent: true,
            opacity: 0,
            depthWrite: false,
            fog: false,
            blending: THREE.AdditiveBlending,
        });

        this.boltLines = new THREE.LineSegments(geo, mat);
        this.boltLines.name = 'WeatherLightningBolt';
        this.boltLines.frustumCulled = false;
        this.boltLines.visible = false;
        scene.add(this.boltLines);

        // Localized dramatic storm illumination flash
        this.flashLight = new THREE.PointLight(0xb8d4ff, 0, 1600, 1.15);
        scene.add(this.flashLight);
    }

    public setBoltsEnabled(enabled: boolean): void {
        this.boltsEnabled = enabled;
        if (!enabled) {
            this.boltLines.visible = false;
        }
    }

    private triggerStrike(anchorX: number, anchorZ: number): void {
        const angle = Math.random() * Math.PI * 2;
        const dist = 380 + Math.random() * 520;
        const strikeX = anchorX + Math.cos(angle) * dist;
        const strikeZ = anchorZ + Math.sin(angle) * dist;

        this.flashIntensity = 1.0;
        this.boltVisibleTimer = 0.16;
        this.flashLight.position.set(strikeX, 160, strikeZ);

        if (Math.random() < 0.45) {
            this.pendingDoublePulse = true;
            this.doublePulseTimer = 0.11 + Math.random() * 0.08;
        }

        if (!this.boltsEnabled) return;

        // Build jagged main trunk + 2 short forks directly in pre-allocated buffer
        const topY = 235;
        let curX = strikeX + (Math.random() - 0.5) * 40;
        let curY = topY;
        let curZ = strikeZ + (Math.random() - 0.5) * 40;

        let vIdx = 0;
        const stepY = topY / MAIN_SEGMENTS;

        let branch1X = curX;
        let branch1Y = curY;
        let branch1Z = curZ;
        let branch2X = curX;
        let branch2Y = curY;
        let branch2Z = curZ;

        for (let i = 0; i < MAIN_SEGMENTS; i++) {
            const nextX = curX + (Math.random() - 0.5) * 26;
            const nextY = Math.max(0, curY - stepY);
            const nextZ = curZ + (Math.random() - 0.5) * 26;

            this.boltPositions[vIdx++] = curX;
            this.boltPositions[vIdx++] = curY;
            this.boltPositions[vIdx++] = curZ;
            this.boltPositions[vIdx++] = nextX;
            this.boltPositions[vIdx++] = nextY;
            this.boltPositions[vIdx++] = nextZ;

            if (i === 3) {
                branch1X = nextX;
                branch1Y = nextY;
                branch1Z = nextZ;
            } else if (i === 7) {
                branch2X = nextX;
                branch2Y = nextY;
                branch2Z = nextZ;
            }

            curX = nextX;
            curY = nextY;
            curZ = nextZ;
        }

        // Branch 1
        let bx = branch1X;
        let by = branch1Y;
        let bz = branch1Z;
        const b1DirX = (Math.random() - 0.5) * 32;
        const b1DirZ = (Math.random() - 0.5) * 32;
        for (let i = 0; i < BRANCH_SEGMENTS; i++) {
            const nx = bx + b1DirX * 0.45 + (Math.random() - 0.5) * 14;
            const ny = Math.max(0, by - 19);
            const nz = bz + b1DirZ * 0.45 + (Math.random() - 0.5) * 14;
            this.boltPositions[vIdx++] = bx;
            this.boltPositions[vIdx++] = by;
            this.boltPositions[vIdx++] = bz;
            this.boltPositions[vIdx++] = nx;
            this.boltPositions[vIdx++] = ny;
            this.boltPositions[vIdx++] = nz;
            bx = nx;
            by = ny;
            bz = nz;
        }

        // Branch 2
        bx = branch2X;
        by = branch2Y;
        bz = branch2Z;
        const b2DirX = (Math.random() - 0.5) * 28;
        const b2DirZ = (Math.random() - 0.5) * 28;
        for (let i = 0; i < BRANCH_SEGMENTS; i++) {
            const nx = bx + b2DirX * 0.45 + (Math.random() - 0.5) * 12;
            const ny = Math.max(0, by - 16);
            const nz = bz + b2DirZ * 0.45 + (Math.random() - 0.5) * 12;
            this.boltPositions[vIdx++] = bx;
            this.boltPositions[vIdx++] = by;
            this.boltPositions[vIdx++] = bz;
            this.boltPositions[vIdx++] = nx;
            this.boltPositions[vIdx++] = ny;
            this.boltPositions[vIdx++] = nz;
            bx = nx;
            by = ny;
            bz = nz;
        }

        (this.boltLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        this.boltLines.visible = true;
    }

    public update(dt: number, stormIntensity: number, anchorX: number, anchorZ: number): void {
        if (stormIntensity > 0.55) {
            this.nextStrikeTimer -= dt;
            if (this.nextStrikeTimer <= 0) {
                this.triggerStrike(anchorX, anchorZ);
                // Natural non-constant storm cadence (4s .. 11.5s)
                this.nextStrikeTimer = 4.0 + Math.random() * 7.5;
            }
        } else {
            this.pendingDoublePulse = false;
            this.nextStrikeTimer = Math.min(this.nextStrikeTimer, 4.5);
        }

        if (this.pendingDoublePulse) {
            this.doublePulseTimer -= dt;
            if (this.doublePulseTimer <= 0) {
                this.pendingDoublePulse = false;
                this.flashIntensity = 0.78;
                this.boltVisibleTimer = Math.max(this.boltVisibleTimer, 0.11);
            }
        }

        this.flashIntensity = Math.max(0, this.flashIntensity - dt * 5.8);
        this.flashLight.intensity = this.flashIntensity * 28;

        if (this.boltVisibleTimer > 0) {
            this.boltVisibleTimer -= dt;
            this.boltLines.material.opacity = THREE.MathUtils.clamp(this.boltVisibleTimer / 0.14, 0, 1);
            if (this.boltVisibleTimer <= 0) {
                this.boltLines.visible = false;
            }
        }
    }

    public dispose(): void {
        this.boltLines.geometry.dispose();
        this.boltLines.material.dispose();
    }
}
