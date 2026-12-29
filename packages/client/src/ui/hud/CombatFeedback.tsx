import { useEffect, useState } from 'react';

export interface KillFeedItem {
    id: number;
    actorName: string;
    targetName: string;
    cause: 'broadside' | 'ramming' | 'sea';
    expiresAt: number;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let nextId = 1;
let feed: KillFeedItem[] = [];
let hitmarkerUntil = 0;
let damageFlashUntil = 0;

function emit(): void {
    listeners.forEach((fn) => fn());
}

export function pushKillFeed(actorName: string, targetName: string, cause: 'broadside' | 'ramming' | 'sea'): void {
    feed = [{ id: nextId++, actorName, targetName, cause, expiresAt: Date.now() + 7000 }, ...feed].slice(0, 5);
    emit();
}

export function triggerHitmarker(): void {
    hitmarkerUntil = Date.now() + 190;
    emit();
}

export function triggerDamageFlash(): void {
    damageFlashUntil = Date.now() + 260;
    emit();
}

export function CombatFeedback() {
    const [, bump] = useState(0);

    useEffect(() => {
        const onChange = () => bump((n) => n + 1);
        listeners.add(onChange);
        const id = window.setInterval(() => {
            const now = Date.now();
            const prevLen = feed.length;
            feed = feed.filter((item) => item.expiresAt > now);
            if (feed.length !== prevLen || hitmarkerUntil > now - 100 || damageFlashUntil > now - 100) {
                bump((n) => n + 1);
            }
        }, 120);
        return () => {
            listeners.delete(onChange);
            window.clearInterval(id);
        };
    }, []);

    const now = Date.now();
    const showHit = hitmarkerUntil > now;
    const showDmg = damageFlashUntil > now;

    return (
        <>
            {/* Screen-edge crimson damage pulse */}
            {showDmg && (
                <div
                    className="pointer-events-none fixed inset-0 z-10"
                    style={{
                        background:
                            'radial-gradient(circle at center, transparent 58%, rgba(185, 28, 28, 0.42) 100%)',
                    }}
                />
            )}

            {/* Center crisp crosshair hitmarker */}
            {showHit && (
                <div className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 font-pirate text-2xl font-bold text-[#F4D58D]                  
            drop-shadow-[0_0_6px_rgba(0,0,0,0.9)]">
                    ✕
                </div>
            )}

            {/* Compact Kill Feed (top-right, below cargo manifest) */}
            {feed.length > 0 && (
                <div className="pointer-events-none fixed right-3 top-36 z-10 flex flex-col items-end gap-1">
                    {feed.map((item) => (
                        <div
                            key={item.id}
                            className="bt-wood-oak px-2.5 py-1 text-[10px] font-bold tracking-wide text-[var(--bt-parchment)] shadow-md"
                        >
                            <span className="text-[var(--bt-gold-bright)]">{item.actorName}</span>{' '}
                            <span className="text-[#F09A8A]">
                                {item.cause === 'ramming' ? 'rammed' : item.cause === 'sea' ? 'claimed' : 'sank'}
                            </span>{' '}
                            <span>{item.targetName}</span>
                        </div>
                    ))}
                </div>
            )}
        </>
    );
}