import * as THREE from "three"

export class ShipView {
    public readonly root = new THREE.Group()
    public readonly axesHelper = new THREE.AxesHelper(12)

    private readonly hullMaterials: THREE.MeshStandardMaterial[] = []
    public readonly sailRig = new THREE.Group()
    public readonly rudderPivot = new THREE.Group()

    private readonly lanternMat = new THREE.MeshStandardMaterial({
        color: 0xffcc66,
        emissive: 0xffaa33,
        emissiveIntensity: 2,
    });

    private readonly sailMat = new THREE.MeshStandardMaterial({
        color: 0xf3ead8,
        roughness: 0.9,
        side: THREE.DoubleSide,
    });

    public readonly bowLantern = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.65, 0.45),
        this.lanternMat
    );
    public readonly lanternLight = new THREE.PointLight(0xffaa33, 0, 26);
    private readonly baseSailColor = new THREE.Color(0xf3ead8);
    private readonly damagedSailColor = new THREE.Color(0x6b5b4b);
    private readonly deckChests: THREE.Mesh[] = [];

    constructor() {
        this.root.name = "ShipRoot"
        this.buildProceduralSloop();

        this.root.add(this.axesHelper)
    }

    public setWireframe(enabled: boolean): void {
        for (const mat of this.hullMaterials) {
            mat.wireframe = enabled
        }
    }

    private buildProceduralSloop(): void {
        const darkWood = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85 })
        const deckWood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 })
        const iron = new THREE.MeshStandardMaterial({ color: 0x2b303a, metalness: 0.6, roughness: 0.45 })

        this.hullMaterials.push(darkWood, deckWood, this.sailMat, iron)

        // 1. Main Hull (centered at y = 0.6 so bottom sits below waterline y = 0)  
        const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 11.5), darkWood)
        hull.position.set(0, 0.5, 0)
        hull.castShadow = true
        hull.receiveShadow = true
        this.root.add(hull)

        // 2. Deck Surface 
        const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.25, 10.8), deckWood)
        deck.position.set(0, 1.62, 0)
        deck.receiveShadow = true
        this.root.add(deck)

        // 3. Pointed Bow (-Z direction!) + Bowsprit
        const bowCone = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.2, 4), darkWood);
        bowCone.rotation.y = Math.PI / 4;
        bowCone.rotation.x = -Math.PI / 2;
        bowCone.position.set(0, 0.5, -7.85);
        bowCone.castShadow = true;
        this.root.add(bowCone);

        const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 5.2, 8), darkWood)
        bowsprit.rotation.x = -Math.PI / 2.4
        bowsprit.position.set(0, 2.1, -8.5)
        this.root.add(bowsprit)

        this.bowLantern.position.set(0, 2.6, -10.5)
        this.bowLantern.add(this.lanternLight)
        this.root.add(this.bowLantern)

        // 4. Quarterdeck (Stern +Z) 
        const quaterdeck = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.1, 3.2), darkWood)
        quaterdeck.position.set(0, 2.15, 4.0)
        quaterdeck.castShadow = true
        this.root.add(quaterdeck)

        // 5. Main Mast & Billowing Sail                                                                                             
        const mainMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 11.5, 10), darkWood);
        mainMast.position.set(0, 5.75, 0)
        mainMast.castShadow = true;

        const mainSail = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 6.2, 8, 8), this.sailMat);
        mainSail.position.set(0, 6.0, -0.3)
        mainSail.castShadow = true;

        const secMast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 5.5, 8), darkWood)
        secMast.position.set(0, 13.0, 0)
        const secSail = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 4.2, 8, 8), this.sailMat)
        secSail.position.set(0, 13.0, -0.3)

        this.sailRig.position.set(0, 1.6, -0.5)
        this.root.add(this.sailRig)
        this.sailRig.add(mainMast, mainSail, secMast, secSail)


        this.rudderPivot.position.set(0, 0.3, 5.75)
        const rudderBlade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.4, 1.1), darkWood)
        rudderBlade.position.set(0, 0, 0.55) // offset +Z so hinge is at rudderPivot origin
        this.rudderPivot.add(rudderBlade)
        this.root.add(this.rudderPivot)

        const cannonGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.5, 8)
        const cannonZOffsets = [-2.2, 1.2]

        for (const zPos of cannonZOffsets) {
            const portCannon = new THREE.Mesh(cannonGeo, iron)
            portCannon.rotation.z = Math.PI / 2
            portCannon.position.set(-2.1, 1.9, zPos)
            portCannon.castShadow = true
            this.root.add(portCannon)

            const startboardCannon = new THREE.Mesh(cannonGeo, iron)
            startboardCannon.rotation.z = -Math.PI / 2
            startboardCannon.castShadow = true
            startboardCannon.position.set(2.2, 1.9, zPos)
            this.root.add(startboardCannon)
        }

        // 6. Pre-allocated Deck Cargo Chest Stack (16 slots, hidden until looted)
        const chestGeo = new THREE.BoxGeometry(0.68, 0.44, 0.48);
        const chestMat = new THREE.MeshStandardMaterial({
            color: 0xd99b26,
            metalness: 0.45,
            roughness: 0.4,
        });
        for (let i = 0; i < 16; i++) {
            const chest = new THREE.Mesh(chestGeo, chestMat);
            const col = i % 2;
            const row = Math.floor(i / 2) % 3;
            const layer = Math.floor(i / 6);
            chest.position.set(
                (col === 0 ? -0.65 : 0.65),
                1.97 + layer * 0.45,
                0.75 + row * 0.62
            );
            chest.castShadow = true;
            chest.visible = false;
            this.deckChests.push(chest);
            this.root.add(chest);
        }
    }

    public setNightLantern(factor: number): void {
        this.lanternLight.intensity = factor * 10;
        this.lanternMat.emissiveIntensity = 0.4 + factor * 2.8;
    }

    public setDamageVisuals(sailRatio: number, sinkProgress: number): void {
        // Tattered darkened sails as Sail HP drops while preserving faction sail tint
        this.sailMat.color.copy(this.baseSailColor).lerp(this.damagedSailColor, 1 - sailRatio);

        if (sinkProgress > 0) {
            this.root.position.y -= sinkProgress * 9.0;
            this.root.rotation.z += sinkProgress * 0.45;
            this.root.rotation.x += sinkProgress * 0.35;
        }
    }

    public setFactionSailColor(hex: number): void {
        this.baseSailColor.setHex(hex);
        this.sailMat.color.copy(this.baseSailColor);
    }

    public setDeckChestCount(count: number): void {
        for (let i = 0; i < this.deckChests.length; i++) {
            this.deckChests[i].visible = i < count;
        }
    }

    public dispose(): void {
        const geometries = new Set<THREE.BufferGeometry>()
        const materials = new Set<THREE.Material>()
        this.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
                geometries.add(obj.geometry)
                if (Array.isArray(obj.material)) {
                    obj.material.forEach((m) => m.dispose())
                } else {
                    materials.add(obj.material)
                }
            }
        })
        geometries.forEach((g) => g.dispose())
        materials.forEach((m) => m.dispose())
    }
}