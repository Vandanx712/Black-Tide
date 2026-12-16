import { z } from 'zod';
import { hashPassword, signAuthToken, verifyPassword } from '../security/Auth';
import { userStore } from '..';
import type { Request, Response } from "express"


const AuthBodySchema = z.object({
    username: z.string().trim().min(3).max(20),
    password: z.string().min(6).max(128),
});


export const createUser = async (req: Request, res: Response) => {
    const parsed = AuthBodySchema.safeParse(req.body)
    if (!parsed.success) {
        return res.json({
            status: 400,
            message: "Invalid username or password"
        })
    }

    const existing = await userStore.findByUsername(parsed.data.username)
    if (existing) {
        return res.json({
            status: 400,
            message: "Username already exist"
        })
    }

    const hash = await hashPassword(parsed.data.password)
    const user = await userStore.createUser(parsed.data.username, hash)
    const token = await signAuthToken({ userId: user.id, username: user.username })
    return res.json({
        status: 200,
        token, user: { id: user.id, username: user.username }
    })
}


export const login = async (req: Request, res: Response) => {
    const parsed = AuthBodySchema.safeParse(req.body);
    if (!parsed.success) {
        return res.json({ status: 400, message: "Invalid creadentails" })
    }

    const user = await userStore.findByUsername(parsed.data.username);
    if (!user || !(await verifyPassword(user.passwordHash, parsed.data.password))) {
        return res.json({ status: 400, message: "Invalid username or password" })
    }

    const token = await signAuthToken({ userId: user.id, username: user.username });
    return res.json({ status: 200, token, user: { id: user.id, username: user.username } })
}