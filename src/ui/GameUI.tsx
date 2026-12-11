import { gameBus } from '../engine/EventBus';
import { useGameStore } from '../store/useGameStore';
import { WindCompass } from './WindCompass';
import { TacticalMinimap } from './TacticalMinimap';
import { DrydockModal } from './DrydockModel';

export function GameUI() {
    const s = useGameStore((st) => st.snapshot);
    const drydockOpen = useGameStore((st) => st.drydockOpen);

    if (!s) return null;

    const hullPct = Math.round((s.hullHp / s.maxHullHp) * 100);
    const sailPct = Math.round((s.sailHp / s.maxSailHp) * 100);

    return (
        <div className="pointer-events-none fixed inset-0 z-10 select-none text-slate-100">
            {/* Top-Left: Gold & Cargo */}
            <div className="absolute left-4 top-14 rounded-xl border border-amber-500/30 bg-slate-950/75 px-4 py-2.5 text-xs backdrop-blur-md">
                <div className="text-sm font-bold text-amber-300">Banked: {s.bankedGold.toLocaleString()}g</div>
                <div className="text-slate-300">
                    Deck Chests: {s.carriedChests}/{s.maxCargo} (+{s.carriedGold}g at risk)
                </div>
                <div className="mt-0.5 text-[11px] text-sky-300">
                    {s.weather} • Depth {s.waterDepth.toFixed(1)}m
                </div>
            </div>

            {/* Top-Center: Wind Compass & Port Banner */}
            <div className="absolute left-1/2 top-3 flex -translate-x-1/2 flex-col items-center gap-2">
                <WindCompass
                    shipYaw={s.shipYaw}
                    windAngleRad={s.windAngleRad}
                    pointOfSailFactor={s.pointOfSailFactor}
                />
                {s.nearPortName && (
                    <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-teal-400/50 bg-teal-950/85 px-4 py-1 text-xs font-semibold             
              text-teal-200">
                        <span>⚓ {s.nearPortName} — Press [F] Bank/Repair</span>
                        {!drydockOpen && (
                            <button
                                onClick={() => gameBus.emit('ui:toggleDrydock', true)}
                                className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
                            >
                                Drydock [B]
                            </button>
                        )}
                    </div>
                )}
                <div className="rounded bg-slate-950/65 px-3 py-0.5 text-[11px] text-slate-300">
                    {s.statusMessage}
                </div>
            </div>

            {/* Bottom-Left: Tactical Minimap */}
            <div className="absolute bottom-4 left-4">
                <TacticalMinimap snapshot={s} />
            </div>

            {/* Bottom-Center: Ship Helm & Broadside HUD */}
            <div className="pointer-events-auto absolute bottom-4 left-1/2 flex -translate-x-1/2 flex-col gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/80 px-5   
          py-3 backdrop-blur-md">
                <div className="flex items-center gap-4 text-xs">
                    <div className="w-36">
                        <div className="mb-1 flex justify-between">
                            <span className="font-semibold text-emerald-300">Hull</span>
                            <span>{Math.ceil(s.hullHp)}/{s.maxHullHp}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded bg-slate-800">
                            <div className="h-full bg-emerald-500 transition-all" style={{ width: `${hullPct}%` }} />
                        </div>
                    </div>

                    <div className="w-32">
                        <div className="mb-1 flex justify-between">
                            <span className="font-semibold text-amber-200">Sails</span>
                            <span>{sailPct}%</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded bg-slate-800">
                            <div className="h-full bg-amber-300 transition-all" style={{ width: `${sailPct}%` }} />
                        </div>
                    </div>

                    <div className="text-right">
                        <div className="font-bold text-sky-300">{s.speedMs.toFixed(1)} m/s</div>
                        <div className="text-[11px] text-slate-400">
                            Sails {Math.round(s.sailLevel * 100)}% {s.anchorDropped ? '• ⚓ ANCHOR' : ''}
                        </div>
                    </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-slate-800 pt-2 text-[11px]">
                    <div className="flex gap-1.5">
                        {(['roundshot', 'chainshot', 'grapeshot'] as const).map((ammo, idx) => (
                            <button
                                key={ammo}
                                onClick={() => gameBus.emit('ui:setAmmo', ammo)}
                                className={`rounded px-2 py-0.5 font-semibold capitalize ${s.selectedAmmo === ammo ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                                    }`}
                            >
                                [{idx + 1}] {ammo}
                            </button>
                        ))}
                    </div>

                    <div className="flex items-center gap-2">
                        {s.floodKg > 50 && (
                            <span className="animate-pulse font-bold text-rose-400">💧 LEAK [R]</span>
                        )}
                        <span className="text-slate-300">Timber: {s.timber}</span>
                        <button
                            onClick={() => gameBus.emit('ui:toggleCamera', undefined)}
                            className="rounded bg-slate-800 px-2 py-0.5 font-semibold hover:bg-slate-700"
                        >
                            [C] {s.cameraPreset}
                        </button>
                    </div>
                </div>
            </div>

            <DrydockModal />
        </div>
    );
}      