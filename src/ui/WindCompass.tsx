

interface WindCompassProps {
    shipYaw: number;
    windAngleRad: number;
    pointOfSailFactor: number;
}

export function WindCompass({ shipYaw, windAngleRad, pointOfSailFactor }: WindCompassProps) {
    const shipDeg = -(shipYaw * 180) / Math.PI;
    const windDeg = -(windAngleRad * 180) / Math.PI;
    const effPct = Math.round(pointOfSailFactor * 100);
    const effColor =
        effPct < 55 ? 'text-rose-400' : effPct > 105 ? 'text-emerald-300' : 'text-amber-300';

    return (
        <div className="flex flex-col items-center gap-1 rounded-xl border border-amber-500/30 bg-slate-950/75 px-4 py-2 backdrop-blur-md">
            <div className="relative h-16 w-16">
                <svg viewBox="0 0 100 100" className="h-full w-full">
                    <circle cx="50" cy="50" r="46" fill="none" stroke="#334155" strokeWidth="2" />
                    <text x="50" y="13" textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="bold">N</text>
                    <text x="89" y="53" textAnchor="middle" fill="#64748b" fontSize="9">E</text>
                    <text x="50" y="94" textAnchor="middle" fill="#64748b" fontSize="9">S</text>
                    <text x="11" y="53" textAnchor="middle" fill="#64748b" fontSize="9">W</text>

                    {/* Cyan Wind Travel Arrow */}
                    <g transform={`rotate(${windDeg} 50 50)`}>
                        <line x1="50" y1="80" x2="50" y2="20" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
                        <polygon points="50,14 43,26 57,26" fill="#38bdf8" />
                    </g>

                    {/* Gold Ship Bow Pointer */}
                    <g transform={`rotate(${shipDeg} 50 50)`}>
                        <polygon points="50,24 41,68 50,60 59,68" fill="#fbbf24" stroke="#0f172a" strokeWidth="2" />
                    </g>
                </svg>
            </div>
            <div className={`text-[11px] font-semibold tracking-wide ${effColor}`}>
                Wind Eff: {effPct}%
            </div>
        </div>
    );
}