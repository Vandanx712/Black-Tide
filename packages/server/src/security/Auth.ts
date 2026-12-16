import argon2 from 'argon2'
import { SignJWT, jwtVerify } from 'jose'


const JWT_SECRET = new TextEncoder().encode(
    process.env.JWT_SECRET ?? "dev-black-tide-secrect-change-in-prod-32chars"
)

export interface AuthClaims {
    userId: string;
    username: string;
}

export async function hashPassword(plain: string): Promise<string> {
    return argon2.hash(plain, { type: argon2.argon2id });
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
    try {
        return await argon2.verify(hash, plain);
    } catch {
        return false;
    }
}

export async function signAuthToken(claims: AuthClaims): Promise<string> {
    return new SignJWT({ username: claims.username })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(claims.userId)
        .setIssuedAt()
        .setExpirationTime('7d')
        .sign(JWT_SECRET);
}

export async function verifyAuthToken(token: string): Promise<AuthClaims | null> {
    try {
        const { payload } = await jwtVerify(token, JWT_SECRET);
        if (typeof payload.sub !== 'string' || typeof payload.username !== 'string') {
            return null;
        }
        return { userId: payload.sub, username: payload.username };
    } catch {
        return null;
    }
}           