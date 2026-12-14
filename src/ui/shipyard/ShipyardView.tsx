import { gameBus, type UpgradeCategory } from '../../engine/EventBus';
import { SHIP_SPECS, type ShipClassId, type ShipSpec } from '../../sim/constants/ShipSpecs';
import { SHIP_CARGO_CAPACITY } from '../../sim/entities/LootSystem';
import {
  getShipLevel,
  SHIP_PRICES,
  UPGRADE_TIERS,
  useGameStore,
} from '../../store/useGameStore';
import {
  BrassRivetsOverlay,
  DoubloonIconSvg,
  RopeHangerSvg,
  ShipSilhouetteSvg,
  WaxSealSvg,
} from '../components/NauticalArt';

/**
 * Computes true steady-state beam-reach top speed directly from ShipPhysics quadratic drag.
 */
function computeTopSpeedMs(spec: ShipSpec): number {
  const a = 0.012 * spec.forwardDrag;
  const b = 0.15 * spec.forwardDrag;
  const c = -(spec.maxSailForce / spec.baseMassKg);
  const disc = Math.sqrt(Math.max(0, b * b - 4 * a * c));
  return (-b + disc) / (2 * a);
}

export function ShipyardView() {
  const screen = useGameStore((s) => s.screen);
  const drydockOpen = useGameStore((s) => s.drydockOpen);
  const profile = useGameStore((s) => s.profile);
  const snapshot = useGameStore((s) => s.snapshot);

  const isFromMenu = screen === 'SHIPYARD';
  const isFromPort = screen === 'PLAYING' && drydockOpen;
  if (!isFromMenu && !isFromPort) return null;

  const shipIds: ShipClassId[] = ['sloop', 'brigantine', 'galleon'];
  const categories: UpgradeCategory[] = ['hull', 'sails', 'cannons'];
  const inPort = Boolean(snapshot?.nearPortName);
  const canModify = isFromMenu || inPort;

  const activeSpec = SHIP_SPECS[profile.shipClass];
  const shipLevel = getShipLevel(profile.upgrades);
  const hullMul = [1, 1.25, 1.55][profile.upgrades.hull] ?? 1;
  const reloadMul = [1, 0.85, 0.72][profile.upgrades.cannons] ?? 1;
  const topSpeedMs = computeTopSpeedMs(activeSpec);

  const handleLeave = (): void => {
    if (isFromMenu) {
      gameBus.emit('ui:setScreen', 'MAIN_MENU');
    } else {
      gameBus.emit('ui:toggleDrydock', false);
    }
  };

  return (
    <div
      id="shipyard"
      className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-5 md:px-8 md:py-6"
    >
      {/* Top Timber Workshop Sign */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto flex flex-col items-start">
          <RopeHangerSvg className="ml-6 h-3.5 w-24" />
          <div className="bt-wood-oak bt-plank-carved relative px-6 py-2.5">
            <BrassRivetsOverlay />
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[var(--bt-gold-bright)]">
              {snapshot?.nearPortName ? `${snapshot.nearPortName} Drydock` : 'Royal Harbor Carpenter Yard'}
            </p>
            <h2 className="font-pirate text-xl font-bold tracking-wider text-[var(--bt-parchment)]">
              HISTORICAL SHIPYARD
            </h2>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-3">
          <div className="bt-brass-plate flex items-center gap-2 px-4 py-1.5 text-xs font-bold tabular-nums">
            <DoubloonIconSvg className="h-4 w-4" />
            <span>{profile.bankedGold.toLocaleString()} g</span>
          </div>
          <button
            type="button"
            onClick={handleLeave}
            className="bt-plank-btn bt-plank-carved px-4 py-2 font-pirate text-xs font-bold tracking-wider"
          >
            {isFromMenu ? 'Return to Cabin' : 'Cast Off [B]'}
          </button>
        </div>
      </div>

      {/* Middle Row: Left Fleet Catalogue | Center 3D Live Ship | Right Parchment Spec Sheet */}
      <div className="my-auto flex flex-col justify-between gap-4 md:flex-row md:items-center">
        {/* Left: Hanging Wooden Fleet Catalogue with Illustrated Silhouettes */}
        <div className="pointer-events-auto flex w-full flex-col gap-2.5 md:w-[270px]">
          <div className="bt-wood-oak relative p-3">
            <BrassRivetsOverlay />
            <div className="font-pirate border-b border-[var(--bt-border-brass)] pb-1.5 text-xs font-bold tracking-wider text-[var(--bt-parchment)]">
              Admiralty Hull Catalogue
            </div>
            <div className="mt-2.5 space-y-2">
              {shipIds.map((id) => {
                const spec = SHIP_SPECS[id];
                const owned = profile.unlockedShips.includes(id);
                const selected = profile.shipClass === id;
                const price = SHIP_PRICES[id];
                const canAfford = profile.bankedGold >= price;
                const enabled = canModify && (owned || canAfford);

                return (
                  <button
                    key={id}
                    type="button"
                    disabled={!enabled}
                    onClick={() => gameBus.emit('ui:selectShip', id)}
                    className={`relative flex w-full items-center justify-between gap-2 p-2.5 text-left transition ${
                      selected
                        ? 'bt-parchment-sheet ring-2 ring-[var(--bt-gold-bright)]'
                        : 'bt-plank-btn'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-pirate text-xs font-bold">{spec.name}</div>
                      <div
                        className={`text-[10px] ${
                          selected ? 'text-[#5C4630]' : 'text-[var(--bt-text-secondary)]'
                        }`}
                      >
                        {spec.cannonsPerSide * 2} Guns • {spec.maxHullHp} HP
                      </div>
                      <div
                        className={`mt-1 inline-block px-1.5 py-0.5 text-[10px] font-bold ${
                          selected
                            ? 'bg-[#2B1D10] text-[#D8C49B]'
                            : 'bt-brass-plate'
                        }`}
                      >
                        {selected ? 'Active Hull' : owned ? 'In Fleet' : `${price.toLocaleString()} g`}
                      </div>
                    </div>
                    <ShipSilhouetteSvg shipClass={id} className="h-12 w-20 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Center stays open for the live orbiting 3D Three.js Ship */}
        <div className="hidden flex-1 text-center md:block">
          {!canModify && (
            <div className="bt-parchment-sheet bt-parchment-torn mx-auto inline-block px-4 py-1.5 text-xs font-semibold">
              Inspecting at Sea — Anchor in a Major Port Safe Zone to refit.
            </div>
          )}
        </div>

        {/* Right: Shipbuilder's Aged Parchment Specification Sheet */}
        <div className="bt-parchment-sheet bt-parchment-torn pointer-events-auto relative w-full p-5 text-xs md:w-[340px]">
          <div className="flex items-start justify-between gap-2 border-b border-[#8A6430] pb-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6E4E21]">
                Shipbuilder&apos;s Specification
              </div>
              <h3 className="font-pirate text-lg font-bold">{profile.shipName}</h3>
              <div className="text-[11px] font-semibold text-[#5C4630]">
                {activeSpec.name} Class • Vessel Level {shipLevel}
              </div>
            </div>
            <WaxSealSvg variant="gold" className="h-9 w-9 shrink-0" />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] tabular-nums">
            <div className="flex justify-between border-b border-[#8A6430]/30 pb-0.5">
              <span>Hull Health</span>
              <strong>{Math.round(activeSpec.maxHullHp * hullMul)} HP</strong>
            </div>
            <div className="flex justify-between border-b border-[#8A6430]/30 pb-0.5">
              <span>Top Speed</span>
              <strong>{topSpeedMs.toFixed(1)} m/s</strong>
            </div>
            <div className="flex justify-between border-b border-[#8A6430]/30 pb-0.5">
              <span>Handling</span>
              <strong>{activeSpec.rudderTorque.toFixed(1)} Rudder</strong>
            </div>
            <div className="flex justify-between border-b border-[#8A6430]/30 pb-0.5">
              <span>Cargo Hold</span>
              <strong>{SHIP_CARGO_CAPACITY[activeSpec.id]} Chests</strong>
            </div>
            <div className="flex justify-between border-b border-[#8A6430]/30 pb-0.5">
              <span>Broadside</span>
              <strong>{activeSpec.cannonsPerSide * 2} Guns</strong>
            </div>
            <div className="flex justify-between border-b border-[#8A6430]/30 pb-0.5">
              <span>Reload</span>
              <strong>{(activeSpec.reloadTimeSec * reloadMul).toFixed(2)} s</strong>
            </div>
            <div className="flex justify-between border-b border-[#8A6430]/30 pb-0.5">
              <span>Keel Draft</span>
              <strong>{activeSpec.draftMeters.toFixed(1)} m</strong>
            </div>
            <div className="flex justify-between border-b border-[#8A6430]/30 pb-0.5">
              <span>Displacement</span>
              <strong>{(activeSpec.baseMassKg / 1000).toFixed(0)} t</strong>
            </div>
          </div>

          <hr className="bt-rope-divider my-3" />

          <div className="font-pirate mb-2 text-xs font-bold uppercase tracking-wider text-[#4A3316]">
            Shipwright Upgrades
          </div>
          <div className="space-y-2">
            {categories.map((cat) => {
              const tier = profile.upgrades[cat];
              const cur = UPGRADE_TIERS[cat][tier];
              const next = UPGRADE_TIERS[cat][tier + 1];
              const canBuy = Boolean(canModify && next && profile.bankedGold >= next.cost);

              return (
                <div
                  key={cat}
                  className="flex items-center justify-between gap-2 border-b border-[#8A6430]/35 pb-1.5"
                >
                  <div>
                    <div className="font-bold capitalize">
                      {cat}: {cur.name}
                    </div>
                    <div className="text-[10px] text-[#5C4630]">
                      {next ? `Next: ${next.name} (${next.bonus})` : 'Masterwork Outfitted'}
                    </div>
                  </div>
                  {next ? (
                    <button
                      type="button"
                      disabled={!canBuy}
                      onClick={() => gameBus.emit('ui:buyUpgrade', cat)}
                      className="bt-brass-btn shrink-0 px-2.5 py-1 text-[11px]"
                    >
                      {next.cost} g
                    </button>
                  ) : (
                    <span className="font-pirate text-[10px] font-bold text-[#3D5E55]">MAX</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Wooden Shipbuilder Workbench Controls */}
      <div className="pointer-events-auto mx-auto flex flex-wrap items-center justify-center gap-3">
        {isFromPort && inPort && (
          <button
            type="button"
            onClick={() => gameBus.emit('ui:repairInPort', undefined)}
            className="bt-brass-btn bt-plank-carved px-5 py-2 text-xs"
          >
            Repair Hull, Sails &amp; Timber ({snapshot?.nearPortName})
          </button>
        )}
        {isFromMenu && (
          <button
            type="button"
            onClick={() => gameBus.emit('ui:setSail', { mode: 'continue' })}
            className="bt-brass-btn bt-plank-carved px-6 py-2 font-pirate text-xs tracking-widest"
          >
            Set Sail With {activeSpec.name}
          </button>
        )}
      </div>
    </div>
  );
}
