export type ShipClassId = 'sloop' | 'brigantine' | 'galleon';


export interface ShipSpec {
    id: ShipClassId;
    name: string;
    baseMassKg: number;
    maxSailForce: number;       // Newtons-equivalent scaled for feel                                                                                                        
    forwardDrag: number;        // linear + quadratic keel drag along bow                                                                                                    
    lateralDrag: number;        // 6x-10x higher keel resistance sideways                                                                                                    
    angularDrag: number;        // water resistance against yaw spin                                                                                                         
    rudderTorque: number;       // steering responsiveness                                                                                                                   
    anchorDragMultiplier: number;
    anchorRaiseTimeSeconds: number;
    headwindEfficiency: number; // Sloop handles headwinds best!                                                                                                             
    tailwindEfficiency: number; // Galleon dominates tailwinds!                                                                                                              
    halfLength: number;
    halfWidth: number;
    draftMeters: number;
    maxHullHp:number;
    maxSailHp:number;
    cannonsPerSide:number;
    reloadTimeSec:number
}

export const SHIP_SPECS: Record<ShipClassId, ShipSpec> = {
    sloop: {
        id: 'sloop',
        name: 'Sloop',
        baseMassKg: 18_000,
        maxSailForce: 95_000,
        forwardDrag: 1.1,
        lateralDrag: 9.0,
        angularDrag: 3.4,
        rudderTorque: 3.2,
        anchorDragMultiplier: 8.5,
        anchorRaiseTimeSeconds: 2.2,
        headwindEfficiency: 0.28,
        tailwindEfficiency: 1.15,
        halfLength: 5.5,
        halfWidth: 2.0,
        draftMeters: 2.0,
        maxHullHp:350,
        maxSailHp:160,
        cannonsPerSide:2,
        reloadTimeSec:2.2
    },
    brigantine: {
        id: 'brigantine',
        name: 'Brigantine',
        baseMassKg: 42_000,
        maxSailForce: 195_000,
        forwardDrag: 1.25,
        lateralDrag: 9.5,
        angularDrag: 3.6,
        rudderTorque: 2.6,
        anchorDragMultiplier: 8.0,
        anchorRaiseTimeSeconds: 4.5,
        headwindEfficiency: 0.22,
        tailwindEfficiency: 1.22,
        halfLength: 7.5,
        halfWidth: 2.6,
        draftMeters: 3.8,
        maxHullHp:650,
        maxSailHp:280,
        cannonsPerSide:4,
        reloadTimeSec:3.0
    },
    galleon: {
        id: 'galleon',
        name: 'Galleon',
        baseMassKg: 95_000,
        maxSailForce: 380_000,
        forwardDrag: 1.5,
        lateralDrag: 11.0,
        angularDrag: 4.0,
        rudderTorque: 1.9,
        anchorDragMultiplier: 7.5,
        anchorRaiseTimeSeconds: 8.0,
        headwindEfficiency: 0.16,
        tailwindEfficiency: 1.32,
        halfLength: 10.5,
        halfWidth: 3.4,
        draftMeters: 6.2,
        maxHullHp:1150,
        maxSailHp:450,
        cannonsPerSide:6,
        reloadTimeSec:4.0 
    },
};
