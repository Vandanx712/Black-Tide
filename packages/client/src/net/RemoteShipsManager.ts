import * as THREE from 'three';
import {
    SHIP_SPECS,
    createShipBuoyancyState,
    createShipSimState,
    stepShipBuoyancy,
    type NetShipState,
    type ShipBuoyancyState,
    type ShipSimState,
    type WaveDefinition,
    type WindState,
} from '@black-tide/shared';
import { ShipView } from '../world/ShipView';

interface RemoteShipEntry {
    id: string;
    view: ShipView;
    sim: ShipSimState;
    buoyancy: ShipBuoyancyState;
    targetX: number;
    targetZ: number;
    targetYaw: number;
    sinkProgress: number;
}


export class RemoteShipsManager {
    private readonly entries = new Map<string, RemoteShipEntry>();
    private readonly seenIds = new Set<string>();
    private readonly scene: THREE.Scene;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
    }

    public syncFromSnapshot(
        ships: readonly NetShipState[],
        myPlayerId: string | null,
        isNewSnapshot: boolean,
        wind: WindState,
        simTime: number,
        waveScale: number,
        waves: readonly WaveDefinition[],
        lanternFactor: number,
        dt: number
    ): void {
        this.seenIds.clear();

        for (const net of ships) {
            if (net.id === myPlayerId) continue;
            this.seenIds.add(net.id);

            let entry = this.entries.get(net.id);
            if (!entry || entry.sim.shipClass !== net.shipClass) {
                if (entry) {
                    this.scene.remove(entry.view.root);
                    entry.view.dispose();
                }
                const view = new ShipView(net.shipClass);
                view.root.rotation.order = "YXZ";
                view.setFactionSailColor(0xd96b43);
                this.scene.add(view.root);

                const sim = createShipSimState(net.shipClass);
                sim.x = net.x;
                sim.z = net.z;
                sim.yaw = net.yaw;

                entry = {
                    id: net.id,
                    view,
                    sim,
                    buoyancy: createShipBuoyancyState(),
                    targetX: net.x,
                    targetZ: net.z,
                    targetYaw: net.yaw,
                    sinkProgress: net.sunk ? 1 : 0,
                };
                this.entries.set(net.id, entry);
            }

            if (isNewSnapshot) {
                entry.targetX = net.x;
                entry.targetZ = net.z;
                entry.targetYaw = net.yaw;
                entry.sim.vx = net.vx;
                entry.sim.vz = net.vz;
                entry.sim.angularVel = net.angularVel;
                entry.sim.sailLevel = net.sailLevel;
                entry.sim.rudderAngle = net.rudderAngle;
                entry.sim.anchorDropped = net.anchorDropped;
                entry.sim.anchorRaising = net.anchorRaising;
            } else {
                // Dead-reckon target between 20Hz snapshots so ships never surge/brake
                entry.targetX += entry.sim.vx * dt;
                entry.targetZ += entry.sim.vz * dt;
                entry.targetYaw += entry.sim.angularVel * dt;
            }

            entry.sim.x += entry.sim.vx * dt;
            entry.sim.z += entry.sim.vz * dt;
            entry.sim.yaw += entry.sim.angularVel * dt;

            const blend = 1 - Math.exp(-12 * dt);
            entry.sim.x += (entry.targetX - entry.sim.x) * blend;
            entry.sim.z += (entry.targetZ - entry.sim.z) * blend;
            entry.sim.yaw = lerpAngle(entry.sim.yaw, entry.targetYaw, blend);

            const spec = SHIP_SPECS[entry.sim.shipClass];
            entry.sinkProgress = net.sunk ? Math.min(1, entry.sinkProgress + dt * 0.25) : 0;
            stepShipBuoyancy(
                entry.buoyancy,
                entry.sim,
                spec,
                wind,
                simTime,
                waveScale,
                dt,
                waves,
                entry.sinkProgress * 4.5
            );

            entry.view.root.position.set(entry.sim.x, entry.buoyancy.y, entry.sim.z);
            entry.view.root.rotation.set(entry.buoyancy.pitch, entry.sim.yaw, entry.buoyancy.roll);
            entry.view.setRudderAngle(entry.sim.rudderAngle);
            entry.view.setSailDeployment(entry.sim.sailLevel, dt);
            entry.view.setDamageVisuals(net.sailHp / net.maxSailHp, entry.sinkProgress);
            entry.view.setNightLantern(lanternFactor, false);
        }

        for (const [id, entry] of this.entries) {
            if (!this.seenIds.has(id)) {
                this.scene.remove(entry.view.root);
                entry.view.dispose();
                this.entries.delete(id);
            }
        }
    }

    public dispose(): void {
        for (const entry of this.entries.values()) {
            this.scene.remove(entry.view.root);
            entry.view.dispose();
        }
        this.entries.clear();
    }
}

function lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
}        