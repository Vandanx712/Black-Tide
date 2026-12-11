import * as THREE from 'three';
import { LOOT_RARITY_SPECS, type FloatingChest } from '../sim/entities/LootSystem';
import { getWaveHeightAt, type WaveDefinition } from '../sim/math/WaveSystem';

const MAX_FLOATING_CHESTS = 64;

export class LootView {
    public readonly mesh: THREE.InstancedMesh;
    private readonly dummy = new THREE.Object3D();
    private readonly tmpColor = new THREE.Color();

    constructor() {
        const geo = new THREE.BoxGeometry(1.2, 0.8, 0.85);
        const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0x3b2a08,
            emissiveIntensity: 0.45,
            metalness: 0.55,
            roughness: 0.35,
        });
        this.mesh = new THREE.InstancedMesh(geo, mat, MAX_FLOATING_CHESTS);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.frustumCulled = false;
        this.mesh.setColorAt(0, this.tmpColor.setHex(0xffcf40));
        this.mesh.count = 0;
    }

    public update(
        chests: readonly FloatingChest[],
        simTime: number,
        waveScale: number,
        waves: readonly WaveDefinition[]
    ): void {
        let count = 0;
        for (let i = 0; i < chests.length && count < MAX_FLOATING_CHESTS; i++) {
            const c = chests[i];
            if (c.collected || c.ttlSeconds <= 0) continue;

            const waveY = getWaveHeightAt(c.x, c.z, simTime, waves, waveScale);
            const bob = Math.sin(simTime * 2.5 + c.bobPhase) * 0.14;

            // Sink & shrink gently during the final 6 seconds before despawning
            const fadeT = c.ttlSeconds < 6.0 ? Math.max(0.05, c.ttlSeconds / 6.0) : 1.0;
            const blinkPulse = c.ttlSeconds < 6.0 ? 0.85 + 0.15 * Math.sin(simTime * 14) : 1.0;
            const sinkOffset = (1 - fadeT) * -0.9;

            this.dummy.position.set(c.x, waveY + 0.18 + bob + sinkOffset, c.z);
            this.dummy.rotation.set(
                Math.sin(simTime * 1.9 + c.bobPhase) * 0.18,
                c.bobPhase + simTime * 0.35,
                Math.cos(simTime * 2.1 + c.bobPhase) * 0.16
            );
            this.dummy.scale.setScalar(fadeT * blinkPulse);
            this.dummy.updateMatrix();
            this.mesh.setMatrixAt(count, this.dummy.matrix);

            const colorHex = LOOT_RARITY_SPECS[c.rarity].colorHex;
            this.tmpColor.setHex(colorHex);
            this.mesh.setColorAt(count, this.tmpColor);
            count++;
        }
        this.mesh.count = count;
        if (count > 0) {
            this.mesh.instanceMatrix.needsUpdate = true;
            if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
        }
    }

    public dispose(): void {
        this.mesh.geometry.dispose();
        (this.mesh.material as THREE.Material).dispose();
    }
}
