import { RedisLeaderboard } from '../cache/RedisLeaderboard';
import { createDb } from '../db';
import { PostgresProfileStore, InMemoryProfileStore, type ProfileStore } from './ProfileStore';
import { PostgresUserStore } from './PostgresUserStore';
import { InMemoryUserStore, type UserStore } from './UserStore';

const db = process.env.DATABASE_URL ? createDb(process.env.DATABASE_URL) : null;

export const userStore: UserStore = db ? new PostgresUserStore(db) : new InMemoryUserStore();
export const profileStore: ProfileStore = db ? new PostgresProfileStore(db) : new InMemoryProfileStore();
export const leaderboard = new RedisLeaderboard(process.env.REDIS_URL);
