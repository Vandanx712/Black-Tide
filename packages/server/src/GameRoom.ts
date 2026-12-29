import { WebSocket } from "ws";
import {
    SERVER_TICK_MS,
    SHIP_SPECS,
    SIM_FIXED_DT,
    SUBSTEPS_PER_TICK,
    captureEnvironmentSnapshot,
    createArchipelago,
    createEnvironmentState,
    createProjectilePool,
    createShipBuoyancyState,
    createShipCombatState,
    createShipSimState,
    createWaveSet,
    createWindState,
    fireBroadside,
    resolveShipRamming,
    stepCombatSimulation,
    stepEnvironmentSimulation,
    stepFloatingChests,
    stepSailLevel,
    stepShipBuoyancy,
    stepShipPhysics,
    toggleAnchor,
    triggerEmergencyRepair,
    updateWaveDefinitions,
    encodePacket,
    type AuthoritativeEnvironmentSnapshot,
    type CombatEventCallbacks,
    type CombatTarget,
    type FloatingChest,
    type InputPacket,
    type JoinPacket,
    type NetChestState,
    type NetProjectileState,
    type NetShipState,
    type ServerPacket,
    type ShipBuoyancyState,
    type ShipCombatState,
    type ShipSimState,
    type PlayerCargoState,
    type ShipLifeState,
    createPlayerCargoState,
    extractAtPort,
    tryHarpoonChests,
    dropPlayerCargoOnSink,
    spawnLootFromShip,
    pickSafeRespawnPort,
} from '@black-tide/shared';
import { leaderboard, profileStore } from './store';

interface PlayerSession {
    id: string;
    userId?: string;
    name: string;
    socket: WebSocket;
    ship: ShipSimState;
    buoyancy: ShipBuoyancyState;
    combat: ShipCombatState;
    cargo: PlayerCargoState;
    lifeState: ShipLifeState;
    respawnTimerSec: number;
    sunkBy?: string;
    latestSteer: number;
    lastProcessedSeq: number;
    queuedInputs: InputPacket[];
    lastHitById: string | null;
    sinkRewarded: boolean;
    lastHitCause: 'broadside' | 'ramming' | null
}
export class GameRoom {
    public readonly worldSeed = 1715;
    public readonly world = createArchipelago(this.worldSeed);
    private readonly wind = createWindState(Math.PI * 0.25, 1.0);
    private readonly env = createEnvironmentState('TradeWind', 0.38);
    private readonly waves = createWaveSet();
    private readonly projectilePool = createProjectilePool(128, 'evict-oldest');
    private readonly chests: FloatingChest[] = [];
    private readonly players = new Map<string, PlayerSession>();


    private tick = 0;
    private nextPlayerNum = 1;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private nextTickAt = 0;

    private readonly envSnapshot: AuthoritativeEnvironmentSnapshot = {
        worldTime: 0.38,
        weather: 'TradeWind',
        windAngleRad: this.wind.angleRad,
        windSpeed: 1,
        waveScale: 1,
        stormIntensity: 0,
        timestamp: 0,
    };

    private readonly combatEvents: CombatEventCallbacks = {
        onHullHit: (_x, _y, _z, _ammo, _region, targetId, attackerId) => {
            if (!targetId || !attackerId || targetId === attackerId) return;
            const victim = this.players.get(targetId);
            const attacker = this.players.get(attackerId);
            if (!victim) return;
            victim.lastHitById = attackerId;
            victim.lastHitCause = 'broadside';
            if (attacker) {
                const ev: ServerPacket = {
                    type: 'event',
                    kind: 'hit',
                    actorName: attacker.name,
                    targetName: victim.name,
                    cause: 'broadside',
                };
                this.send(attacker.socket, ev);
                this.send(victim.socket, ev);
            }
        },
    };

    public start(): void {
        if (this.timer) return
        this.nextTickAt = performance.now() + SERVER_TICK_MS
        const loop = () => {
            this.stepTick()
            const now = performance.now()
            if (now - this.nextTickAt > SERVER_TICK_MS * 4) {
                this.nextTickAt = now
            }
            this.nextTickAt += SERVER_TICK_MS
            const delay = Math.max(1, this.nextTickAt - performance.now())
            this.timer = setTimeout(loop, delay)
        }
        this.timer = setTimeout(loop, SERVER_TICK_MS)
    }

    public stop(): void {
        if (this.timer) {
            clearTimeout(this.timer)
            this.timer = null
        }
    }

    public addPlayer(socket: WebSocket, join: JoinPacket, userId?: string): PlayerSession {
        const id = `p-${this.nextPlayerNum++}`;
        const ship = createShipSimState(join.shipClass);

        const spawnAngle = ((this.nextPlayerNum - 2) * Math.PI) / 3
        ship.x = Math.cos(spawnAngle) * 45
        ship.z = Math.sin(spawnAngle) * 45
        ship.yaw = spawnAngle + Math.PI * 0.5

        const session: PlayerSession = {
            id,
            userId,
            name: join.name,
            socket,
            ship,
            buoyancy: createShipBuoyancyState(),
            combat: createShipCombatState(id, join.shipClass),
            latestSteer: 0,
            lastProcessedSeq: 0,
            queuedInputs: [],
            lastHitById: null,
            sinkRewarded: false,
            cargo: createPlayerCargoState(),
            lifeState: "alive",
            respawnTimerSec: 0,
            lastHitCause: null
        }

        this.players.set(id, session)
        this.send(socket, {
            type: 'welcome',
            playerId: id,
            worldSeed: this.worldSeed,
            tick: this.tick,
        });

        return session
    }

    public removePlayer(playerId: string): void {
        this.players.delete(playerId)
    }

    public queueInput(playerId: string, packet: InputPacket): void {
        const player = this.players.get(playerId);
        if (!player) return;
        const lastQueuedSeq = player.queuedInputs.at(-1)?.seq ?? player.lastProcessedSeq;
        if (packet.seq <= lastQueuedSeq) return;
        if (player.queuedInputs.length < 18) {
            player.queuedInputs.push(packet);
        }
    }

    private stepTick(): void {
        this.tick++

        const targets: CombatTarget[] = []
        const sessions: PlayerSession[] = []
        for (const p of this.players.values()) {
            sessions.push(p)
            targets.push({ ship: p.ship, combat: p.combat, y: p.buoyancy.y })
        }

        for (let s = 0; s < SUBSTEPS_PER_TICK; s++) {
            stepEnvironmentSimulation(this.env, this.wind, SIM_FIXED_DT)
            updateWaveDefinitions(this.waves, this.wind.angleRad, this.wind.strength, this.env.stormIntensity)

            for (let idx = 0; idx < sessions.length; idx++) {
                const p = sessions[idx];
                const spec = SHIP_SPECS[p.ship.shipClass];
                const sailRatio = p.combat.sailHp / spec.maxSailHp;
                const pkt = p.queuedInputs.shift();
                if (pkt) {
                    p.lastProcessedSeq = pkt.seq;
                    if (p.lifeState === 'alive') {
                        p.latestSteer = pkt.steer;
                        if (pkt.sailDelta === 1 || pkt.sailDelta === -1) stepSailLevel(p.ship, pkt.sailDelta);
                        if (pkt.toggleAnchor) toggleAnchor(p.ship);
                        if (pkt.ammoType) p.combat.selectedAmmo = pkt.ammoType;
                        if (pkt.repair) triggerEmergencyRepair(p.ship, p.combat);
                        if (pkt.fireSide === -1 || pkt.fireSide === 1) {
                            fireBroadside(p.ship, p.combat, pkt.fireSide, p.buoyancy.roll, p.buoyancy.y, this.projectilePool);
                        }
                        if (pkt.harpoon) {
                            const port = this.findPortNear(p.ship.x, p.ship.z);
                            if (port) {
                                const banked = extractAtPort(p.cargo, port.name);
                                if (banked > 0 && p.userId) {
                                    void profileStore.bankPlunder(p.userId, banked, Math.round(banked / 10));
                                }
                            } else {
                                tryHarpoonChests(p.cargo, this.chests, p.ship.x, p.ship.z, p.ship.shipClass);
                            }
                        }
                    }
                }
                stepShipPhysics(
                    p.ship,
                    { steer: p.lifeState === 'alive' ? p.latestSteer : 0 },
                    this.wind,
                    SIM_FIXED_DT,
                    p.combat.floodWaterKg + p.cargo.carriedMassKg,
                    sailRatio,
                    this.world
                );

                const extraDraft = (p.combat.floodWaterKg / 24_000) * 1.4 + p.combat.sinkProgress * 4.5;
                stepShipBuoyancy(
                    p.buoyancy,
                    p.ship,
                    spec,
                    this.wind,
                    this.env.simTime,
                    this.env.waveScale,
                    SIM_FIXED_DT,
                    this.waves,
                    extraDraft
                );
                targets[idx].y = p.buoyancy.y;
            }

            for (let i = 0; i < targets.length; i++) {
                for (let j = i + 1; j < targets.length; j++) {
                    resolveShipRamming(targets[i], targets[j], (victimId, attackerId) => {
                        if (victimId === attackerId) return;
                        const victim = this.players.get(victimId);
                        const attacker = this.players.get(attackerId);
                        if (!victim) return;
                        victim.lastHitById = attackerId;
                        victim.lastHitCause = 'ramming';
                        if (attacker) {
                            const ev: ServerPacket = {
                                type: 'event',
                                kind: 'hit',
                                actorName: attacker.name,
                                targetName: victim.name,
                                cause: 'ramming',
                            };
                            this.send(attacker.socket, ev);
                            this.send(victim.socket, ev);
                        }
                    });
                }
            }

            stepCombatSimulation(this.projectilePool, targets, SIM_FIXED_DT, this.combatEvents)
            stepFloatingChests(this.chests, SIM_FIXED_DT)
            for (let idx = 0; idx < sessions.length; idx++) {
                const p = sessions[idx];

                if (p.lifeState === 'alive' && p.combat.sunk) {
                    p.lifeState = 'sinking';
                    p.respawnTimerSec = 6.0;
                    p.ship.sailLevel = 0;
                    p.latestSteer = 0;
                    p.queuedInputs.length = 0;

                    const killer = p.lastHitById ? this.players.get(p.lastHitById) : undefined;
                    p.sunkBy = killer?.name;

                    this.broadcast({
                        type: 'event',
                        kind: 'sink',
                        actorName: killer?.name ?? 'The Sea',
                        targetName: p.name,
                        cause: killer ? (p.lastHitCause ?? 'broadside') : 'sea'
                    })

                    if (!p.sinkRewarded) {
                        p.sinkRewarded = true;
                        const dropped = dropPlayerCargoOnSink(p.cargo, this.chests, p.ship.x, p.ship.z);
                        if (dropped === 0) {
                            spawnLootFromShip(this.chests, p.ship.x, p.ship.z, 1, 80);
                        }
                        if (killer) {
                            if (killer.userId) void profileStore.bankPlunder(killer.userId, 150, 25);
                            void leaderboard.addInfamy(killer.name, 25);
                        }
                    }
                } else if (p.lifeState === 'sinking') {
                    p.respawnTimerSec = Math.max(0, p.respawnTimerSec - SIM_FIXED_DT);
                    if (p.combat.sinkProgress >= 1) {
                        p.lifeState = 'dead';
                    }
                } else if (p.lifeState === 'dead') {
                    p.respawnTimerSec = Math.max(0, p.respawnTimerSec - SIM_FIXED_DT);
                    if (p.respawnTimerSec <= 0) {
                        this.respawnPlayer(p, sessions);
                        targets[idx].y = p.buoyancy.y;
                    }
                }
            }
        }
        if (this.players.size > 0) {
            this.broadcastSnapshot()
        }
    }

    private broadcastSnapshot(): void {
        const BASE_SIGHT_RADIUS = 1100;
        const MIN_SIGHT_RADIUS = 220;
        const sightRadius = Math.max(MIN_SIGHT_RADIUS, BASE_SIGHT_RADIUS * this.env.visibility);
        const sightRadiusSq = sightRadius * sightRadius;
        const ships: NetShipState[] = [];
        for (const p of this.players.values()) {
            const spec = SHIP_SPECS[p.ship.shipClass];
            ships.push({
                id: p.id,
                name: p.name,
                shipClass: p.ship.shipClass,
                x: p.ship.x,
                z: p.ship.z,
                yaw: p.ship.yaw,
                vx: p.ship.vx,
                vz: p.ship.vz,
                angularVel: p.ship.angularVel,
                sailLevel: p.ship.sailLevel,
                rudderAngle: p.ship.rudderAngle,
                anchorDropped: p.ship.anchorDropped,
                anchorRaising: p.ship.anchorRaising,
                hullHp: p.combat.hullHp,
                maxHullHp: spec.maxHullHp,
                sailHp: p.combat.sailHp,
                maxSailHp: spec.maxSailHp,
                sunk: p.combat.sunk,
                ammoType: p.combat.selectedAmmo,
                lastProcessedSeq: p.lastProcessedSeq,
                lifeState: p.lifeState,
                respawnSec: p.respawnTimerSec,
                spawnProtectionSec: p.combat.spawnProtectionSec,
                sunkBy: p.sunkBy
            });
        }

        const projectiles: NetProjectileState[] = [];
        for (let i = 0; i < this.projectilePool.items.length; i++) {
            const pr = this.projectilePool.items[i];
            if (!pr.active) continue;
            projectiles.push({
                id: i,
                ownerId: pr.ownerId,
                ammoType: pr.ammoType,
                x: pr.x,
                y: pr.y,
                z: pr.z,
                vx: pr.vx,
                vy: pr.vy,
                vz: pr.vz,
            });
        }

        const chests: NetChestState[] = this.chests.map((c) => ({
            id: c.id,
            x: c.x,
            z: c.z,
            goldValue: c.goldValue,
            rarity: c.rarity,
        }));

        captureEnvironmentSnapshot(this.env, this.wind, this.envSnapshot)

        const serverTime = Date.now();
        for (const recipient of this.players.values()) {
            if (recipient.socket.readyState !== recipient.socket.OPEN) continue;

            const rx = recipient.ship.x;
            const rz = recipient.ship.z;

            const visibleShips = ships.filter((s) => {
                if (s.id === recipient.id) return true;
                const dx = s.x - rx;
                const dz = s.z - rz;
                return dx * dx + dz * dz <= sightRadiusSq;
            });

            const visibleProjectiles = projectiles.filter((pr) => {
                const dx = pr.x - rx;
                const dz = pr.z - rz;
                return dx * dx + dz * dz <= sightRadiusSq;
            });

            const visibleChests = chests.filter((c) => {
                const dx = c.x - rx;
                const dz = c.z - rz;
                return dx * dx + dz * dz <= sightRadiusSq;
            });

            recipient.socket.send(
                encodePacket({
                    type: 'snapshot',
                    tick: this.tick,
                    serverTime,
                    wind: this.wind,
                    env: this.envSnapshot,
                    ships: visibleShips,
                    projectiles: visibleProjectiles,
                    chests: visibleChests,
                    self: {
                        portCooldown: recipient.combat.portCooldown,
                        starboardCooldown: recipient.combat.starboardCooldown,
                        timber: recipient.combat.timber,
                        floodKg: recipient.combat.floodWaterKg,
                        carriedChests: recipient.cargo.carriedChests,
                        carriedGold: recipient.cargo.carriedGold,
                    },
                } satisfies ServerPacket)
            );
        }
    }

    private respawnPlayer(p: PlayerSession, allSessions: readonly PlayerSession[]): void {
        const threats: Array<{ x: number; z: number }> = [];
        for (const other of allSessions) {
            if (other.id !== p.id && other.lifeState === 'alive') {
                threats.push({ x: other.ship.x, z: other.ship.z });
            }
        }
        const spawn = pickSafeRespawnPort(this.world, threats);
        const spec = SHIP_SPECS[p.ship.shipClass];

        p.ship.x = spawn.x;
        p.ship.z = spawn.z;
        p.ship.yaw = spawn.yaw;
        p.ship.vx = 0;
        p.ship.vz = 0;
        p.ship.angularVel = 0;
        p.ship.sailLevel = 0.5;
        p.ship.rudderAngle = 0;
        p.ship.anchorDropped = false;
        p.ship.anchorRaising = false;
        p.ship.anchorRaiseProgress = 0;

        p.combat.hullHp = spec.maxHullHp;
        p.combat.sailHp = spec.maxSailHp;
        p.combat.floodWaterKg = 0;
        p.combat.leakRateKgPerSec = 0;
        p.combat.portCooldown = 0;
        p.combat.starboardCooldown = 0;
        p.combat.grapeshotSlowTimer = 0;
        p.combat.repairCooldown = 0;
        p.combat.timber = 6;
        p.combat.sunk = false;
        p.combat.sinkProgress = 0;
        p.combat.spawnProtectionSec = 5.0;

        p.buoyancy = createShipBuoyancyState();
        p.lifeState = 'alive';
        p.respawnTimerSec = 0;
        p.sunkBy = undefined;
        p.lastHitById = null;
        p.sinkRewarded = false;
        p.queuedInputs.length = 0;
        p.lastHitCause = null

        this.send(p.socket, {
            type: 'event',
            kind: "respawn",
            actorName: p.name,
            portName: spawn.portName
        })
    }

    private findPortNear(x: number, z: number) {
        for (const isl of this.world.islands) {
            if (isl.hasPort && Math.hypot(x - isl.portX, z - isl.portZ) <= isl.portDockRadius) {
                return isl;
            }
        }
        return null;
    }

    private broadcast(packet: ServerPacket): void {
        const bytes = encodePacket(packet);
        for (const p of this.players.values()) {
            if (p.socket.readyState === p.socket.OPEN) {
                p.socket.send(bytes);
            }
        }
    }

    private send(socket: WebSocket, packet: ServerPacket): void {
        if (socket.readyState === socket.OPEN) {
            socket.send(encodePacket(packet));
        }
    }
}