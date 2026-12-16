export interface UserRecord {
    id: string;
    username: string;
    passwordHash: string;
}

export interface UserStore {
    findByUsername(username: string): Promise<UserRecord | null>;
    createUser(username: string, passwordHash: string): Promise<UserRecord>;
}

export class InMemoryUserStore implements UserStore {
    private readonly byKey = new Map<string, UserRecord>();
    private nextId = 1;

    public async findByUsername(username: string): Promise<UserRecord | null> {
        return this.byKey.get(username.toLowerCase()) ?? null;
    }

    public async createUser(username: string, passwordHash: string): Promise<UserRecord> {
        const key = username.toLowerCase();
        if (this.byKey.has(key)) throw new Error('USERNAME_TAKEN');
        const record: UserRecord = {
            id: `u-${this.nextId++}`,
            username,
            passwordHash,
        };
        this.byKey.set(key, record);
        return record;
    }
}