import Redis from "ioredis";


const KEY = 'blacktide:leaderboard:infamy'

export class RedisLeaderboard {
    private readonly redis: Redis | null

    constructor(redisUrl?: string) {
        this.redis = redisUrl ? new Redis(redisUrl) : null
    }

    public async addInfamy(username: string, delta: number): Promise<void> {
        if (!this.redis) return
        await this.redis.zincrby(KEY, delta, username)
    }

    public async getTopCaptains(limit = 10): Promise<Array<{ username: string; infamy: number }>> {
        if (!this.redis) return [];
        const raw = await this.redis.zrevrange(KEY, 0, limit - 1, 'WITHSCORES');
        const out: Array<{ username: string; infamy: number }> = [];
        for (let i = 0; i < raw.length; i += 2) {
            out.push({ username: raw[i], infamy: Number(raw[i + 1]) });
        }
        return out;
    }
}