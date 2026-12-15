import type {
    AmmoType,
    Broadside,
    ClientPacket,
    JoinPacket,
    ServerPacket,
    ShipClassId,
} from '@black-tide/shared';

export type SnapshotPacket = Extract<ServerPacket, { type: 'snapshot' }>;

export interface QueuedDiscreteActions {
    sailDelta?: -1 | 0 | 1;
    toggleAnchor?: boolean;
    fireSide?: Broadside;
    ammoType?: AmmoType;
    repair?: boolean;
}

export class NetworkClient {
    private ws: WebSocket | null = null;
    private seq = 0;
    private latestSteer = 0;
    private steerTimer = 0;

    public connected = false;
    public playerId: string | null = null;
    public worldSeed: number | null = null;
    public latestSnapshot: SnapshotPacket | null = null;

    public connect(url: string, name: string, shipClass: ShipClassId): void {
        if (this.ws) this.ws.close()

        const ws = new WebSocket(url)
        this.ws = ws

        ws.addEventListener('open', () => {
            this.connected = true
            const join: JoinPacket = { type: "join", name, shipClass }
            ws.send(JSON.stringify(join))
        })

        ws.addEventListener('message', (ev) => {
            try {
                const pkt = JSON.parse(String(ev.data)) as ServerPacket
                if (pkt.type === "welcome") {
                    this.playerId = pkt.playerId
                    this.worldSeed = pkt.worldSeed
                    console.log(`[Net] Joined as ${pkt.playerId} (seed ${pkt.worldSeed})`);
                } else if (pkt.type === 'snapshot') {
                    this.latestSnapshot = pkt;
                } else if (pkt.type === 'error') {
                    console.warn('[Net] Server error:', pkt.message);
                }
            } catch (error) {
                console.warn('[Net] Failed to parse server message', error);
            }
        })
        ws.addEventListener("close", () => {
            this.connected = false
            this.playerId = null
            console.log('[Net] Disconnected from server');
        })
    }

    public tickSteering(steer: number, dt: number): void {
        this.latestSteer = steer;
        this.steerTimer += dt;
        if (this.steerTimer >= 0.05) {
            this.steerTimer = 0;
            this.sendInput({});
        }
    }

    public sendInput(actions: QueuedDiscreteActions): void {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerId) return;

        this.seq += 1;
        const pkt: ClientPacket = {
            type: 'input',
            seq: this.seq,
            steer: this.latestSteer,
            ...actions,
        };
        this.ws.send(JSON.stringify(pkt));
    }

    public dispose(): void {
        this.ws?.close();
        this.ws = null;
    }

}