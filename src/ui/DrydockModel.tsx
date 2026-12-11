import { gameBus, type UpgradeCategory } from '../engine/EventBus';
import { SHIP_SPECS, type ShipClassId } from '../sim/constants/ShipSpecs';
import { SHIP_PRICES, UPGRADE_TIERS, useGameStore } from '../store/useGameStore';

export function DrydockModal() {
    const drydockOpen = useGameStore((s) => s.drydockOpen);
    const profile = useGameStore((s) => s.profile);
    const snapshot = useGameStore((s) => s.snapshot);

    if (!drydockOpen) return null;

    const shipIds: ShipClassId[] = ['sloop', 'brigantine', 'galleon'];
    const categories: UpgradeCategory[] = ['hull', 'sails', 'cannons'];

    return (
        <div className="pointer-events-auto fixed right-5 top-1/2 z-30 w-96 -translate-y-1/2 rounded-2xl border border-amber-500/40 bg-slate-950/90 p-5 text-slate-100      
        shadow-2xl backdrop-blur-lg">
            <div className="mb-3 flex items-center justify-between border-b border-slate-800 pb-2">
                <div>
                    <h2 className="text-lg font-bold text-amber-300">⚓ Port Drydock</h2>
                    <p className="text-xs text-slate-400">Banked Gold: {profile.bankedGold.toLocaleString()}g</p>
                </div>
                <button
                    onClick={() => gameBus.emit('ui:toggleDrydock', false)}
                    className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-semibold hover:bg-slate-700"
                >
                    Set Sail [B]
                </button>
            </div>

            {snapshot?.nearPortName && (
                <button
                    onClick={() => gameBus.emit('ui:repairInPort', undefined)}
                    className="mb-4 w-full rounded-lg bg-emerald-600/90 py-1.5 text-xs font-semibold hover:bg-emerald-500"
                >
                    Repair Hull, Sails & Refill Timber (Free in Port)
                </button>
            )}

            <div className="mb-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Ships</h3>
                <div className="grid grid-cols-3 gap-2">
                    {shipIds.map((id) => {
                        const owned = profile.unlockedShips.includes(id);
                        const active = profile.shipClass === id;
                        const price = SHIP_PRICES[id];
                        const canAfford = profile.bankedGold >= price;
                        return (
                            <button
                                key={id}
                                disabled={!owned && !canAfford}
                                onClick={() => gameBus.emit('ui:selectShip', id)}
                                className={`rounded-lg border p-2 text-left text-xs transition ${active
                                        ? 'border-amber-400 bg-amber-500/20'
                                        : 'border-slate-700 bg-slate-900 hover:border-slate-500 disabled:opacity-40'
                                    }`}
                            >
                                <div className="font-bold">{SHIP_SPECS[id].name}</div>
                                <div className="text-[11px] text-amber-300">
                                    {active ? 'Equipped' : owned ? 'Owned' : `${price}g`}
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Ship Upgrades</h3>
                <div className="space-y-2">
                    {categories.map((cat) => {
                        const tier = profile.upgrades[cat];
                        const current = UPGRADE_TIERS[cat][tier];
                        const next = UPGRADE_TIERS[cat][tier + 1];
                        const canBuy = Boolean(next && profile.bankedGold >= next.cost);

                        return (
                            <div key={cat} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs">
                                <div>
                                    <div className="font-semibold capitalize">{cat}: {current.name}</div>
                                    <div className="text-[11px] text-slate-400">{next ? `Next: ${next.name} (${next.bonus})` : 'Max Tier'}</div>
                                </div>
                                {next ? (
                                    <button
                                        disabled={!canBuy}
                                        onClick={() => gameBus.emit('ui:buyUpgrade', cat)}
                                        className="rounded bg-amber-500 px-2.5 py-1 font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-35"
                                    >
                                        {next.cost}g
                                    </button>
                                ) : (
                                    <span className="text-[11px] font-semibold text-emerald-400">MAX</span>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}                                                 