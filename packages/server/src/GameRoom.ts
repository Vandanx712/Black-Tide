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
    type AuthoritativeEnvironmentSnapshot,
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
} from '@black-tide/shared';

interface PlayerSession {
    id: string;
    name: string;
    socket: WebSocket;
    ship: ShipSimState;
    buoyancy: ShipBuoyancyState;
    combat: ShipCombatState;
    latestSteer: number;
    lastProcessedSeq: number;
    queuedInputs: InputPacket[];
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

    public addPlayer(socket: WebSocket, join: JoinPacket): PlayerSession {
        const id = `p-${this.nextPlayerNum++}`;
        const ship = createShipSimState(join.shipClass);

        const spawnAngle = ((this.nextPlayerNum - 2) * Math.PI) / 3
        ship.x = Math.cos(spawnAngle) * 45
        ship.z = Math.sin(spawnAngle) * 45
        ship.yaw = spawnAngle + Math.PI * 0.5

        const session: PlayerSession = {
            id,
            name: join.name,
            socket,
            ship,
            buoyancy: createShipBuoyancyState(),
            combat: createShipCombatState(id, join.shipClass),
            latestSteer: 0,
            lastProcessedSeq: 0,
            queuedInputs: [],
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
        const player = this.players.get(playerId)
        if (!player) return
        if (packet.seq <= player.lastProcessedSeq) return
        player.lastProcessedSeq = packet.seq
        player.latestSteer = packet.steer
        player.queuedInputs.push(packet)
    }

    private stepTick(): void {
        this.tick++

        for (const player of this.players.values()) {
            for (const pkt of player.queuedInputs) {
                if (pkt.sailDelta === 1 || pkt.sailDelta === -1) {
                    stepSailLevel(player.ship, pkt.sailDelta);
                }
                if (pkt.toggleAnchor) {
                    toggleAnchor(player.ship);
                }
                if (pkt.ammoType) {
                    player.combat.selectedAmmo = pkt.ammoType;
                }
                if (pkt.repair) {
                    triggerEmergencyRepair(player.ship, player.combat);
                }
                if (pkt.fireSide === -1 || pkt.fireSide === 1) {
                    fireBroadside(
                        player.ship,
                        player.combat,
                        pkt.fireSide,
                        player.buoyancy.roll,
                        player.buoyancy.y,
                        this.projectilePool
                    );
                }
            }
            player.queuedInputs.length = 0;
        }

        const targets: CombatTarget[] = []
        for (const p of this.players.values()) {
            targets.push({ ship: p.ship, combat: p.combat,y:p.buoyancy.y})
        }

        for (let s = 0; s < SUBSTEPS_PER_TICK; s++) {
            stepEnvironmentSimulation(this.env, this.wind, SIM_FIXED_DT)
            updateWaveDefinitions(this.waves, this.wind.angleRad, this.wind.strength, this.env.stormIntensity)

            for (const p of this.players.values()) {
                const spec = SHIP_SPECS[p.ship.shipClass];
                const sailRatio = p.combat.sailHp / spec.maxSailHp;
                stepShipPhysics(
                    p.ship,
                    { steer: p.combat.sunk ? 0 : p.latestSteer },
                    this.wind,
                    SIM_FIXED_DT,
                    p.combat.floodWaterKg,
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
            }

            for (let i = 0; i < targets.length; i++) {
                for (let j = i + 1; j < targets.length; j++) {
                    resolveShipRamming(targets[i], targets[j]);
                }
            }

            stepCombatSimulation(this.projectilePool, targets, SIM_FIXED_DT)
            stepFloatingChests(this.chests, SIM_FIXED_DT)
        }
        if (this.players.size > 0) {
            this.broadcastSnapshot()
        }
    }

    private broadcastSnapshot(): void {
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

        const payload = JSON.stringify({
            type: 'snapshot',
            tick: this.tick,
            serverTime: Date.now(),
            wind: this.wind,
            env: this.envSnapshot,
            ships,
            projectiles,
            chests,
        } satisfies ServerPacket);

        for (const p of this.players.values()) {
            if (p.socket.readyState === p.socket.OPEN) {
                p.socket.send(payload);
            }
        }
    }

    private send(socket: WebSocket, packet: ServerPacket): void {
        if (socket.readyState === socket.OPEN) {
            socket.send(JSON.stringify(packet));
        }
    }
}