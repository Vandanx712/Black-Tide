import type http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { ClientPacketSchema, decodePacket, encodePacket, type ServerPacket } from '@black-tide/shared';
import type { GameRoom } from '../GameRoom';
import { verifyAuthToken } from '../security/Auth';
import { TokenBucket } from '../security/RateLimiter';
import { profileStore } from '../store';

function sendError(ws: WebSocket, message: string): void {
    if (ws.readyState === ws.OPEN) {
        const err: ServerPacket = { type: 'error', message };
        ws.send(encodePacket(err));
    }
}

export function attachWebSocketGateway(server: http.Server, room: GameRoom): WebSocketServer {
    const wss = new WebSocketServer({ server, maxPayload: 4096 });

    wss.on('connection', (ws) => {
        let playerId: string | null = null;
        let joining = false;
        const limiter = new TokenBucket(120, 85);
        let invalidCount = 0;

        const recordInvalid = (reason: string) => {
            invalidCount += 1;
            sendError(ws, reason);
            if (invalidCount >= 10) ws.close(1008, 'Too many invalid packets');
        };

        ws.on('message', async (raw, isBinary) => {
            if (!limiter.consume(1)) {
                if (limiter.shouldKick()) ws.close(1008, 'Rate limit exceeded');
                return;
            }

            let parsedPayload: unknown;
            try {
                parsedPayload = isBinary ? decodePacket(raw as Uint8Array) : JSON.parse(raw.toString());
            } catch {
                recordInvalid('Malformed packet');
                return;
            }

            const result = ClientPacketSchema.safeParse(parsedPayload);
            if (!result.success) {
                recordInvalid('Invalid packet schema');
                return;
            }

            const packet = result.data;
            if (packet.type === 'join') {
                if (playerId || joining) {
                    sendError(ws, 'Already joined');
                    return;
                }
                joining = true;
                try {
                    let authUserId: string | undefined;
                    if (packet.token) {
                        const claims = await verifyAuthToken(packet.token);
                        if (!claims) {
                            sendError(ws, 'Invalid auth token');
                            ws.close(1008, 'Invalid auth token');
                            return;
                        }
                        packet.name = claims.username;
                        authUserId = claims.userId;
                        const savedProfile = await profileStore.getByUserId(claims.userId);
                        if (savedProfile) {
                            packet.shipClass = savedProfile.shipClass;
                        }
                    }
                    const session = room.addPlayer(ws, packet, authUserId);
                    playerId = session.id;
                    console.log(`[Server] ${session.name} (${session.id}) joined on ${packet.shipClass}`);
                } finally {
                    joining = false;
                }
                return;
            }

            if (!playerId) {
                sendError(ws, 'Must send join packet first');
                return;
            }
            room.queueInput(playerId, packet);
        });

        ws.on('close', () => {
            if (playerId) {
                console.log(`[Server] ${playerId} disconnected`);
                room.removePlayer(playerId);
            }
        });
    });

    return wss;
}                   