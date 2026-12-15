import * as THREE from 'three';

const MAX_RAIN = 1200;
const RAIN_BOX = 78;
const RAIN_HALF = RAIN_BOX * 0.5;
const RAIN_HEIGHT = 38;

export class RainSystem {
    public readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
    private readonly positions: Float32Array;
    private readonly speeds: Float32Array;
    private maxQualityCount = 800;

    constructor(scene: THREE.Scene) {
        this.positions = new Float32Array(MAX_RAIN * 6);
        this.speeds = new Float32Array(MAX_RAIN);

        for (let i = 0; i < MAX_RAIN; i++) {
            const rx = (Math.random() - 0.5) * RAIN_BOX;
            const ry = Math.random() * RAIN_HEIGHT;
            const rz = (Math.random() - 0.5) * RAIN_BOX;
            this.speeds[i] = 28 + Math.random() * 14;

            const idx = i * 6;
            this.positions[idx] = rx;
            this.positions[idx + 1] = ry;
            this.positions[idx + 2] = rz;
            this.positions[idx + 3] = rx;
            this.positions[idx + 4] = ry - 1.5;
            this.positions[idx + 5] = rz;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        geo.setDrawRange(0, this.maxQualityCount * 2);

        const mat = new THREE.LineBasicMaterial({
            color: 0xdcf0ff,
            transparent: true,
            opacity: 0,
            depthWrite: false,
        });

        this.lines = new THREE.LineSegments(geo, mat);
        this.lines.name = 'WeatherRain';
        this.lines.frustumCulled = false;
        this.lines.visible = false;
        scene.add(this.lines);
    }

    public setMaxCount(count: number): void {
        this.maxQualityCount = Math.min(MAX_RAIN, Math.max(0, Math.floor(count)));
    }

    public update(
        dt: number,
        cameraPos: THREE.Vector3,
        rainIntensity: number,
        windDirX: number,
        windDirZ: number,
        windStrength: number
    ): void {
        const activeRatio = THREE.MathUtils.clamp(rainIntensity * 1.15, 0, 1);
        const activeCount = Math.floor(this.maxQualityCount * activeRatio);
        this.lines.visible = rainIntensity > 0.015 && activeCount > 0;
        if (!this.lines.visible) return;

        this.lines.geometry.setDrawRange(0, activeCount * 2);
        this.lines.position.set(cameraPos.x, 0, cameraPos.z);
        this.lines.material.opacity = THREE.MathUtils.clamp(rainIntensity * 0.72, 0, 0.76);

        // Wind drives horizontal rain speed & streak slant
        const speedScale = 0.75 + windStrength * 0.45;
        const windSpeed = 8.5 * windStrength;
        const streakLen = 1.35 + windStrength * 0.45;
        const slantX = windDirX * windStrength * 0.42;
        const slantZ = windDirZ * windStrength * 0.42;

        const posAttr = this.lines.geometry.attributes.position as THREE.BufferAttribute;

        for (let i = 0; i < activeCount; i++) {
            const idx = i * 6;
            const fall = this.speeds[i] * speedScale * dt;
            const driftX = windDirX * windSpeed * dt;
            const driftZ = windDirZ * windSpeed * dt;

            let x = this.positions[idx] + driftX;
            let y = this.positions[idx + 1] - fall;
            let z = this.positions[idx + 2] + driftZ;

            if (y < 0) y += RAIN_HEIGHT;
            if (x > RAIN_HALF) x -= RAIN_BOX;
            else if (x < -RAIN_HALF) x += RAIN_BOX;
            if (z > RAIN_HALF) z -= RAIN_BOX;
            else if (z < -RAIN_HALF) z += RAIN_BOX;

            this.positions[idx] = x;
            this.positions[idx + 1] = y;
            this.positions[idx + 2] = z;

            this.positions[idx + 3] = x - slantX;
            this.positions[idx + 4] = y - streakLen;
            this.positions[idx + 5] = z - slantZ;
        }

        posAttr.needsUpdate = true;
    }

    public dispose(): void {
        this.lines.geometry.dispose();
        this.lines.material.dispose();
    }
}
