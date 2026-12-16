import {
    type AmmoType,
    type Broadside,
    type ClientPacket,
    type JoinPacket,
    type ServerPacket,
    type ShipClassId,
    encodePacket,
    decodePacket
} from '@black-tide/shared';

export type SnapshotPacket = Extract<ServerPacket, { type: 'snapshot' }>;

export interface QueuedDiscreteActions {
    sailDelta?: -1 | 0 | 1;
    toggleAnchor?: boolean;
    fireSide?: Broadside;
    ammoType?: AmmoType;
    repair?: boolean;
}

export interface PendingInput {
    seq: number;
    steer: number;
    sailDelta?: -1 | 0 | 1;
    toggleAnchor?: boolean;
}

export class NetworkClient {
    private ws: WebSocket | null = null;
    private seq = 0;
    private latestSteer = 0;

    public connected = false;
    public playerId: string | null = null;
    public worldSeed: number | null = null;
    public latestSnapshot: SnapshotPacket | null = null;

    public fakeLagEnabled = false;
    public fakeOneWayMs = 75;     // 75ms out + 75ms back = 150ms RTT!                                                                                                       
    public fakePacketLoss = 0.05; // 5% packet drop         
    public pendingInputs: PendingInput[] = [];
    public pendingCount = 0;

    public connect(url: string, name: string, shipClass: ShipClassId): void {
        if (this.ws) this.ws.close()

        const ws = new WebSocket(url)
        ws.binaryType = "arraybuffer"
        this.ws = ws

        ws.addEventListener('open', () => {
            this.connected = true
            const join: JoinPacket = { type: "join", name, shipClass }
            ws.send(encodePacket(join))
        })

        ws.addEventListener('message', (ev) => {
            try {
                const pkt = (ev.data instanceof ArrayBuffer ? decodePacket(ev.data):JSON.parse(String(ev.data))) as ServerPacket
                if (pkt.type === "welcome") {
                    this.playerId = pkt.playerId
                    this.worldSeed = pkt.worldSeed
                    console.log(`[Net] Joined as ${pkt.playerId} (seed ${pkt.worldSeed})`);
                } else if (pkt.type === 'snapshot') {
                    if (!this.fakeLagEnabled) {
                        this.latestSnapshot = pkt;
                    } else if (Math.random() >= this.fakePacketLoss) {
                        const delay = Math.max(0, this.fakeOneWayMs + (Math.random() - 0.5) * 20);
                        setTimeout(() => { this.latestSnapshot = pkt; }, delay);
                    }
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

    public pushFrameInput(steer: number, actions: QueuedDiscreteActions): void {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.playerId) return;
        this.latestSteer = steer;
        this.seq += 1;

        this.pendingInputs.push({
            seq: this.seq,
            steer,
            sailDelta: actions.sailDelta,
            toggleAnchor: actions.toggleAnchor,
        });
        if (this.pendingInputs.length > 180) this.pendingInputs.shift();
        this.pendingCount = this.pendingInputs.length;

        const pkt: ClientPacket = {
            type: 'input',
            seq: this.seq,
            steer,
            ...actions,
        };
        this.sendRaw(encodePacket(pkt));
    }

    public acknowledgeSeq(lastProcessedSeq: number): void {
        if (this.pendingInputs.length === 0) return;
        this.pendingInputs = this.pendingInputs.filter((p) => p.seq > lastProcessedSeq);
        this.pendingCount = this.pendingInputs.length;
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
        this.sendRaw(encodePacket(pkt))
    }

    private sendRaw(bytes: Uint8Array<ArrayBuffer>): void {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        if (!this.fakeLagEnabled) {
            this.ws.send(bytes);
            return;
        }
        if (Math.random() < this.fakePacketLoss) return; // simulated dropped packet!                                                                                          
        const delay = Math.max(0, this.fakeOneWayMs + (Math.random() - 0.5) * 20);
        setTimeout(() => {
            if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(bytes);
        }, delay);
    }

    public dispose(): void {
        this.ws?.close();
        this.ws = null;
    }

}