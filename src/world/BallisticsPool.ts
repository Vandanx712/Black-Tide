
import * as THREE from 'three';
import { AMMO_SPECS, type AmmoType } from '../sim/constants/AmmoSpecs';
import { SHIP_SPECS, type ShipClassId } from '../sim/constants/ShipSpecs';
import {
    GRAVITY,
    MAX_PROJECTILES,
    type Broadside,
    type HitRegion,
    type ProjectilePool,
} from '../sim/combat/CombatSystem';

interface ParticleSlot {
    active: boolean;
    x: number; y: number; z: number;
    vx: number; vy: number; vz: number;
    age: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    gravityScale: number;
}

const MAX_PARTICLES = 256;
const ARC_POINTS = 20;

export class BallisticsPool {
    public readonly root = new THREE.Group();

    private readonly ballMesh: THREE.InstancedMesh;
    private readonly particleMesh: THREE.InstancedMesh;
    private readonly particles: ParticleSlot[] = [];
    private particleCursor = 0;

    private readonly arcPositions = new Float32Array(ARC_POINTS * 3);
    private readonly arcPoints: THREE.Points;

    private readonly dummy = new THREE.Object3D();
    private readonly tmpColor = new THREE.Color();

    constructor() {
        this.root.name = 'BallisticsPool';

        // 1. Cannonballs InstancedMesh (1 draw call for all 128 shells)
        const ballGeo = new THREE.SphereGeometry(0.28, 8, 8);
        const ballMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.45,
            metalness: 0.7,
        });
        this.ballMesh = new THREE.InstancedMesh(ballGeo, ballMat, MAX_PROJECTILES);
        this.ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.ballMesh.frustumCulled = false;
        this.ballMesh.setColorAt(0, this.tmpColor.setHex(0x22262e)); // enables instanceColor shader
        this.ballMesh.count = 0;
        this.root.add(this.ballMesh);

        // 2. Pooled FX Particles (muzzle smoke, splashes, wood splinters)                                                                                                  
        const partGeo = new THREE.DodecahedronGeometry(0.45, 0);
        const partMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.78,
        });
        this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
        this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.particleMesh.frustumCulled = false;
        this.particleMesh.setColorAt(0, this.tmpColor.setHex(0xffffff));
        this.particleMesh.count = 0;
        this.root.add(this.particleMesh);

        for (let i = 0; i < MAX_PARTICLES; i++) {
            this.particles.push({
                active: false,
                x: 0, y: 0, z: 0,
                vx: 0, vy: 0, vz: 0,
                age: 0, maxAge: 1,
                startScale: 1, endScale: 0.1,
                gravityScale: 1,
            });
        }

        // 3. Wave-roll Broadside Aiming Arc
        const arcGeo = new THREE.BufferGeometry();
        arcGeo.setAttribute('position', new THREE.BufferAttribute(this.arcPositions, 3));
        const arcMat = new THREE.PointsMaterial({
            color: 0xffe066,
            size: 0.65,
            transparent: true,
            opacity: 0.8,
            depthWrite: false,
        });
        this.arcPoints = new THREE.Points(arcGeo, arcMat);
        this.arcPoints.frustumCulled = false;
        this.root.add(this.arcPoints);
    }

    private spawnParticle(
        x: number, y: number, z: number,
        vx: number, vy: number, vz: number,
        maxAge: number,
        startScale: number,
        endScale: number,
        gravityScale: number,
        colorHex: number
    ): void {
        const idx = this.particleCursor;
        this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

        const p = this.particles[idx];
        p.active = true;
        p.x = x; p.y = y; p.z = z;
        p.vx = vx; p.vy = vy; p.vz = vz;
        p.age = 0;
        p.maxAge = maxAge;
        p.startScale = startScale;
        p.endScale = endScale;
        p.gravityScale = gravityScale;

        // Color stored directly via index when syncing; store on slot or set here:
        this.particleMesh.setColorAt(idx, this.tmpColor.setHex(colorHex));
        if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    public spawnMuzzleBurst(x: number, y: number, z: number, dirX: number, dirZ: number): void {
        for (let i = 0; i < 3; i++) {
            this.spawnParticle(
                x, y, z,
                dirX * (5 + i * 3) + (Math.random() - 0.5) * 2,
                1.5 + Math.random() * 2,
                dirZ * (5 + i * 3) + (Math.random() - 0.5) * 2,
                0.55 + Math.random() * 0.25,
                0.8,
                2.4,
                -0.25, // smoke floats gently upward                                                                                                                            
                0xeaeef2
            );
        }
    }

    public spawnWaterSplash(x: number, z: number): void {
        for (let i = 0; i < 5; i++) {
            this.spawnParticle(
                x + (Math.random() - 0.5) * 0.8,
                0.2,
                z + (Math.random() - 0.5) * 0.8,
                (Math.random() - 0.5) * 4.5,
                6 + Math.random() * 6,
                (Math.random() - 0.5) * 4.5,
                0.85,
                0.7,
                1.6,
                1.0,
                0xeaf8ff
            );
        }
    }

    public spawnHitBurst(x: number, y: number, z: number, region: HitRegion): void {
        const color = region === 'sail' ? 0xf3ead8 : 0xd9822b;
        for (let i = 0; i < 6; i++) {
            this.spawnParticle(
                x, y, z,
                (Math.random() - 0.5) * 9,
                3 + Math.random() * 6,
                (Math.random() - 0.5) * 9,
                0.7,
                0.7,
                0.15,
                1.0,
                i === 0 ? 0xff5500 : color
            );
        }
    }

    /** Draws 20 dotted points showing where the hovered side's broadside will land */
    public updateAimArc(
        visible: boolean,
        shipX: number, shipY: number, shipZ: number,
        shipYaw: number, shipVx: number, shipVz: number,
        shipRoll: number,
        shipClass: ShipClassId,
        ammoType: AmmoType,
        side: Broadside
    ): void {
        this.arcPoints.visible = visible;
        if (!visible) return;

        const spec = SHIP_SPECS[shipClass];
        const ammo = AMMO_SPECS[ammoType];
        const sideX = Math.cos(shipYaw) * side;
        const sideZ = -Math.sin(shipYaw) * side;

        const elev = Math.max(0.05, Math.min(0.55, 0.19 + shipRoll * side));
        const horizSpeed = ammo.muzzleSpeed * Math.cos(elev);
        const vy0 = ammo.muzzleSpeed * Math.sin(elev);

        const startX = shipX + sideX * (spec.halfWidth + 0.4);
        const startY = shipY + 1.9;
        const startZ = shipZ + sideZ * (spec.halfWidth + 0.4);
        const vx = sideX * horizSpeed + shipVx * 0.6;
        const vz = sideZ * horizSpeed + shipVz * 0.6;

        // Solve y(t) = 0 flight time roughly to spread dots nicely up to water hit                                                                                         
        const tFlight = (vy0 + Math.sqrt(vy0 * vy0 + 2 * GRAVITY * Math.max(0.5, startY))) / GRAVITY;

        for (let i = 0; i < ARC_POINTS; i++) {
            const t = ((i + 1) / ARC_POINTS) * tFlight;
            this.arcPositions[i * 3] = startX + vx * t;
            this.arcPositions[i * 3 + 1] = Math.max(0.08, startY + vy0 * t - 0.5 * GRAVITY * t * t);
            this.arcPositions[i * 3 + 2] = startZ + vz * t;
        }
        (this.arcPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    public updateVisuals(pool: ProjectilePool, dt: number): void {
        // 1. Sync active cannonballs                                                                                                                                       
        let activeBalls = 0;
        const items = pool.items;
        for (let i = 0; i < items.length; i++) {
            const p = items[i];
            if (!p.active) continue;

            this.dummy.position.set(p.x, p.y, p.z);
            this.dummy.rotation.set(0, 0, 0);
            this.dummy.scale.setScalar(1);
            this.dummy.updateMatrix();
            this.ballMesh.setMatrixAt(activeBalls, this.dummy.matrix);
            this.ballMesh.setColorAt(activeBalls, this.tmpColor.setHex(AMMO_SPECS[p.ammoType].colorHex));
            activeBalls++;
        }
        this.ballMesh.count = activeBalls;
        if (activeBalls > 0) {
            this.ballMesh.instanceMatrix.needsUpdate = true;
            if (this.ballMesh.instanceColor) this.ballMesh.instanceColor.needsUpdate = true;
        }

        // 2. Step & sync FX particles (compacted count)                                                                                                                    
        // Note: store particle colors in a small Uint32Array if you want compacting without color shifting;                                                                
        // keeping fixed slots with scale 0 for inactive is also super fast at 256 max!                                                                                     
        let highestActive = 0;
        for (let i = 0; i < MAX_PARTICLES; i++) {
            const pt = this.particles[i];
            if (!pt.active) {
                this.dummy.scale.setScalar(0);
                this.dummy.updateMatrix();
                this.particleMesh.setMatrixAt(i, this.dummy.matrix);
                continue;
            }

            pt.age += dt;
            if (pt.age >= pt.maxAge) {
                pt.active = false;
                this.dummy.scale.setScalar(0);
                this.dummy.updateMatrix();
                this.particleMesh.setMatrixAt(i, this.dummy.matrix);
                continue;
            }

            pt.vy -= GRAVITY * pt.gravityScale * dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.z += pt.vz * dt;

            const t = pt.age / pt.maxAge;
            const scale = pt.startScale + (pt.endScale - pt.startScale) * t;
            this.dummy.position.set(pt.x, pt.y, pt.z);
            this.dummy.rotation.set(pt.age * 2, pt.age * 1.5, 0);
            this.dummy.scale.setScalar(scale);
            this.dummy.updateMatrix();
            this.particleMesh.setMatrixAt(i, this.dummy.matrix);
            highestActive = i + 1;
        }
        this.particleMesh.count = highestActive;
        if (highestActive > 0) {
            this.particleMesh.instanceMatrix.needsUpdate = true;
        }
    }

    public dispose(): void {
        this.ballMesh.geometry.dispose();
        (this.ballMesh.material as THREE.Material).dispose();
        this.particleMesh.geometry.dispose();
        (this.particleMesh.material as THREE.Material).dispose();
        this.arcPoints.geometry.dispose();
        (this.arcPoints.material as THREE.Material).dispose();
    }
}
