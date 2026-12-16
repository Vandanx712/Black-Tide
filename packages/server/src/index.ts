import http from 'node:http';
import { GameRoom } from './GameRoom';
import { attachWebSocketGateway } from './ws/wsGateway';
import cors from "cors"
import express from "express"
import indexRouter from './routers';
import 'dotenv/config'
import { createDb } from './db';
import { InMemoryUserStore } from './store/UserStore';
import { PostgresUserStore } from './store/PostgresUserStore';
import { RedisLeaderboard } from './cache/RedisLeaderboard';

const PORT = Number(process.env.PORT ?? 3001);

const db = process.env.DATABASE_URL ? createDb(process.env.DATABASE_URL) : null
export const userStore = db ? new PostgresUserStore(db) : new InMemoryUserStore();
export const profileStore = db ? new ProfileStore(db) : null;
export const leaderboard = new RedisLeaderboard(process.env.REDIS_URL);
const room = new GameRoom();
room.start();

const app = express()
app.use(cors({ origin: process.env.GAME_CLIENT || "http://localhost:5173" }))
app.use(express.json({ limit: "8kb" }))
app.use("/api/v1", indexRouter)

const httpServer = http.createServer(app);
attachWebSocketGateway(httpServer, room);

httpServer.listen(PORT, () => {
    console.log(`[Black Tide Server] Express + 20Hz WS listening on http://localhost:${PORT}`);
});