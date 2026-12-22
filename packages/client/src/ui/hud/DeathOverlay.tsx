import { BrassRivetsOverlay } from '../components/NauticalArt';

interface DeathOverlayProps {
    lifeState: 'sinking' | 'dead';
    respawnSec: number;
    sunkBy: string | null;
    totalRespawnSec?: number; // match server GameRoom respawnTimerSec (6s)
}

export function DeathOverlay({
    lifeState,
    respawnSec,
    sunkBy,
    totalRespawnSec = 6,
}: DeathOverlayProps) {
    const clampedSec = Math.max(0, respawnSec);
    const progress = Math.max(0, Math.min(1, clampedSec / Math.max(1, totalRespawnSec)));
    // Smooth fade-to-dark during the final 0.8s to mask the port teleport
    const fadeAlpha = clampedSec > 0 && clampedSec < 0.8 ? 1 - clampedSec / 0.8 : 0;

    return (
        <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none">
            {/* 1. Deep sea / crimson radial vignette */}
            <div
                className="absolute inset-0 transition-opacity duration-700"
                style={{
                    background:
                        'radial-gradient(circle at center, rgba(10,16,24,0.08) 38%, rgba(65,14,14,0.52) 78%, rgba(6,10,16,0.88) 100%)',
                }}
            />

            {/* 2. Subtle cinematic letterbox bars */}
            <div className="absolute inset-x-0 top-0 h-[10vh] bg-gradient-to-b from-black/85 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 h-[12vh] bg-gradient-to-t from-black/90 to-transparent" />

            {/* 3. Center carved-oak plaque */}
            <div className="absolute left-1/2 top-1/2 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2">
                <div className="bt-wood-oak bt-plank-carved relative px-8 py-6 text-center shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
                    <BrassRivetsOverlay />

                    <p className="font-pirate text-[11px] uppercase tracking-[0.3em] text-[#F0A092]">
                        {lifeState === 'sinking' ? 'Abandon Ship' : 'Lost Beneath the Waves'}
                    </p>

                    {sunkBy && (
                        <p className="mt-3 text-[10px] uppercase tracking-[0.2em] text-[var(--bt-text-secondary)]">
                            Press <span className="font-bold text-[var(--bt-parchment)]">[Tab]</span> to toggle camera on {sunkBy}
                        </p>
                    )}

                    <h2 className="font-pirate mt-1.5 text-3xl font-extrabold tracking-widest text-[var(--bt-parchment)]">
                        {sunkBy ? `Sunk by ${sunkBy}` : 'All Hands Lost'}
                    </h2>

                    {/* Smooth brass progress bar (GPU scaleX, no layout thrash) */}
                    <div className="bt-gauge-track mt-5 h-2 w-full">
                        <div
                            className="bt-gauge-fill bg-[var(--bt-gold-bright)] transition-transform duration-150 ease-linear"
                            style={{ transform: `scaleX(${progress})` }}
                        />
                    </div>

                    <p className="mt-2.5 text-xs font-medium tracking-wide text-[var(--bt-gold-bright)] tabular-nums">
                        Recommissioning at Safe Harbor in {Math.max(1, Math.ceil(clampedSec))}s
                    </p>
                </div>
            </div>

            {/* 4. Pre-respawn blackout veil to hide camera cut */}
            {fadeAlpha > 0 && (
                <div
                    className="absolute inset-0 bg-[#050910]"
                    style={{ opacity: fadeAlpha }}
                />
            )}
        </div>
    );
}        