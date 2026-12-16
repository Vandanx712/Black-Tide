import { eq } from 'drizzle-orm';
import type { AppDb } from '../db';
import { captainProfiles, users } from '../db/schema';
import type { UserRecord, UserStore } from './UserStore';

export class PostgresUserStore implements UserStore {
    private readonly db : AppDb
    constructor(db: AppDb) {
        this.db = db
    }

    public async findByUsername(username: string): Promise<UserRecord | null> {
        const [row] = await this.db
            .select()
            .from(users)
            .where(eq(users.username, username))
            .limit(1);
        if (!row) return null;
        return { id: row.id, username: row.username, passwordHash: row.password };
    }

    public async createUser(username: string, passwordHash: string): Promise<UserRecord> {
        return this.db.transaction(async (tx) => {
            const [user] = await tx
                .insert(users)
                .values({ username, password: passwordHash })
                .returning();
            await tx.insert(captainProfiles).values({ userId: user.id });
            return { id: user.id, username: user.username, passwordHash: user.password };
        });
    }
}                                 