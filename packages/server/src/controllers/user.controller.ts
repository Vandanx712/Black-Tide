import { z } from 'zod';
import { hashPassword, signAuthToken, verifyPassword } from '../security/Auth';
import type { Request, Response } from "express"
import { leaderboard, profileStore, userStore } from '../store';
import type { AuthedRequest } from '../middleware/auth.middleware';
import { ShipClassSchema } from '@black-tide/shared';


const AuthBodySchema = z.object({
    username: z.string().trim().min(3).max(20),
    password: z.string().min(6).max(128),
});

const UpgradeBodySchema = z.object({
    category: z.enum(['hull', 'sails', 'cannons']),
});

const ShipBodySchema = z.object({
    shipClass: ShipClassSchema,
});


export const createUser = async (req: Request, res: Response) => {
    const parsed = AuthBodySchema.safeParse(req.body)
    if (!parsed.success) {
        return res.status(400).json({
            error: "Invalid username or password (min 3 / 6 chars)"
        })
    }

    const existing = await userStore.findByUsername(parsed.data.username)
    if (existing) {
        return res.status(409).json({
            error: "Username already exists"
        })
    }

    const hash = await hashPassword(parsed.data.password)
    const user = await userStore.createUser(parsed.data.username, hash)
    const token = await signAuthToken({ userId: user.id, username: user.username })
    return res.status(201).json({
        token, user: { id: user.id, username: user.username }
    })
}

export const login = async (req: Request, res: Response) => {
    const parsed = AuthBodySchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({ error: "Invalid credentials" })
    }

    const user = await userStore.findByUsername(parsed.data.username);
    if (!user || !(await verifyPassword(user.passwordHash, parsed.data.password))) {
        return res.status(401).json({ error: "Invalid username or password" })
    }

    const token = await signAuthToken({ userId: user.id, username: user.username });
    return res.status(200).json({ token, user: { id: user.id, username: user.username } })
}

export const getMyProfile = async (req: AuthedRequest, res: Response) => {
    const profile = await profileStore.getByUserId(req.user!.userId);
    if (!profile) return res.status(404).json({ error: 'Profile not found' });
    return res.json({ profile });
};

export const upgradeShipPart = async (req: AuthedRequest, res: Response) => {
    const parsed = UpgradeBodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid upgrade category' });

    const result = await profileStore.buyUpgrade(req.user!.userId, parsed.data.category);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json({ profile: result.profile });
};

export const selectOrBuyShip = async (req: AuthedRequest, res: Response) => {
    const parsed = ShipBodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid ship class' });

    const result = await profileStore.buyOrSelectShip(req.user!.userId, parsed.data.shipClass);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json({ profile: result.profile });
};

export const getLeaderboard = async (_req: AuthedRequest, res: Response) => {
    const top = await leaderboard.getTopCaptains(10);
    return res.json({ top });
};              