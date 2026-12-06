import * as THREE from "three"

export class ShipView {
    public readonly root = new THREE.Group()
    public readonly axesHelper = new THREE.AxesHelper(12)

    private readonly hullMaterials: THREE.MeshStandardMaterial[] = []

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
        const sailCloth = new THREE.MeshStandardMaterial({
            color: 0xf3ead8,
            roughness: 0.9,
            side: THREE.DoubleSide
        })
        const iron = new THREE.MeshStandardMaterial({ color: 0x2b303a, metalness: 0.6, roughness: 0.45 })

        this.hullMaterials.push(darkWood, deckWood, sailCloth, iron)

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
        const bowCone = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.2, 4), darkWood)
        bowCone.rotation.y = Math.PI / 4
        bowCone.rotation.x = -Math.PI / 2
        bowCone.position.set(0, 0.5, -7.85)
        bowCone.castShadow = true
        this.root.add(bowCone)

        const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 5.2, 8), darkWood)
        bowsprit.rotation.x = -Math.PI / 2.4
        bowsprit.position.set(0, 2.1, -8.5)
        this.root.add(bowsprit)

        // 4. Quarterdeck (Stern +Z) 
        const quaterdeck = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.1, 3.2), darkWood)
        quaterdeck.position.set(0, 2.15, 4.0)
        quaterdeck.castShadow = true
        this.root.add(quaterdeck)

        // 5. Main Mast & Billowing Sail                                                                                             
        const mainMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 11.5, 10), darkWood);
        mainMast.position.set(0, 7.2, -0.5);
        mainMast.castShadow = true;
        this.root.add(mainMast);

        const mainSail = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 6.2, 8, 8), sailCloth);
        mainSail.position.set(0, 7.6, -0.8);
        mainSail.castShadow = true;
        this.root.add(mainSail);

        const cannonGeo = new THREE.CylinderGeometry(0.16,0.22,1.5,8)
        const cannonZOffsets = [-2.2,1.2]

        for(const zPos of cannonZOffsets){
            const portCannon = new THREE.Mesh(cannonGeo,iron)
            portCannon.rotation.z = Math.PI / 2
            portCannon.position.set(-2.1,1.9,zPos)
            portCannon.castShadow = true
            this.root.add(portCannon)

            const startboardCannon = new THREE.Mesh(cannonGeo,iron)
            startboardCannon.rotation.z = -Math/2
            startboardCannon.castShadow = true
            this.root.add(startboardCannon)
        }
    }

    public dispose():void{
        this.root.traverse((obj)=>{
            if(obj instanceof THREE.Mesh){
                obj.geometry.dispose()
                if(Array.isArray(obj.material)){
                    obj.material.forEach((m)=>m.dispose())
                }else{
                    obj.material.dispose()
                }
            }
        })
    }
}