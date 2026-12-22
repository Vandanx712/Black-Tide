import * as THREE from 'three';
import {
    SHIP_SPECS,
    createShipBuoyancyState,
    createShipSimState,
    getPointOfSailFactor,
    stepShipBuoyancy,
    SERVER_TICK_MS,
    type NetShipState,
    type ShipBuoyancyState,
    type ShipSimState,
    type WaveDefinition,
    type WindState,
} from '@black-tide/shared';
import { ShipView } from '../world/ShipView';

const INTERP_DELAY_MS = 100;      // 2 server ticks at 20Hz                                                                                                              
const MAX_EXTRAPOLATE_SEC = 0.15; // safety cap if >150ms burst drop occurs                                                                                              

interface BufferedShipSample {
    serverMs: number;
    net: NetShipState;
}

interface RemoteShipEntry {
    id: string;
    view: ShipView;
    sim: ShipSimState;
    buoyancy: ShipBuoyancyState;
    samples: BufferedShipSample[];
    sinkProgress: number;
    wasSunk: boolean
}


export class RemoteShipsManager {
    private readonly entries = new Map<string, RemoteShipEntry>();
    private readonly seenIds = new Set<string>();
    private readonly scene: THREE.Scene;

    private interpServerMs: number | null = null;

    constructor(scene: THREE.Scene) {
        this.scene = scene;
    }

    public syncFromSnapshot(
        ships: readonly NetShipState[],
        myPlayerId: string | null,
        snapTick: number,
        wind: WindState,
        simTime: number,
        waveScale: number,
        waves: readonly WaveDefinition[],
        lanternFactor: number,
        dt: number
    ): void {
        this.seenIds.clear();

        const snapServerMs = snapTick * SERVER_TICK_MS;
        const targetPlayMs = snapServerMs - INTERP_DELAY_MS;
        if (this.interpServerMs === null) {
            this.interpServerMs = targetPlayMs;
        } else {
            this.interpServerMs += dt * 1000;
            const drift = targetPlayMs - this.interpServerMs;
            // Hard-snap only on big hiccups (>250ms), otherwise gently pull into sync                                                                                         
            this.interpServerMs += Math.abs(drift) > 250 ? drift : drift * 0.1;
        }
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
                    samples: [],
                    sinkProgress: net.sunk ? 1 : 0,
                    wasSunk: net.sunk
                };
                this.entries.set(net.id, entry);
            }

            if (entry.wasSunk && !net.sunk) {
                entry.samples.length = 0;
                entry.sim.x = net.x;
                entry.sim.z = net.z;
                entry.sim.yaw = net.yaw;
                entry.buoyancy = createShipBuoyancyState();
                entry.sinkProgress = 0;
            }
            entry.wasSunk = net.sunk;

            const samples = entry.samples;
            if (samples.length === 0 || snapServerMs > samples[samples.length - 1].serverMs) {
                samples.push({ serverMs: snapServerMs, net });
                if (samples.length > 25) samples.shift();
            }

            const playMs = this.interpServerMs;
            const newest = samples[samples.length - 1];
            if (playMs <= samples[0].serverMs) {
                const s0 = samples[0].net;
                entry.sim.x = s0.x;
                entry.sim.z = s0.z;
                entry.sim.yaw = s0.yaw;
                entry.sim.rudderAngle = s0.rudderAngle;
                entry.sim.sailLevel = s0.sailLevel;
                entry.sim.vx = s0.vx;
                entry.sim.vz = s0.vz;
            } else if (playMs >= newest.serverMs) {
                const extraSec = Math.min(MAX_EXTRAPOLATE_SEC, (playMs - newest.serverMs) / 1000);
                entry.sim.x = newest.net.x + newest.net.vx * extraSec;
                entry.sim.z = newest.net.z + newest.net.vz * extraSec;
                entry.sim.yaw = newest.net.yaw + newest.net.angularVel * extraSec;
                entry.sim.rudderAngle = newest.net.rudderAngle;
                entry.sim.sailLevel = newest.net.sailLevel;
                entry.sim.vx = newest.net.vx;
                entry.sim.vz = newest.net.vz;
            } else {
                for (let i = 0; i < samples.length - 1; i++) {
                    const a = samples[i];
                    const b = samples[i + 1];
                    if (a.serverMs <= playMs && playMs <= b.serverMs) {
                        const span = Math.max(1, b.serverMs - a.serverMs);
                        const t = Math.max(0, Math.min(1, (playMs - a.serverMs) / span));
                        entry.sim.x = a.net.x + (b.net.x - a.net.x) * t;
                        entry.sim.z = a.net.z + (b.net.z - a.net.z) * t;
                        entry.sim.yaw = lerpAngle(a.net.yaw, b.net.yaw, t);
                        entry.sim.rudderAngle = a.net.rudderAngle + (b.net.rudderAngle - a.net.rudderAngle) * t;
                        entry.sim.sailLevel = b.net.sailLevel;
                        entry.sim.vx = b.net.vx;
                        entry.sim.vz = b.net.vz;
                        break;
                    }
                }
            }

            while (samples.length > 2 && samples[1].serverMs <= playMs) {
                samples.shift();
            }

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
                0
            );

            const fwdX = -Math.sin(entry.sim.yaw);
            const fwdZ = -Math.cos(entry.sim.yaw);
            const forwardSpeed = entry.sim.vx * fwdX + entry.sim.vz * fwdZ;
            const speedRatio = Math.min(1, Math.abs(forwardSpeed) / 10);
            const turnHeel = -newest.net.angularVel * speedRatio * 0.14;
            const posFactor = getPointOfSailFactor(entry.sim.yaw, wind, spec);

            entry.view.root.position.set(entry.sim.x, entry.buoyancy.y, entry.sim.z);
            entry.view.root.rotation.set(entry.buoyancy.pitch, entry.sim.yaw, entry.buoyancy.roll + turnHeel);
            entry.view.setRudderAngle(entry.sim.rudderAngle);
            entry.view.setSailDeployment(entry.sim.sailLevel, dt);
            entry.view.setDamageVisuals(net.sailHp / net.maxSailHp, entry.sinkProgress);
            entry.view.setSpawnShield(net.spawnProtectionSec, dt);
            entry.view.updateSailingVfx(
                forwardSpeed,
                entry.sim.yaw,
                wind.angleRad,
                wind.strength,
                posFactor,
                dt,
                net.sunk
            );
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

    public getShipPoseByName(
        name: string
    ): { x: number; y: number; z: number; yaw: number } | null {
        for (const entry of this.entries.values()) {
            const latest = entry.samples[entry.samples.length - 1]?.net;
            if (latest && latest.name === name) {
                return {
                    x: entry.sim.x,
                    y: entry.buoyancy.y,
                    z: entry.sim.z,
                    yaw: entry.sim.yaw,
                };
            }
        }
        return null;
    }

    public dispose(): void {
        for (const entry of this.entries.values()) {
            this.scene.remove(entry.view.root);
            entry.view.dispose();
        }
        this.entries.clear();
        this.interpServerMs = null;
    }
}

function lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
}        