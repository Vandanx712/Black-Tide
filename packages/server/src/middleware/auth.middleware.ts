import type { NextFunction, Request, Response } from 'express'
import { verifyAuthToken, type AuthClaims } from '../security/Auth'


export interface AuthedRequest extends Request {
    user?: AuthClaims
}


export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const header = req.headers.authorization
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null

    if (!token) {
        return res.status(401).json({ error: "Missing Bearer token" })
    }

    const claims = await verifyAuthToken(token)
    if (!claims) {
        return res.status(401).json({ error: 'Invalid or expired token' })
    }
    req.user = claims
    next()
}