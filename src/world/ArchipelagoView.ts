import * as THREE from 'three';
import type { ArchipelagoWorld, IslandSeed } from '../sim/world/ArchipelagoGen';

export class ArchipelagoView {
    public readonly root = new THREE.Group();
    private readonly disposables: Array<{ dispose(): void }> = [];

    constructor(world: ArchipelagoWorld) {
        this.root.name = 'ArchipelagoRoot';
        this.buildIslands(world);
        this.buildInstancedProps(world);
        this.buildPorts(world);
    }

    private buildIslands(world: ArchipelagoWorld): void {
        const islandMat = new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.9,
            metalness: 0.02,
            flatShading: true,
        });
        this.disposables.push(islandMat);

        const sand = new THREE.Color(0xe6d298);
        const grass = new THREE.Color(0x2f7d44);
        const rock = new THREE.Color(0x6b6f75);
        const seabed = new THREE.Color(0xbda878);
        const tmpColor = new THREE.Color();

        for (const isl of world.islands) {
            const span = (isl.reefRadius + 25) * 2;
            const geo = new THREE.PlaneGeometry(span, span, 34, 34);
            geo.rotateX(-Math.PI / 2);

            const pos = geo.attributes.position;
            const colors = new Float32Array(pos.count * 3);

            for (let i = 0; i < pos.count; i++) {
                const worldX = isl.x + pos.getX(i);
                const worldZ = isl.z + pos.getZ(i);
                const y = world.getSeabedHeightAt(worldX, worldZ);
                pos.setY(i, y);

                if (y < -0.2) {
                    tmpColor.copy(seabed);
                } else if (y < 3.0) {
                    tmpColor.copy(sand);
                } else if (y < 14.0) {
                    tmpColor.copy(grass);
                } else {
                    tmpColor.copy(rock);
                }

                colors[i * 3] = tmpColor.r;
                colors[i * 3 + 1] = tmpColor.g;
                colors[i * 3 + 2] = tmpColor.b;
            }

            geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
            geo.computeVertexNormals();
            this.disposables.push(geo);

            const mesh = new THREE.Mesh(geo, islandMat);
            mesh.position.set(isl.x, 0, isl.z);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.root.add(mesh);
        }
    }

    private buildInstancedProps(world: ArchipelagoWorld): void {
        const trunkTransforms: THREE.Matrix4[] = [];
        const crownTransforms: THREE.Matrix4[] = [];
        const rockTransforms: THREE.Matrix4[] = [];
        const dummy = new THREE.Object3D();

        // Deterministic scatter per island                                                                                                                                                 
        for (const isl of world.islands) {
            let step = 0;
            for (let a = 0; a < 42; a++) {
                step++;
                const angle = ((isl.id * 17 + step * 2.39996) % (Math.PI * 2));
                const rFrac = ((step * 0.6180339) % 1);
                const dist = isl.radius * (0.18 + 0.78 * rFrac);
                const px = isl.x + Math.cos(angle) * dist;
                const pz = isl.z + Math.sin(angle) * dist;
                const py = world.getSeabedHeightAt(px, pz);

                if (py > 2.2 && py < 14.5 && trunkTransforms.length < 320) {
                    const s = 0.8 + (rFrac * 0.55);
                    dummy.position.set(px, py - 0.3, pz);
                    dummy.rotation.set((rFrac - 0.5) * 0.25, angle, (rFrac - 0.5) * 0.2);
                    dummy.scale.set(s, s, s);
                    dummy.updateMatrix();
                    trunkTransforms.push(dummy.matrix.clone());

                    dummy.position.set(px, py + 4.4 * s, pz);
                    dummy.rotation.set(0, angle, 0);
                    dummy.scale.set(s, s, s);
                    dummy.updateMatrix();
                    crownTransforms.push(dummy.matrix.clone());
                } else if (py > -0.6 && py < 3.5 && step % 2 === 0 && rockTransforms.length < 180) {
                    const rs = 1.2 + rFrac * 2.4;
                    dummy.position.set(px, py - 0.2, pz);
                    dummy.rotation.set(rFrac * 2, angle, rFrac);
                    dummy.scale.set(rs * 1.2, rs * 0.75, rs);
                    dummy.updateMatrix();
                    rockTransforms.push(dummy.matrix.clone());
                }
            }
        }

        const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 5.0, 6);
        trunkGeo.translate(0, 2.5, 0);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });

        const crownGeo = new THREE.ConeGeometry(2.6, 1.8, 6);
        const crownMat = new THREE.MeshStandardMaterial({ color: 0x2a8f46, roughness: 0.8, flatShading: true });

        const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
        const rockMat = new THREE.MeshStandardMaterial({ color: 0x676b73, roughness: 0.9, flatShading: true });

        this.disposables.push(trunkGeo, trunkMat, crownGeo, crownMat, rockGeo, rockMat);

        const addInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[]) => {
            if (matrices.length === 0) return;
            const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
            for (let i = 0; i < matrices.length; i++) inst.setMatrixAt(i, matrices[i]);
            inst.instanceMatrix.needsUpdate = true;
            inst.castShadow = true;
            inst.receiveShadow = true;
            this.root.add(inst);
        };

        addInstanced(trunkGeo, trunkMat, trunkTransforms);
        addInstanced(crownGeo, crownMat, crownTransforms);
        addInstanced(rockGeo, rockMat, rockTransforms);
    }

    private buildPorts(world: ArchipelagoWorld): void {
        const dockMat = new THREE.MeshStandardMaterial({ color: 0x7c502b, roughness: 0.85 });
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0x3bf5d0,
            transparent: true,
            opacity: 0.45,
            side: THREE.DoubleSide,
            depthWrite: false,
        });
        const beaconMat = new THREE.MeshStandardMaterial({
            color: 0xffd166,
            emissive: 0xffaa22,
            emissiveIntensity: 2.2,
        });
        this.disposables.push(dockMat, ringMat, beaconMat);

        for (const isl of world.islands) {
            if (!isl.hasPort) continue;

            const ringGeo = new THREE.RingGeometry(isl.portDockRadius - 1.4, isl.portDockRadius, 36);
            ringGeo.rotateX(-Math.PI / 2);
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.position.set(isl.portX, 0.12, isl.portZ);

            const pierGeo = new THREE.BoxGeometry(5, 1.4, 14);
            const pier = new THREE.Mesh(pierGeo, dockMat);
            pier.position.set(isl.portX, 0.5, isl.portZ);
            pier.lookAt(isl.x, 0.5, isl.z);

            const beaconGeo = new THREE.BoxGeometry(1.6, 4.5, 1.6);
            const beacon = new THREE.Mesh(beaconGeo, beaconMat);
            beacon.position.set(isl.portX, 2.5, isl.portZ);

            this.disposables.push(ringGeo, pierGeo, beaconGeo);
            this.root.add(ring, pier, beacon);
        }
    }

    public static findPortAt(world: ArchipelagoWorld, x: number, z: number): IslandSeed | null {
        for (const isl of world.islands) {
            if (!isl.hasPort) continue;
            if (Math.hypot(x - isl.portX, z - isl.portZ) <= isl.portDockRadius) {
                return isl;
            }
        }
        return null;
    }

    public dispose(): void {
        for (const d of this.disposables) d.dispose();
    }
}           