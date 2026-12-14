import { gameBus, type PauseTab, type UpgradeCategory } from '../../engine/EventBus';
import { AMMO_SPECS } from '../../sim/constants/AmmoSpecs';
import { SHIP_SPECS, type ShipClassId } from '../../sim/constants/ShipSpecs';
import { LOOT_RARITY_SPECS } from '../../sim/entities/LootSystem';
import { SHIP_PRICES, UPGRADE_TIERS, useGameStore } from '../../store/useGameStore';
import type { EnvironmentQualityLevel } from '../../world/environment/QualitySettings';
import {
  AnchorIconSvg,
  BrassRivetsOverlay,
  CannonIconSvg,
  CompassRoseSvg,
  CrateIconSvg,
  DoubloonIconSvg,
  ShipSilhouetteSvg,
  WaxSealSvg,
} from '../components/NauticalArt';
import { WorldMapPanel } from './WorldMapPanel';

const TABS: readonly { id: PauseTab; label: string }[] = [
  { id: 'overview', label: 'Quarterdeck' },
  { id: 'map', label: 'Sea Chart' },
  { id: 'inventory', label: 'Armory' },
  { id: 'cargo', label: 'Cargo Hold' },
  { id: 'shipyard', label: 'Shipwright' },
  { id: 'trading', label: 'Port Ledger' },
  { id: 'settings', label: 'Logbook' },
];

export function PauseMenuModal() {
  const screen = useGameStore((s) => s.screen);
  const pauseTab = useGameStore((s) => s.pauseTab);
  const setPauseTab = useGameStore((s) => s.setPauseTab);
  const snapshot = useGameStore((s) => s.snapshot);
  const profile = useGameStore((s) => s.profile);
  const updateProfile = useGameStore((s) => s.updateProfile);

  if (screen !== 'PAUSED' || !snapshot) return null;

  const shipIds: ShipClassId[] = ['sloop', 'brigantine', 'galleon'];
  const upgradeCats: UpgradeCategory[] = ['hull', 'sails', 'cannons'];
  const qualities: EnvironmentQualityLevel[] = ['Low', 'Medium', 'High'];
  const ammoIds = ['roundshot', 'chainshot', 'grapeshot'] as const;

  const isMajorPortDocked = Boolean(snapshot.nearPortName);
  const nearTier = snapshot.nearIslandTier;

  return (
    <div
      id="game-menus"
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#080E14]/84 p-3 md:p-6"
    >
      {/* Mahogany Captain's Desk Folio Frame */}
      <div className="bt-wood-table relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden p-3 md:p-4">
        <BrassRivetsOverlay />

        {/* Folio Binding Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#563A22] pb-3">
          <div className="flex items-center gap-3">
            <div className="bt-brass-plate flex h-10 w-10 items-center justify-center">
              <CompassRoseSvg className="h-7 w-7 text-[#2A1A0B]" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[var(--bt-gold-bright)]">
                Captain&apos;s Bound Command Folio
              </p>
              <h2 className="font-pirate text-xl font-bold tracking-wider text-[var(--bt-parchment)]">
                {snapshot.shipName} — Voyage Paused
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => gameBus.emit('ui:setScreen', 'PLAYING')}
              className="bt-brass-btn bt-plank-carved px-5 py-1.5 font-pirate text-xs font-bold tracking-wider"
            >
              Resume Voyage [Esc]
            </button>
            <button
              type="button"
              onClick={() => gameBus.emit('ui:setScreen', 'MAIN_MENU')}
              className="bt-iron-btn px-3.5 py-1.5 font-pirate text-xs font-bold tracking-wider"
            >
              Leave Session
            </button>
          </div>
        </div>

        {/* Carved Leather & Brass Bookmark Strip + Open Book Interior */}
        <div className="mt-3 grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-12">
          <aside className="flex flex-row gap-1.5 overflow-x-auto md:col-span-3 md:flex-col md:pr-1">
            {TABS.map((t, index) => {
              const active = pauseTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPauseTab(t.id)}
                  className={`flex shrink-0 items-center justify-between px-3.5 py-2.5 text-left font-pirate text-xs font-bold tracking-wider transition ${
                    active
                      ? 'bt-brass-btn translate-x-0.5'
                      : 'bt-plank-btn text-[#CBB898]'
                  }`}
                >
                  <span>{t.label}</span>
                  <span className="text-[10px] opacity-70">{index + 1}</span>
                </button>
              );
            })}

            {/* Brass Treasury Counter pinned under Spine */}
            <div className="bt-parchment-sheet mt-auto hidden p-3 text-xs md:block">
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#6B4A23]">
                Treasury Ledger
              </div>
              <div className="mt-1 flex items-center gap-1.5 font-pirate text-base font-bold tabular-nums text-[#24160A]">
                <DoubloonIconSvg className="h-4 w-4 shrink-0" />
                {snapshot.bankedGold.toLocaleString()} g
              </div>
              <div className="mt-1 text-[11px] text-[#523B24]">
                Unbanked Hold: {snapshot.carriedGold.toLocaleString()} g
              </div>
            </div>
          </aside>

          {/* Main Book Spread / Chart / Market Surface */}
          <section className="min-h-0 overflow-y-auto md:col-span-9">
            {pauseTab === 'overview' && (
              <div className="bt-logbook-spread grid grid-cols-1 gap-6 p-5 text-xs md:grid-cols-2">
                {/* Left Logbook Page: Vessel Condition */}
                <div className="space-y-3 border-b border-[#8A6430]/45 pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-6">
                  <div className="flex items-start justify-between border-b border-[#7B592B]/55 pb-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6B4A23]">
                        Master Carpenter Report
                      </p>
                      <h3 className="font-pirate text-base font-bold text-[#24160A]">
                        Vessel Condition
                      </h3>
                    </div>
                    <ShipSilhouetteSvg
                      shipClass={snapshot.shipClass}
                      className="h-7 w-16 text-[#3E2A15]"
                    />
                  </div>

                  <div className="space-y-2 tabular-nums text-[12px]">
                    <div className="flex justify-between border-b border-[#8A6430]/30 pb-1">
                      <span className="text-[#5C4630]">Class &amp; Refit</span>
                      <strong className="text-[#24160A]">
                        {SHIP_SPECS[snapshot.shipClass].name} (Lv.{snapshot.shipLevel})
                      </strong>
                    </div>
                    <div className="flex justify-between border-b border-[#8A6430]/30 pb-1">
                      <span className="text-[#5C4630]">Hull Planking</span>
                      <strong className="text-[#24160A]">
                        {Math.ceil(snapshot.hullHp)} / {snapshot.maxHullHp} HP
                      </strong>
                    </div>
                    <div className="flex justify-between border-b border-[#8A6430]/30 pb-1">
                      <span className="text-[#5C4630]">Canvas &amp; Rigging</span>
                      <strong className="text-[#24160A]">
                        {Math.ceil(snapshot.sailHp)} / {snapshot.maxSailHp} HP
                      </strong>
                    </div>
                    <div className="flex justify-between border-b border-[#8A6430]/30 pb-1">
                      <span className="text-[#5C4630]">Bilge Floodwater</span>
                      <strong className="text-[#24160A]">{Math.round(snapshot.floodKg)} kg</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C4630]">Emergency Repair Timber</span>
                      <strong className="text-[#24160A]">{snapshot.timber} Bundles</strong>
                    </div>
                  </div>
                </div>

                {/* Right Logbook Page: Sea & Anchorage */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between border-b border-[#7B592B]/55 pb-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6B4A23]">
                        Sailing Master&apos;s Slate
                      </p>
                      <h3 className="font-pirate text-base font-bold text-[#24160A]">
                        Sea &amp; Anchorage
                      </h3>
                    </div>
                    <WaxSealSvg variant="gold" className="h-8 w-8" />
                  </div>

                  <div className="space-y-2 tabular-nums text-[12px]">
                    <div className="flex justify-between border-b border-[#8A6430]/30 pb-1">
                      <span className="text-[#5C4630]">Chart Fix</span>
                      <strong className="text-[#24160A]">
                        ({Math.round(snapshot.shipX)}m, {Math.round(snapshot.shipZ)}m)
                      </strong>
                    </div>
                    <div className="flex justify-between border-b border-[#8A6430]/30 pb-1">
                      <span className="text-[#5C4630]">Sea Weather</span>
                      <strong className="text-[#24160A]">{snapshot.weather}</strong>
                    </div>
                    <div className="flex justify-between border-b border-[#8A6430]/30 pb-1">
                      <span className="text-[#5C4630]">Nearest Anchorage</span>
                      <strong className="text-[#24160A]">
                        {snapshot.nearIslandName
                          ? `${snapshot.nearIslandName} (${snapshot.nearIslandTier})`
                          : 'Open Ocean'}
                      </strong>
                    </div>
                    <div className="flex justify-between border-b border-[#8A6430]/30 pb-1">
                      <span className="text-[#5C4630]">Banked Purse</span>
                      <strong className="text-[#24160A]">
                        {snapshot.bankedGold.toLocaleString()} g
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#5C4630]">Carried Plunder</span>
                      <strong className="text-[#24160A]">
                        {snapshot.carriedChests}/{snapshot.maxCargo} ({snapshot.carriedGold} g)
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {pauseTab === 'map' && <WorldMapPanel snapshot={snapshot} />}

            {pauseTab === 'inventory' && (
              <div className="bt-logbook-spread space-y-4 p-5 text-xs">
                <div>
                  <h3 className="font-pirate border-b border-[#7B592B]/60 pb-1.5 text-base font-bold text-[#24160A]">
                    Outfitted Hull &amp; Rigging Ledger
                  </h3>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {upgradeCats.map((cat) => {
                      const tier = profile.upgrades[cat];
                      const spec = UPGRADE_TIERS[cat][tier];
                      return (
                        <div
                          key={cat}
                          className="border border-[#8A6430]/75 bg-[#D4BC8C]/70 p-3 shadow-inner"
                        >
                          <div className="text-[10px] font-bold uppercase tracking-widest text-[#6B4A23]">
                            {cat} Fitment
                          </div>
                          <div className="font-pirate mt-0.5 text-sm font-bold text-[#24160A]">
                            {spec.name}
                          </div>
                          <div className="mt-1 text-[11px] font-medium text-[#2F4D44]">
                            {spec.bonus}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <hr className="bt-rope-divider" />

                <div>
                  <h3 className="font-pirate border-b border-[#7B592B]/60 pb-1.5 text-base font-bold text-[#24160A]">
                    Gunner&apos;s Powder &amp; Shot Magazine
                  </h3>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {ammoIds.map((id) => {
                      const a = AMMO_SPECS[id];
                      const active = snapshot.selectedAmmo === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => gameBus.emit('ui:setAmmo', id)}
                          className={`border p-3 text-left transition ${
                            active
                              ? 'border-[#8C6429] bg-[#2D2014] text-[#F2E2BE]'
                              : 'border-[#8A6430]/70 bg-[#D7C091]/80 text-[#24160A] hover:bg-[#DFC99B]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-pirate text-sm font-bold">{a.name}</span>
                            <CannonIconSvg className="h-4 w-4 shrink-0" />
                          </div>
                          <div className="mt-1 text-[11px] opacity-90">
                            Hull {a.hullDamage} • Sail {a.sailDamage} • {a.muzzleSpeed} m/s
                          </div>
                          <div className="mt-1 text-[10px] uppercase tracking-wider opacity-80">
                            {active
                              ? 'Loaded in Breech'
                              : a.leakPerHitKgSec > 0
                                ? 'Causes hull flooding'
                                : a.reloadSlowSec > 0
                                  ? `Slows reload (${a.reloadSlowSec}s)`
                                  : 'Shreds enemy sails'}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="bt-wood-oak mt-3 flex items-center justify-between px-4 py-2.5 text-[#E5D8BD]">
                    <span className="font-pirate text-xs tracking-wide">
                      Emergency Carpenter Repair Timber
                    </span>
                    <strong className="font-pirate text-sm text-[var(--bt-gold-bright)] tabular-nums">
                      {snapshot.timber} / 6 Bundles
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {pauseTab === 'cargo' && (
              <div className="space-y-3 text-xs">
                {/* Harbor Weigh-Bill Header */}
                <div className="bt-parchment-sheet flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6B4A23]">
                      Quartermaster&apos;s Hold Manifest
                    </p>
                    <div className="font-pirate text-base font-bold text-[#24160A]">
                      Stowed Crates: {snapshot.carriedChests} / {snapshot.maxCargo}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#523B24]">
                      Ballast Weight: {snapshot.carriedMassKg.toLocaleString()} kg • Unbanked Value:{' '}
                      {snapshot.carriedGold.toLocaleString()} g
                    </div>
                  </div>
                  <div className="bt-brass-plate px-4 py-2 text-right">
                    <div className="text-[10px] font-bold uppercase tracking-wider">Port Vault</div>
                    <div className="font-pirate text-base font-bold tabular-nums">
                      {snapshot.bankedGold.toLocaleString()} g
                    </div>
                  </div>
                </div>

                {snapshot.carriedItems.length === 0 ? (
                  <div className="bt-parchment-sheet bt-parchment-torn p-6 text-center text-[#4B341C]">
                    The ship&apos;s hold lies bare. Sink hostile vessels or grapple floating loot crates with [F].
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {snapshot.carriedItems.map((item, idx) => {
                      const rSpec = LOOT_RARITY_SPECS[item.rarity];
                      return (
                        <div
                          key={`${item.rarity}-${idx}`}
                          className="bt-wood-oak relative flex items-center gap-3 p-2.5"
                        >
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center border border-[#7E5B2A] bg-[#291B10] text-[#D8A95A]">
                            <CrateIconSvg className="h-8 w-8" />
                          </div>
                          <div className="bt-parchment-sheet flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2">
                            <div className="min-w-0">
                              <div className="font-pirate truncate font-bold text-[#24160A]">
                                {rSpec.label}
                              </div>
                              <div className="text-[10px] uppercase tracking-wider text-[#5C4630]">
                                {item.rarity} • {item.massKg} kg
                              </div>
                            </div>
                            <span className="shrink-0 font-pirate text-sm font-bold text-[#6F4812] tabular-nums">
                              {item.goldValue} g
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {pauseTab === 'shipyard' && (
              <div className="bt-parchment-sheet space-y-4 p-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#7B592B]/60 pb-2.5">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6B4A23]">
                      Shipwright&apos;s Outfitting Record
                    </p>
                    <h3 className="font-pirate text-base font-bold text-[#24160A]">
                      Commissioned Fleet &amp; Refit Ledger
                    </h3>
                  </div>
                  {isMajorPortDocked && (
                    <button
                      type="button"
                      onClick={() => {
                        gameBus.emit('ui:setScreen', 'PLAYING');
                        gameBus.emit('ui:toggleDrydock', true);
                      }}
                      className="bt-brass-btn px-4 py-1.5 font-pirate text-xs font-bold tracking-wider"
                    >
                      Inspect in 3D Drydock [B]
                    </button>
                  )}
                </div>

                {!isMajorPortDocked && (
                  <div className="border-l-4 border-[#913F38] bg-[#C8AF7E] px-3.5 py-2 font-semibold text-[#3C1B17]">
                    Major Port Drydock required to commission vessels or install shipwright upgrades. Sail into a Teal Port Safe Zone and press [B].
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {shipIds.map((id) => {
                    const spec = SHIP_SPECS[id];
                    const owned = profile.unlockedShips.includes(id);
                    const active = profile.shipClass === id;
                    const price = SHIP_PRICES[id];
                    const allowed = isMajorPortDocked && (owned || profile.bankedGold >= price);
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={!allowed}
                        onClick={() => gameBus.emit('ui:selectShip', id)}
                        className={`border p-3 text-left transition ${
                          active
                            ? 'border-[#8C6429] bg-[#2D2014] text-[#F2E2BE]'
                            : 'border-[#8A6430]/75 bg-[#D4BC8C]/75 text-[#24160A] disabled:opacity-45'
                        }`}
                      >
                        <ShipSilhouetteSvg shipClass={id} className="h-7 w-16 text-current" />
                        <div className="font-pirate mt-1 text-sm font-bold">{spec.name}</div>
                        <div className="mt-0.5 text-[11px] opacity-85">
                          {spec.cannonsPerSide * 2} Guns • {spec.maxHullHp} HP • {spec.draftMeters}m draft
                        </div>
                        <div className="mt-1.5 font-pirate text-xs font-bold">
                          {active ? 'Equipped Vessel' : owned ? 'Owned Charter' : `Commission: ${price} g`}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  {upgradeCats.map((cat) => {
                    const tier = profile.upgrades[cat];
                    const cur = UPGRADE_TIERS[cat][tier];
                    const next = UPGRADE_TIERS[cat][tier + 1];
                    return (
                      <div
                        key={cat}
                        className="flex items-center justify-between border border-[#8A6430]/60 bg-[#CFBA8B]/70 px-3.5 py-2.5"
                      >
                        <div>
                          <div className="font-pirate text-xs font-bold capitalize text-[#24160A]">
                            {cat}: {cur.name}
                          </div>
                          <div className="text-[11px] text-[#523B24]">
                            {next ? `Next Refit: ${next.name} (${next.bonus})` : 'Maximum Tier Installed'}
                          </div>
                        </div>
                        {next ? (
                          <button
                            type="button"
                            disabled={!isMajorPortDocked || profile.bankedGold < next.cost}
                            onClick={() => gameBus.emit('ui:buyUpgrade', cat)}
                            className="bt-brass-btn px-3 py-1 font-pirate text-xs font-bold"
                          >
                            {next.cost} g
                          </button>
                        ) : (
                          <WaxSealSvg variant="gold" className="h-6 w-6" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {pauseTab === 'trading' && (
              <div className="space-y-3 text-xs">
                {/* Old Wooden Merchant Market Chalkboard */}
                <div className="bt-market-board p-4 text-[#E6DEC9]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#8B6532]/50 pb-2">
                    <div className="flex items-center gap-2">
                      <AnchorIconSvg className="h-5 w-5 text-[#D8A95A]" />
                      <h3 className="font-pirate text-base font-bold tracking-wider text-[#E8D5AD]">
                        Harbor Market Board &amp; Mooring Services
                      </h3>
                    </div>
                    <span className="font-pirate text-xs text-[#D8A95A] tabular-nums">
                      Purse: {snapshot.bankedGold.toLocaleString()} g
                    </span>
                  </div>

                  <p className="mt-2.5 text-[12px] text-[#B9C5C3]">
                    Current Mooring:{' '}
                    <strong className="text-[#F1E2BE]">
                      {snapshot.nearIslandName
                        ? `${snapshot.nearIslandName} (${nearTier?.toUpperCase()} ISLAND)`
                        : 'Open Ocean (No Harbor Mooring)'}
                    </strong>
                  </p>

                  {isMajorPortDocked && (
                    <div className="mt-3 flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => gameBus.emit('ui:repairInPort', undefined)}
                        className="bt-brass-btn px-4 py-2 font-pirate text-xs font-bold tracking-wider"
                      >
                        Bank Loot ({snapshot.carriedGold} g) &amp; Full Port Repair
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          gameBus.emit('ui:setScreen', 'PLAYING');
                          gameBus.emit('ui:toggleDrydock', true);
                        }}
                        className="bt-plank-btn px-4 py-2 font-pirate text-xs font-bold tracking-wider"
                      >
                        Enter 3D Harbor Shipyard
                      </button>
                    </div>
                  )}

                  {!isMajorPortDocked && nearTier === 'medium' && (
                    <p className="mt-2.5 border-l-2 border-[#D8A95A] pl-3 text-[#E3BC78]">
                      Medium Island Anchorage: Emergency repairs ([R]) and storm shelter available. Sail to a Major Port for Shipyard refits and Bank extraction.
                    </p>
                  )}

                  {!isMajorPortDocked && nearTier === 'small' && (
                    <p className="mt-2.5 border-l-2 border-[#7E8C8E] pl-3 text-[#AEBBC0]">
                      Small Cay: Shallow sandbar anchorage only. No Shipyard or Port Extraction services operate here.
                    </p>
                  )}
                </div>

                {/* Inked Parchment Merchant Ledger */}
                <div className="bt-parchment-sheet bt-parchment-torn flex items-start justify-between gap-4 p-4">
                  <div>
                    <div className="font-pirate text-sm font-bold text-[#24160A]">
                      Archipelago Commodity &amp; Salvage Ledger
                    </div>
                    <p className="mt-1 leading-relaxed text-[#4B341C]">
                      Major Port plunder extraction is active ({snapshot.bankedGold.toLocaleString()} g banked in vault, {snapshot.carriedGold.toLocaleString()} g aboard). Regional commodity buy/sell price tables per island port require a dedicated trading economy module in <code className="font-mono text-[11px]">src/sim/</code> and remain disabled rather than fabricated.
                    </p>
                  </div>
                  <WaxSealSvg variant="crimson" className="h-9 w-9 shrink-0" />
                </div>
              </div>
            )}

            {pauseTab === 'settings' && (
              <div className="bt-logbook-spread grid grid-cols-1 gap-6 p-5 text-xs md:grid-cols-2">
                <div className="space-y-4 border-b border-[#8A6430]/45 pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-6">
                  <div className="border-b border-[#7B592B]/55 pb-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6B4A23]">
                      Quarterdeck Optics
                    </p>
                    <h3 className="font-pirate text-base font-bold text-[#24160A]">
                      Sea &amp; Sky Detail
                    </h3>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {qualities.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          updateProfile((p) => ({ ...p, quality: q }));
                          gameBus.emit('ui:setQuality', q);
                        }}
                        className={
                          profile.quality === q
                            ? 'bt-brass-btn py-2 font-pirate text-xs font-bold'
                            : 'bt-plank-btn py-2 font-pirate text-xs'
                        }
                      >
                        {q}
                      </button>
                    ))}
                  </div>

                  <hr className="bt-rope-divider" />

                  <div className="flex items-center justify-between">
                    <span className="font-pirate font-bold text-[#24160A]">Acoustic Output</span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMuted = !profile.muted;
                        updateProfile((p) => ({ ...p, muted: nextMuted }));
                        gameBus.emit('ui:setAudio', { muted: nextMuted });
                      }}
                      className={profile.muted ? 'bt-iron-btn px-3.5 py-1 text-xs' : 'bt-brass-btn px-3.5 py-1 text-xs'}
                    >
                      {profile.muted ? 'Muted' : 'Active'}
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="border-b border-[#7B592B]/55 pb-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#6B4A23]">
                      Acoustic Mixing Console
                    </p>
                    <h3 className="font-pirate text-base font-bold text-[#24160A]">
                      Audio Levels
                    </h3>
                  </div>

                  {(
                    [
                      { label: 'Master', key: 'masterVolume', bus: 'master' },
                      { label: 'Ocean Swell', key: 'oceanVolume', bus: 'ocean' },
                      { label: 'Weather & Gales', key: 'weatherVolume', bus: 'weather' },
                      { label: 'Cannons & Impacts', key: 'sfxVolume', bus: 'sfx' },
                      { label: 'Sea Shanties', key: 'musicVolume', bus: 'music' },
                    ] as const
                  ).map((item) => (
                    <label key={item.key} className="flex items-center justify-between gap-3">
                      <span className="font-semibold text-[#4B341C]">{item.label}</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={profile[item.key]}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          updateProfile((p) => ({ ...p, [item.key]: val }));
                          gameBus.emit('ui:setAudio', { [item.bus]: val });
                        }}
                        className="w-44 accent-[#8C5D23]"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
