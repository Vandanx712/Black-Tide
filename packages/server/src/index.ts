import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { GameRoom } from './GameRoom';
import indexRouter from './routers';
import { attachWebSocketGateway } from './ws/wsGateway';

const PORT = Number(process.env.PORT ?? 3001);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../../client/dist');

const room = new GameRoom();
room.start();

const app = express();
app.use(cors({ origin: process.env.GAME_CLIENT || true }));
app.use(express.json({ limit: '8kb' }));
app.use('/api/v1', indexRouter);

if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
        res.sendFile(path.join(clientDistDir, 'index.html'));
    });
}

const httpServer = http.createServer(app);
attachWebSocketGateway(httpServer, room);

httpServer.listen(PORT, () => {
    console.log(`[Black Tide Server] Express + 20Hz WS listening on http://localhost:${PORT}`);
});