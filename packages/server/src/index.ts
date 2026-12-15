import { WebSocketServer, type WebSocket } from "ws";
import { ClientPacketSchema, type ServerPacket } from "@black-tide/shared";
import { GameRoom } from "./GameRoom";

const PORT = Number(process.env.PORT ?? 3001)
const wss = new WebSocketServer({ port: PORT })
const room = new GameRoom()
room.start()

function sendError(ws: WebSocket, message: string): void {
    if (ws.readyState === ws.OPEN) {
        const err: ServerPacket = { type: "error", message }
        ws.send(JSON.stringify(err))
    }
}

wss.on("connection", (ws) => {
    let playerId: string | null = null

    ws.on("message", (raw) => {
        let parsedJson: unknown
        try {
            parsedJson = JSON.parse(raw.toString());
        } catch (error) {
            sendError(ws, 'Invalid JSON packet');
            return;
        }

        const result = ClientPacketSchema.safeParse(parsedJson);
        if (!result.success) {
            sendError(ws, 'Invalid packet schema');
            return;
        }

        const packet = result.data;
        if (packet.type === 'join') {
            if (playerId) {
                sendError(ws, 'Already joined');
                return;
            }
            const session = room.addPlayer(ws, packet);
            playerId = session.id;
            console.log(`[Server] ${session.name} (${session.id}) joined on ${packet.shipClass}`);
            return;
        }

        if (!playerId) {
            sendError(ws, 'Must send join packet first');
            return;
        }
        room.queueInput(playerId, packet);
    })


    ws.on("close", () => {
        if (playerId) {
            console.log(`[Server] ${playerId} disconnected`);
            room.removePlayer(playerId);
        }
    })
})

console.log(`[Black Tide Server] Authoritative 20Hz ws listening on ws://localhost:${PORT}`);